// Nightly backup: copies photos and signatures from Supabase Storage (the
// originals, written by both apps) into PRIVATE Cloudflare R2 buckets:
//   Supabase "lost-item-pics" → R2 "lost-item"   (item photos)
//   Supabase "signatures"     → R2 "signature"   (handover signature images)
//
// The R2 copy is the fallback if Supabase loses the files, and the common
// entry for administrative work such as internal reports: viewing rights are
// given on the bucket itself, so nobody outside the facility needs an account
// in the apps.
//
// One-way, diff-only, idempotent:
//   1. list both sides   2. copy the files R2 does not have yet
// A missed or partial run self-heals: every run reconciles the full diff, so
// no sync state is kept anywhere. A file that is already in R2 is never
// overwritten or deleted, so damage or loss on the Supabase side cannot reach
// the copy — the nightly check reports it instead.
//
// MODE "restore" runs the same copy the other way round (R2 → Supabase), for
// recovery. See wrangler.jsonc.
//
// Auth: Supabase Storage's S3-compatible endpoint with STORAGE-SCOPED access
// keys (SigV4 via aws4fetch) — deliberately NOT the service_role key, so a
// leaked credential can touch storage only, never the database or auth.
//
// R2 types are structural/self-contained (no workers-types dependency) so the
// main app's `tsc` passes untouched.

import { AwsClient } from "aws4fetch";

interface R2ListResult {
  objects: { key: string; size: number }[];
  truncated: boolean;
  cursor?: string;
}
interface R2ObjectBody {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}
interface R2BucketLike {
  list(opts?: { cursor?: string; limit?: number }): Promise<R2ListResult>;
  get(key: string): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ArrayBuffer,
    opts?: { onlyIf?: Headers; httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
}

interface Env {
  LOST_ITEMS_BUCKET: R2BucketLike;
  SIGNATURE_BUCKET: R2BucketLike;
  /** Supabase bucket names — plain vars in wrangler.jsonc, not secrets. */
  SUPABASE_PHOTO_BUCKET: string;
  SUPABASE_SIGNATURE_BUCKET: string;
  /** "backup" (Supabase → R2) or "restore" (R2 → Supabase). */
  MODE?: string;
  /** e.g. https://<ref>.supabase.co/storage/v1/s3 (dashboard: Storage → S3) */
  SUPABASE_S3_ENDPOINT: string;
  /** e.g. ap-northeast-1 (shown next to the endpoint) */
  SUPABASE_S3_REGION: string;
  SUPABASE_S3_ACCESS_KEY_ID: string;
  SUPABASE_S3_SECRET_ACCESS_KEY: string;
  /** healthchecks.io ping URL (secret). Optional — pings are skipped if unset. */
  HEARTBEAT_URL?: string;
  /** Slack incoming-webhook URL (secret). Optional — the nightly verify posts
   *  its outcome (success AND failure) to the channel when set. */
  SLACK_WEBHOOK_URL?: string;
}

/** The scheduled-event controller; `cron` tells us which trigger fired. */
interface ScheduledEventLike {
  cron?: string;
}

// The 16:58 UTC (01:58 JST) trigger runs AFTER the nightly copy window and only
// VERIFIES: if both sides hold the same files it pings the heartbeat once per
// night; otherwise it pings <url>/fail so the monitor alerts immediately.
// The dead-man's-switch side (no ping at all → alert) covers every other
// failure mode, including this worker not running at all.
const VERIFY_CRON = "58 16 * * *";

// Copies per run, SHARED across both pairs, sized for the Workers subrequest
// limit (free tier: 50/invocation): ~4-6 list calls for two pairs plus
// 18 copies × 2 calls each ≈ 42. A backlog drains across following runs.
const MAX_COPIES_PER_RUN = 18;

/** One bucket, on either side. */
interface FileStore {
  /** Every file name with its size in bytes. */
  list(): Promise<Map<string, number>>;
  read(key: string): Promise<{ body: ArrayBuffer; contentType?: string }>;
  /** Only called for names the bucket does not have yet. */
  write(key: string, body: ArrayBuffer, contentType: string): Promise<void>;
}

function r2Store(bucket: R2BucketLike): FileStore {
  return {
    async list() {
      const files = new Map<string, number>();
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ cursor, limit: 1000 });
        for (const o of page.objects) files.set(o.key, o.size);
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return files;
    },
    async read(key) {
      const obj = await bucket.get(key);
      if (!obj) throw new Error("not found in R2");
      return {
        body: await obj.arrayBuffer(),
        contentType: obj.httpMetadata?.contentType,
      };
    },
    async write(key, body, contentType) {
      // "If-None-Match: *" makes R2 itself refuse to replace an existing file,
      // even if two runs overlap.
      await bucket.put(key, body, {
        onlyIf: new Headers({ "If-None-Match": "*" }),
        httpMetadata: { contentType },
      });
    },
  };
}

