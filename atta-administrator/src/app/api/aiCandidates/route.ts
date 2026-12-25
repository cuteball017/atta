import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

export const runtime = "nodejs";

// Candidate pool for AI search: the facility's last-45-days lost items.
// Fetched ONCE and cached client-side (SWR, separate key from the list).
// RLS scopes rows to the caller's facility automatically.
//
// We fetch the FULL window (no silent truncation) by paging with .range()
// until a short page returns. Photos are exposed only as proxy URLs.

const WINDOW_DAYS = 45;
const PAGE = 1000;
// Stop fetching once we have this many rows. The AI search sends the FULL pool
// to the LLM every turn, so this doubles as the token budget: 1000 most recent
// (rows are newest-first) matches aiSearch MAX_CANDIDATES. Older items beyond
// this within the 45-day window are not AI-searchable.
const MAX_ROWS = 1000;

function proxyUrl(filename: string | null | undefined): string | null {
  if (!filename || typeof filename !== "string") return null;
  return `/api/photo/${filename}`;
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { supabase } = auth;

  const cutoffIso = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

  type Row = {
    id: number;
    name: string | null;
    brand: string | null;
    color: string | null;
    feature: string | null;
    place: string | null;
    category: string | null;
    created_at: string;
    management_no: string | null;
    img_url: string | null;
    add_img_url: string | null;
    applicant: string | null;
    return_at: string | null;
    remarks: string | null;
    trash: boolean | null;
    rights_claim: boolean | null;
  };

  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from("lost_items")
      .select(
        "id, name, brand, color, feature, place, category, created_at, management_no, img_url, add_img_url, applicant, return_at, remarks, trash, rights_claim"
      )
      .gte("created_at", cutoffIso)
      .or("trash.is.null,trash.eq.false")
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);

    if (error) {
      return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
    }
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }

  // Product-shaped so the chat result cards / ProductModals can reuse it.
  // (PII fields stay client-side; the client trims them before sending to the LLM.)
  const candidates = rows.map((r) => ({
    ...r,
    signed_img_url: proxyUrl(r.img_url),
    signed_add_img_url: proxyUrl(r.add_img_url),
  }));

  return NextResponse.json({ candidates, count: candidates.length });
}
