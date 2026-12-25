import { NextResponse } from "next/server";
import { gemini } from "@/utils/gemini";
import { requireAdmin } from "@/utils/supabaseServer";

export const runtime = "nodejs";
export const maxDuration = 60;

// AI search: the client sends the (browser-cached) candidate set as TEXT — never
// images, never PII (applicant/remarks) — plus the user's free-text query. For a
// "refine", the client just sends the previous (smaller) result set instead.
// gemini-2.5-flash uses DYNAMIC thinking by default (auto-scales reasoning to the
// query), which is what we want. Structured JSON via responseMimeType.

const MAX_CANDIDATES = 1000; // safety cap; the full pool is sent every turn
const MAX_PREV_IDS = 200; // previous-result ids passed as refine context
const MAX_QUERY_LEN = 300;
// Conversation memory: the client sends prior turns (user questions + our
// natural-language answers — never candidate data) so the model can follow
// the dialogue. The session is capped at 5 questions client-side; these caps
// bound the token cost server-side regardless of what the client sends.
const MAX_HISTORY_TURNS = 10; // 5 Q&A pairs
const MAX_HISTORY_TEXT = 400;

type Cand = {
  id: number;
  name?: string | null;
  brand?: string | null;
  color?: string | null;
  feature?: string | null;
  place?: string | null;
  category?: string | null;
  created_at?: string | null;
  management_no?: string | null;
  rights_claim?: boolean; // only present (true) for items with a rights claim
  return_at?: string; // present (JST string) only for already-returned items
};

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    // last resort: grab the outermost {...}
    const m = trimmed.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

// All dates shown to the user/LLM are in Japan time (JST, UTC+9). created_at is
// stored as a UTC ISO string, so we reformat it to JST before sending it to the
// model — otherwise "today / yesterday / this week" reasoning would be off by
// up to 9 hours.
function toJst(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
}