function supabaseStore(env: Env, bucket: string): FileStore {
  const aws = new AwsClient({
    accessKeyId: env.SUPABASE_S3_ACCESS_KEY_ID,
    secretAccessKey: env.SUPABASE_S3_SECRET_ACCESS_KEY,
    region: env.SUPABASE_S3_REGION,
    service: "s3",
  });
  const request = async (path: string, init: RequestInit = {}) => {
    const res = await aws.fetch(`${env.SUPABASE_S3_ENDPOINT}/${bucket}${path}`, init);
    if (!res.ok) {
      throw new Error(`Supabase ${init.method ?? "GET"} (${bucket}): HTTP ${res.status}`);
    }
    return res;
  };

  return {
    // ListObjectsV2; the XML is machine-generated and flat, so light regex
    // extraction is sufficient (the upload policies in
    // atta-administrator/supabase/storage.sql only allow plain names).
    async list() {
      const files = new Map<string, number>();
      let token: string | undefined;
      do {
        const res = await request(
          "?list-type=2&max-keys=1000" +
            (token ? `&continuation-token=${encodeURIComponent(token)}` : "")
        );
        const xml = await res.text();
        for (const [entry] of xml.matchAll(/<Contents>[\s\S]*?<\/Contents>/g)) {
          const key = /<Key>([^<]+)<\/Key>/.exec(entry)?.[1];
          if (key) files.set(key, Number(/<Size>(\d+)<\/Size>/.exec(entry)?.[1]));
        }
        token = xml.includes("<IsTruncated>true</IsTruncated>")
          ? /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1]
          : undefined;
      } while (token);
      return files;
    },
    async read(key) {
      const res = await request(`/${encodeURIComponent(key)}`);
      return {
        body: await res.arrayBuffer(),
        contentType: res.headers.get("Content-Type") ?? undefined,
      };
    },
    async write(key, body, contentType) {
      await request(`/${encodeURIComponent(key)}`, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body,
      });
    },
  };
}

interface Pair {
  /** Human label used in logs and the Slack summary. */
  label: string;
  supabase: FileStore;
  r2: FileStore;
}

function pairs(env: Env): Pair[] {
  return [
    // Photos first: they are the primary business record, so in a joint backlog
    // they get the whole budget. Signatures (returns are rare, tiny volume) take
    // whatever remains and catch up right after.
    {
      label: "Photos",
      supabase: supabaseStore(env, env.SUPABASE_PHOTO_BUCKET),
      r2: r2Store(env.LOST_ITEMS_BUCKET),
    },
    {
      label: "Signatures",
      supabase: supabaseStore(env, env.SUPABASE_SIGNATURE_BUCKET),
      r2: r2Store(env.SIGNATURE_BUCKET),
    },
  ];
}

async function copyOne(from: FileStore, to: FileStore, key: string, size?: number) {
  const { body, contentType } = await from.read(key);
  // A copy is never overwritten later, so a cut-off download must not get in.
  if (body.byteLength !== size) {
    throw new Error(`size mismatch: listed ${size}, received ${body.byteLength}`);
  }
  // The Supabase buckets only accept image types, so a missing or generic type
  // is replaced by the one the name stands for. Otherwise a restore would fail.
  const type = contentType?.startsWith("image/")
    ? contentType
    : key.endsWith(".png")
      ? "image/png"
      : "image/jpeg";
  await to.write(key, body, type);
}

