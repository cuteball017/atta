import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

const MAX_TEXT = 500;
const MAX_REMARKS = 2000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clamp(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return null;
  return v.length > max ? v.slice(0, max) : v;
}

// 既存 created_at の JST における時刻部分（HH:mm:ss）。
// hourCycle h23 で 0時が "24" にならないようにする。
function jstTimeOf(ts: string): string | null {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const rawId = body.id;
    const id = typeof rawId === "string" ? parseInt(rawId, 10) : rawId;
    if (typeof id !== "number" || !Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    // NOTE: img_url is intentionally NOT updatable from the client. The photo
    // proxy authorizes access by matching a key against the caller's own
    // lost_items rows, so a client-writable img_url would let a user point their
    // row at another facility's key and mint a presigned URL for it. The image
    // filename is set server-side at registration only; the edit UI shows it
    // read-only. (The client may still send img_url; it is ignored here.)
    const update: Record<string, string | null> = {
      name: clamp(body.name, MAX_TEXT),
      brand: clamp(body.brand, MAX_TEXT),
      color: clamp(body.color, MAX_TEXT),
      feature: clamp(body.feature, MAX_TEXT),
      place: clamp(body.place, MAX_TEXT),
      category: clamp(body.category, MAX_TEXT),
      remarks: clamp(body.remarks, MAX_REMARKS),
    };

    // 拾得日の変更（created_date: YYYY-MM-DD、任意）。
    // 時刻の情報はフォームに無いため、既存 created_at の JST 時刻を保った
    // まま日付部分だけを差し替える。+09:00 を明示して保存するので、
    // timestamptz の UTC 変換 ↔ JST 表示の往復で日付がずれることはない。
    if (body.created_date !== undefined) {
      const createdDate = body.created_date;
      if (typeof createdDate !== "string" || !DATE_RE.test(createdDate)) {
        return NextResponse.json({ error: "Invalid created_date" }, { status: 400 });
      }
      const { data: row, error: selError } = await supabase
        .from("lost_items")
        .select("created_at")
        .eq("id", id)
        .single();
      if (selError || !row?.created_at) {
        return NextResponse.json({ error: "対象が見つかりません" }, { status: 404 });
      }
      const time = jstTimeOf(row.created_at);
      if (!time) {
        return NextResponse.json({ error: "更新に失敗しました" }, { status: 500 });
      }
      const next = new Date(`${createdDate}T${time}+09:00`);
      if (isNaN(next.getTime())) {
        return NextResponse.json({ error: "Invalid created_date" }, { status: 400 });
      }
      update.created_at = next.toISOString();
    }

    // .select("id") returns the affected rows: a foreign or non-existent id
    // matches 0 rows under RLS (no error), which must NOT read as success.
    const { data, error } = await supabase
      .from("lost_items")
      .update(update)
      .eq("id", id)
      .select("id");

    if (error) {
      return NextResponse.json({ error: "更新に失敗しました" }, { status: 500 });
    }
    if (!data || data.length === 0) {
      return NextResponse.json({ error: "対象が見つかりません" }, { status: 404 });
    }

    return NextResponse.json({ result: "updated" });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
