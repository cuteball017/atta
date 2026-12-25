import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";
import {
  CSV_MAX_ROWS,
  todayJstStr,
  validateImportRow,
  type CsvImportRow,
} from "@/utils/csvImport";

export const runtime = "nodejs";

// CSV一括登録。
// プレビュー画面で検証済みでも、ここで全行をゼロから再検証する
// （ブラウザ検証はバイパスできるため、クライアントは信用しない）。
// 1行でも不合格なら 400 で全体を拒否し、DBには触れない。
// 挿入は「1回の配列INSERT」= 単一ステートメント = 全行成功か0行かの二択。
// 途中まで登録された中間状態は生じない。management_no 採番トリガーの
// カウンター更新も同一トランザクション内なので、失敗時は欠番も残らない。
export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || !Array.isArray((body as { rows?: unknown }).rows)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    const rows = (body as { rows: unknown[] }).rows;

    if (rows.length === 0) {
      return NextResponse.json({ error: "登録する行がありません" }, { status: 400 });
    }
    if (rows.length > CSV_MAX_ROWS) {
      return NextResponse.json(
        { error: `一度に登録できるのは${CSV_MAX_ROWS}行までです` },
        { status: 400 }
      );
    }

    const todayJst = todayJstStr();
    const validated: CsvImportRow[] = [];
    const rowErrors: { row: number; message: string }[] = [];
    rows.forEach((r, i) => {
      const result = validateImportRow(r, todayJst);
      if (result.ok) {
        validated.push(result.value);
      } else {
        // row はCSVのデータ行番号（1始まり）としてクライアントに返す。
        rowErrors.push({ row: i + 1, message: result.message });
      }
    });

    if (rowErrors.length > 0) {
      return NextResponse.json(
        {
          error: "検証エラーがあるため、1件も登録していません",
          rowErrors,
        },
        { status: 400 }
      );
    }

    // 写真なし登録は、手入力の登録と同じく "sample_pic" を入れる
    // （一覧側は img_url === "sample_pic" でプレースホルダー画像を表示する）。
    const inserts = validated.map((v) => ({
      name: v.name,
      name_kana: "",
      rights_claim: v.rights_claim,
      brand: v.brand,
      color: v.color,
      feature: v.feature,
      place: v.place,
      img_url: "sample_pic",
      category: v.category,
      remarks: v.remarks,
      add_img_url: null,
      created_at: v.created_at,
    }));

    const { error } = await supabase.from("lost_items").insert(inserts);
    if (error) {
      console.error("csvImport insert error:", error.code);
      return NextResponse.json(
        { error: "保存に失敗しました（1件も登録されていません）" },
        { status: 500 }
      );
    }

    return NextResponse.json({ response: "success", count: inserts.length });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