function todayJstLong(): string {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    dateStyle: "full",
  }).format(new Date());
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim().slice(0, MAX_QUERY_LEN) : "";
  const rawCandidates = Array.isArray(body?.candidates) ? body.candidates : null;

  // Prior conversation turns (optional). Strictly validated: role whitelisted,
  // text length capped, most recent MAX_HISTORY_TURNS only.
  const rawHistory = Array.isArray(body?.history) ? body.history : [];
  const history: { role: "user" | "model"; text: string }[] = rawHistory
    .filter((h: unknown): h is Record<string, unknown> => !!h && typeof h === "object")
    .map((h: Record<string, unknown>) => ({
      role: h.role === "user" ? ("user" as const) : ("model" as const),
      text: typeof h.text === "string" ? h.text.slice(0, MAX_HISTORY_TEXT) : "",
    }))
    .filter((h: { text: string }) => h.text.length > 0)
    .slice(-MAX_HISTORY_TURNS);

  // The ids the model surfaced on the PREVIOUS turn (optional). The candidate
  // pool is not narrowed in code: every turn receives the FULL list, so a
  // fresh query ("全部" / "7月の") can reach anything. These ids only give the
  // model the context to honor "その中で / さっきの" as a refine when asked.
  const rawPrevIds = Array.isArray(body?.previousIds) ? body.previousIds : [];
  const previousIds: number[] = rawPrevIds
    .filter((n: unknown): n is number => typeof n === "number" && Number.isFinite(n))
    .slice(0, MAX_PREV_IDS);

  if (!query) {
    return NextResponse.json({ error: "検索内容を入力してください" }, { status: 400 });
  }
  if (!rawCandidates) {
    return NextResponse.json({ error: "候補がありません" }, { status: 400 });
  }
  if (rawCandidates.length > MAX_CANDIDATES) {
    return NextResponse.json(
      { error: "候補が多すぎます。期間や場所で絞り込んでください。" },
      { status: 413 }
    );
  }

  // Trim to text-only fields (drop anything PII-ish the client may have included).
  const candidates: Cand[] = rawCandidates
    .filter((c: unknown): c is { id: number } => !!c && typeof (c as { id: unknown }).id === "number")
    .map((c: Record<string, unknown>) => ({
      id: c.id as number,
      name: (c.name as string) ?? "",
      brand: (c.brand as string) ?? "",
      color: (c.color as string) ?? "",
      feature: (c.feature as string) ?? "",
      place: (c.place as string) ?? "",
      category: (c.category as string) ?? "",
      created_at: toJst(c.created_at as string),
      management_no: (c.management_no as string) ?? "",
      // Attach rights_claim ONLY when true — false/absent rows omit the key.
      ...(c.rights_claim === true ? { rights_claim: true } : {}),
      // Attach return_at (JST) ONLY for returned items → the LLM can answer
      // "already returned / still stored" queries. Applicant name is never sent.
      ...(typeof c.return_at === "string" && c.return_at
        ? { return_at: toJst(c.return_at) }
        : {}),
    }));

  const validIds = new Set(candidates.map((c) => c.id));

  // Previous-result context. Only limits scope when the user actually refers back;
  // a new/whole-pool request explicitly overrides it.
  const prevBlock = previousIds.length
    ? `直前にあなたが提示した候補の id: [${previousIds.join(", ")}]\n利用者が「その中で」「さっきの」「先ほどの結果から」など前回の結果を指す場合のみ、この id 群に限定してください。「全部」「すべて」「新しく」「一覧」「今の会話は無視」など新規・全体の検索を求める場合は、前回の結果を無視して候補リスト全体から選んでください。\n\n`
    : "";

  const prompt = `あなたは施設の落とし物（拾得物）検索アシスタントです。
本日は日本時間（JST）で ${todayJstLong()} です。
以下は登録済みの拾得物の候補リスト（JSON配列）です。各項目に id, name(名称), brand, color(色), feature(特徴), place(場所), category, created_at(登録日時／日本時間 JST・YYYY-MM-DD HH:mm形式), management_no(管理番号) があります。権利主張がある物件のみ rights_claim=true が付きます（無い物件にはこのキー自体がありません）。
return_at(返却日時／JST) が付いている物件は「返却完了（利用者に返却済み）」、付いていない物件は「保管中」です。「返却済み」「もう返した物」「まだ返ってきていない物」などの質問はこの有無で判断してください。
利用者の説明から、名称・ブランド・色・場所・特徴を総合的に見て判断してください。日付・期間（「今日」「昨日」「今週」など）は上記の日本時間の本日を基準に解釈してください。
これまでの会話がある場合は、その文脈（直前の質問と回答）を踏まえて今回の説明を解釈してください（例：「それの黒いほう」「さっきの以外で」など）。

判定ルール:
- 明確に一致する1件があれば status="found"、その id を matchIds に1件だけ。
- 候補が複数考えられる/曖昧なら status="candidates"、可能性が高い順に最大50件の id を matchIds に。
- 該当しそうなものが無ければ status="none"、matchIds は空配列。

必ず次のJSONだけで答えてください（前後に文章やコードブロックを付けない）:
{"status":"found"|"candidates"|"none","message":"利用者向けの自然で短い日本語メッセージ","matchIds":[number]}

${prevBlock}利用者の説明: 「${query}」

候補リスト:
${JSON.stringify(candidates)}`;

  let text: string;
  try {
    // Multi-turn: prior turns first (conversation memory), then the current
    // request as the final user turn (instructions + candidates + query).
    const result = await gemini.generateContent({
      contents: [
        ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
        { role: "user", parts: [{ text: prompt }] },
      ],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    });
    text = result.response.text();
  } catch {
    return NextResponse.json({ error: "AI検索に失敗しました。" }, { status: 502 });
  }

  const parsed = parseJsonLoose(text) as
    | { status?: unknown; message?: unknown; matchIds?: unknown }
    | null;

  const status =
    parsed?.status === "found" || parsed?.status === "candidates" || parsed?.status === "none"
      ? parsed.status
      : "none";
  const message =
    typeof parsed?.message === "string" && parsed.message.trim()
      ? parsed.message.trim()
      : status === "none"
      ? "該当する落とし物は見つかりませんでした。"
      : "検索結果です。";
  const matchIds = Array.isArray(parsed?.matchIds)
    ? (parsed.matchIds as unknown[])
        .filter((n): n is number => typeof n === "number" && validIds.has(n))
        .slice(0, 50)
    : [];

  // If the model claimed found/candidates but gave no valid ids, downgrade.
  const finalStatus = matchIds.length === 0 ? "none" : status;

  return NextResponse.json({ status: finalStatus, message, matchIds });
}
