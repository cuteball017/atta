import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
} as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function proxyUrl(filename: string | null | undefined): string | null {
  if (!filename || typeof filename !== "string") return null;
  return `/api/photo/${filename}`;
}

export async function GET(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const { searchParams } = new URL(req.url);

    // Pagination (default 50/page, capped at 200).
    const rawLimit = Number(searchParams.get("limit") ?? "50");
    const rawOffset = Number(searchParams.get("offset") ?? "0");
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 200)) : 50;
    const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;

    // Filters.
    const q = (searchParams.get("q") ?? "").trim().slice(0, 100);
    // category: カンマ区切りで複数。すべての条件は AND で組み合わさる。
    //   実物カテゴリー → p_categories（配列内は OR 結合）
    //   ゴミ箱         → p_trash = true
    //   返却完了       → p_returned = true
    const categoryRaw = (searchParams.get("category") ?? "").trim();
    let trash = false;
    let returned = false;
    let categories: string[] | null = null;
    if (categoryRaw) {
      const parts = categoryRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      trash = parts.includes("ゴミ箱");
      returned = parts.includes("返却完了");
      const real = parts.filter((s) => s !== "ゴミ箱" && s !== "返却完了");
      categories = real.length > 0 ? real : null;
    }
    const startDateRaw = (searchParams.get("start_date") ?? "").trim();
    const endDateRaw = (searchParams.get("end_date") ?? "").trim();
    const hideCompleted = searchParams.get("hide_completed") === "1";

    // Only forward well-formed dates; anything else becomes "" (no bound).
    const startDate = DATE_RE.test(startDateRaw) ? startDateRaw : "";
    const endDate = DATE_RE.test(endDateRaw) ? endDateRaw : "";

    // Place filtering — "客室"(room) is defined as a digits-only place.
    //   place_scope: "room" (客室のみ) | "other" (客室以外) | "" (both checked)
    //   place_room:  specific room number (digits only)
    const placeScope = (searchParams.get("place_scope") ?? "").trim();
    const placeRoom = (searchParams.get("place_room") ?? "").replace(/[^0-9]/g, "");

    // Full-text search + every filter is done inside the PGroonga-backed RPC
    // (search_lost_items). PGroonga's &@ operator can't be expressed through
    // the PostgREST query builder, so the search lives in a DB function.
    // The function runs as `security invoker`, so RLS still isolates rows.
    // Fetch one extra row to compute `hasMore` without a separate COUNT.
    const { data, error } = await supabase.rpc("search_lost_items", {
      p_q: q,
      p_categories: categories,
      p_trash: trash,
      p_returned: returned,
      p_start_date: startDate,
      p_end_date: endDate,
      p_hide_completed: hideCompleted,
      p_place_scope: placeScope,
      p_place_room: placeRoom,
      p_limit: limit + 1,
      p_offset: offset,
    });

    if (error) {
      // Log the detailed DB/RPC error server-side only; return a generic
      // message so schema/function internals don't leak to the client.
      console.error("productList RPC error:", error);
      return NextResponse.json(
        { error: "一覧の取得に失敗しました" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const rows = (data ?? []) as any[];
    const hasMore = rows.length > limit;
    const visible = rows.slice(0, limit);

    const enriched = visible.map((row: any) => ({
      ...row,
      signed_img_url: proxyUrl(row.img_url),
      signed_add_img_url: proxyUrl(row.add_img_url),
    }));

    return NextResponse.json(
      { data: enriched, hasMore },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (e) {
    console.error("productList unexpected error:", e);
    return NextResponse.json(
      { error: "サーバーエラーが発生しました" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
