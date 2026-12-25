import { NextResponse } from "next/server";
import { requireUser } from "@/utils/supabaseServer";
import { analyzeLostItem } from "@/utils/gemini";
import { decodeImageDataUrl } from "@/utils/serverImage";

export const runtime = "nodejs";
export const maxDuration = 60;

// Analyse a captured photo and return structured fields for the form.
// The client always sends a data URL it already holds in memory — we never
// fetch arbitrary URLs, so there's no SSRF surface.
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.error) return auth.error;

    const body = await req.json().catch(() => null);
    const decoded = decodeImageDataUrl(body?.imageBase64);
    if (!decoded) {
      return NextResponse.json({ error: "Image required" }, { status: 400 });
    }

    // analyzeLostItem never throws — it degrades to empty fields on failure,
    // so the user can always continue by typing.
    const analysis = await analyzeLostItem(decoded.base64, decoded.mime);
    return NextResponse.json(analysis);
  } catch {
    return NextResponse.json(
      { error: "画像解析に失敗しました。" },
      { status: 500 }
    );
  }
}
