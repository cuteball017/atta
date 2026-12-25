import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

const MAX_FIELD_LEN = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clamp(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.length > max ? v.slice(0, max) : v;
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

    const name = clamp(body.name, MAX_FIELD_LEN);
    const address = clamp(body.address, MAX_FIELD_LEN);
    const phone = clamp(body.phone, MAX_FIELD_LEN);
    const startDate = typeof body.startDate === "string" ? body.startDate : "";
    const endDate = typeof body.endDate === "string" ? body.endDate : "";
    const categories = Array.isArray(body.categories)
      ? body.categories.filter((c: unknown): c is string => typeof c === "string" && c.length > 0 && c.length <= MAX_FIELD_LEN)
      : null;
    const includeReturned = body.includeReturned === true;

    if (!name || !address || !phone) {
      return NextResponse.json(
        { error: "必須フィールドが不足しています" },
        { status: 400 }
      );
    }

    if (startDate && !DATE_RE.test(startDate)) {
      return NextResponse.json({ error: "Invalid startDate" }, { status: 400 });
    }
    if (endDate && !DATE_RE.test(endDate)) {
      return NextResponse.json({ error: "Invalid endDate" }, { status: 400 });
    }

    // Empty categories array = user unchecked everything → return no items.
    if (categories && categories.length === 0) {
      return NextResponse.json({
        formData: { name, address, phone },
        items: [],
        currentDate: new Date().toLocaleDateString("ja-JP", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          timeZone: "Asia/Tokyo",
        }),
      });
    }

    let query = supabase
      .from("lost_items")
      .select("id, name, brand, color, feature, remarks, created_at, place, category, management_no, rights_claim")
      .or("trash.is.null,trash.eq.false")
      .order("id", { ascending: true });

    if (startDate) {
      const startUTC = new Date(`${startDate}T00:00:00+09:00`).toISOString();
      query = query.gte("created_at", startUTC);
    }
    if (endDate) {
      const endUTC = new Date(`${endDate}T23:59:59.999+09:00`).toISOString();
      query = query.lte("created_at", endUTC);
    }
    if (categories && categories.length > 0) {
      query = query.in("category", categories);
    }
    // 返却完了 status filter — default (off) excludes already-returned items
    // so the PDF only lists items currently being stored. When enabled,
    // the return_at filter is dropped, including returned items as well.
    if (!includeReturned) {
      query = query.is("return_at", null);
    }

    const { data: items, error } = await query;

    if (error) {
      return NextResponse.json(
        { error: "データ取得に失敗しました" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      formData: { name, address, phone },
      items: items || [],
      currentDate: new Date().toLocaleDateString("ja-JP", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: "Asia/Tokyo",
      }),
    });
  } catch {
    return NextResponse.json(
      { error: "サーバーエラーが発生しました" },
      { status: 500 }
    );
  }
}
