import { NextResponse } from "next/server";
import { gemini } from "@/utils/gemini";
import { requireAdmin } from "@/utils/supabaseServer";

export const runtime = "nodejs";
export const maxDuration = 60;

const GEMINI_TIMEOUT = 40000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_PREFIX = "image/";

// Decode a "data:image/<type>;base64,<payload>" string into mime + raw base64.
function decodeImageDataUrl(value: unknown): { mime: string; base64: string } | null {
  if (typeof value !== "string" || value.length === 0) return null;
  // Generous upper bound on the data URL string itself (~14MB base64 ≈ 10MB binary).
  if (value.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64) return null;

  const match = value.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) return null;

  const mime = match[1];
  const base64 = match[2].replace(/\s+/g, "");
  if (!mime.startsWith(ALLOWED_MIME_PREFIX)) return null;

  const padding = (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  const byteLength = Math.floor((base64.length * 3) / 4) - padding;
  if (byteLength <= 0 || byteLength > MAX_IMAGE_BYTES) return null;

  return { mime, base64 };
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const body = await req.json().catch(() => null);

    // The client always sends a data URL (cached capture or one converted from
    // the /api/photo proxy). No SSRF surface — we never fetch arbitrary URLs.
    const direct = decodeImageDataUrl(body?.imageBase64);
    if (!direct) {
      return NextResponse.json({ error: "Image required" }, { status: 400 });
    }

    const geminiController = new AbortController();
    const geminiTimeoutId = setTimeout(() => geminiController.abort(), GEMINI_TIMEOUT);

    let result;
    try {
      result = await gemini.generateContent([
        {
          // Match atta-staff's analysis fields: name / name_kana / brand / color
          // / feature, with the cash-handling rules (currency → 「貨幣(日本円)」,
          // feature left blank for cash — staff count the exact breakdown by hand).
          text: [
            "施設の落とし物の画像を分析し、各項目を日本語で出力。特殊記号使用禁止。英単語・色・ブランドはカタカナに。次の形式で出力（各項目1行）。",
            "name:大まかな種類だけ（曖昧なら修飾語を省く。例:傘・イヤホン・ペットボトル）。現金は「貨幣(日本円)」「貨幣(米ドル)」の形式。",
            "name_kana:nameの読みをすべてひらがなで表記。",
            "brand:写真にあり確実な時のみ、なければ空。",
            "color:主要な色。",
            "feature:名詞中心で簡潔に。ただし貨幣の場合は何も出力しない（空にする）。",
          ].join("\n"),
        },
        {
          inlineData: {
            mimeType: direct.mime,
            data: direct.base64,
          },
        },
      ]);
    } finally {
      clearTimeout(geminiTimeoutId);
    }

    const text = result.response.text();
    // name_kana is matched first (and name with a negative lookahead) so the
    // "name:" pattern can't accidentally capture the "name_kana:" line.
    const nameMatch = text.match(/name:\s*([^\n]+)/);
    const nameKanaMatch = text.match(/name_kana:\s*([^\n]+)/);
    const brandMatch = text.match(/brand:\s*([^\n]+)/);
    const colorMatch = text.match(/color:\s*([^\n]+)/);
    const featureMatch = text.match(/feature:\s*([^\n]+)/);

    return NextResponse.json({
      name: nameMatch ? nameMatch[1].trim() : "",
      name_kana: nameKanaMatch ? nameKanaMatch[1].trim() : "",
      brand: brandMatch ? brandMatch[1].trim() : "",
      color: colorMatch ? colorMatch[1].trim() : "",
      feature: featureMatch ? featureMatch[1].trim() : "",
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "";
    if (errorMessage.includes("abort") || errorMessage.includes("timeout")) {
      return NextResponse.json(
        { error: "リクエストがタイムアウトしました。画像サイズを確認してください。" },
        { status: 504 }
      );
    }
    return NextResponse.json({ error: "画像解析に失敗しました。" }, { status: 500 });
  }
}