async function copyMissing(env: Env): Promise<void> {
  const restore = env.MODE === "restore";
  let budget = MAX_COPIES_PER_RUN;

  for (const { label, supabase, r2 } of pairs(env)) {
    const [from, to] = restore ? [r2, supabase] : [supabase, r2];
    const [source, target] = await Promise.all([from.list(), to.list()]);
    const missing = [...source.keys()].filter((key) => !target.has(key));
    const batch = missing.slice(0, budget);
    budget -= batch.length;

    let copied = 0;
    for (const key of batch) {
      try {
        await copyOne(from, to, key, source.get(key));
        copied++;
      } catch (e) {
        console.error(`[backup-sync] ${label}: copy failed for ${key}:`, e);
      }
    }

    console.log(
      `[backup-sync] ${restore ? "restore" : "backup"} ${label}: ` +
        `source=${source.size} target=${target.size} copied=${copied} ` +
        `failed=${batch.length - copied} remaining=${missing.length - copied}`
    );
  }
}

/** End-of-window check: compare every pair and report the night's outcome with
 *  exactly one heartbeat ping and one concise Slack summary. Both sides must
 *  hold the same files; anything else is reported as a failure. */
async function verifyAndPing(env: Env): Promise<void> {
  try {
    const summary: string[] = [];
    let ok = true;
    for (const { label, supabase, r2 } of pairs(env)) {
      const [originals, copies] = await Promise.all([supabase.list(), r2.list()]);
      const names = [...originals.keys()];
      const missing = names.filter((key) => !copies.has(key)).length;
      const damaged = names.filter(
        (key) => copies.has(key) && copies.get(key) !== originals.get(key)
      ).length;
      // The original is gone from Supabase.
      const lost = [...copies.keys()].filter((key) => !originals.has(key)).length;

      const problems = [
        missing && `${missing} not copied yet`,
        damaged && `${damaged} with a different size`,
        lost && `${lost} only in R2`,
      ].filter(Boolean);
      if (problems.length > 0) ok = false;
      summary.push(
        `${label}: ${originals.size - missing}/${originals.size}` +
          (problems.length > 0 ? ` (${problems.join(", ")})` : "")
      );
    }

    const pingBody = summary.join("; ");
    const lines = summary.map((s) => `• ${s}`).join("\n");
    if (ok) {
      console.log(`[backup-sync] verify OK — ${pingBody}`);
      await ping(env, true, pingBody);
      await notifySlack(env, `✅ Nightly backup complete\n${lines}`);
    } else {
      console.error(`[backup-sync] verify FAILED — ${pingBody}`);
      await ping(env, false, pingBody);
      await notifySlack(
        env,
        `🔴 Nightly backup: the two sides differ\n${lines}\n` +
          `Files not copied yet follow on tomorrow's runs. A different size or ` +
          `"only in R2" is never fixed automatically — please check those files.`
      );
    }
  } catch (e) {
    console.error("[backup-sync] verify run crashed:", e);
    await ping(env, false, `verify crashed: ${String(e)}`);
    await notifySlack(env, `🔴 Backup verify failed to run: ${String(e)}`);
  }
}

/** Post the nightly outcome to Slack. Never throws — Slack being down must
 *  not affect the backup; the heartbeat/monitor remains the primary alarm.
 *  Mobile push is handled by the channel's own notification setting
 *  ("All new messages"), so no <!channel> mention is needed. */
async function notifySlack(env: Env, message: string): Promise<void> {
  if (!env.SLACK_WEBHOOK_URL) return;
  try {
    await fetch(env.SLACK_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: message }),
    });
  } catch {
    /* ignore — healthchecks covers alerting */
  }
}

/** Ping the heartbeat monitor. Never throws — a delivery failure just means
 *  the monitor's missed-ping alert fires instead, which is the safe default. */
async function ping(env: Env, ok: boolean, message: string): Promise<void> {
  if (!env.HEARTBEAT_URL) return;
  try {
    await fetch(ok ? env.HEARTBEAT_URL : `${env.HEARTBEAT_URL}/fail`, {
      method: "POST",
      body: message, // shown in the monitor's event log
    });
  } catch {
    /* ignore — silence itself is the alarm */
  }
}

export default {
  async scheduled(event: ScheduledEventLike, env: Env): Promise<void> {
    if (event?.cron === VERIFY_CRON) {
      await verifyAndPing(env);
    } else {
      await copyMissing(env);
    }
  },
};
