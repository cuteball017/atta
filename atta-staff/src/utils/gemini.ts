// Google Gemini image analysis via the modern unified SDK (@google/genai).
//
// Exposes a single function that takes a captured photo and returns a
// structured, already-parsed description of the lost item. We force JSON output
// with a response schema so parsing is safe; any failure falls back to empty
// fields (the user can always edit the form by hand).

import { GoogleGenAI, Type } from "@google/genai";
import { serverEnv } from "@/utils/env";

// Fields the AI fills in from the photo.
export interface LostItemAnalysis {
  /** 名称 — broad item type, e.g. "傘" (折り畳み傘 → 傘). */
  name: string;
  /** 名称をすべてひらがなにした読み — hidden, kana-search only. */
  name_kana: string;
  /** ブランド名 — brand (katakana) if visible, otherwise empty. */
  brand: string;
  /** 色 — primary colour in katakana, e.g. "ブラック". */
  color: string;
  /** 特徴 — feature description; for cash, the exact denomination breakdown. */
  feature: string;
}

const EMPTY: LostItemAnalysis = {
  name: "",
  name_kana: "",
  brand: "",
  color: "",
  feature: "",
};

const GEMINI_TIMEOUT_MS = 40_000;

// Japanese instruction: analyse the photo of a found item and return JSON. The
// output shape is already pinned by responseSchema, so the prompt only states
// the per-field rules — kept terse to save input tokens.
const PROMPT = [
  "施設の落とし物の画像を分析し、各項目を日本語で出力。英単語・色・ブランドはカタカナに。",
  "name: 大まかな種類、曖昧なら修飾語を省く（例: 傘・イヤホン・ペットボトル）。現金は「貨幣(日本円)」「貨幣(米ドル)」の形式。",
  "name_kana: name の読みをすべてひらがなで表記。",
  "brand: 写真にあるか確実な時のみ、なければ空。color: 主要な色。",
  "feature: 名詞中心で簡潔に。ただし貨幣の場合は何も出力しない（空にする）。",
].join("\n");

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    name_kana: { type: Type.STRING },
    brand: { type: Type.STRING },
    color: { type: Type.STRING },
    feature: { type: Type.STRING },
  },
  required: ["name", "name_kana", "brand", "color", "feature"],
} as const;

let ai: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  if (!ai) ai = new GoogleGenAI({ apiKey: serverEnv.gemini.apiKey });
  return ai;
}

function coerce(parsed: unknown): LostItemAnalysis {
  if (!parsed || typeof parsed !== "object") return { ...EMPTY };
  const o = parsed as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    name: str(o.name),
    name_kana: str(o.name_kana),
    brand: str(o.brand),
    color: str(o.color),
    // Not length-capped — a cash breakdown must stay complete; the register API
    // clamps feature server-side.
    feature: str(o.feature),
  };
}

/**
 * Analyse a base64-encoded JPEG/PNG. Never throws — returns empty fields on
 * any error or timeout so the registration flow can always continue.
 */
export async function analyzeLostItem(
  base64: string,
  mimeType: string
): Promise<LostItemAnalysis> {
  try {
    const call = getAI().models.generateContent({
      model: serverEnv.gemini.model,
      contents: [
        {
          role: "user",
          parts: [
            { text: PROMPT },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.2,
        // Dynamic thinking: little/no reasoning on clear photos, more on hard
        // cases (e.g. accurately counting cash denominations).
        thinkingConfig: { thinkingBudget: -1 },
      },

    });

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("gemini-timeout")), GEMINI_TIMEOUT_MS)
    );

    const response = await Promise.race([call, timeout]);
    const text = response.text;
    if (!text) return { ...EMPTY };

    return coerce(JSON.parse(text));
  } catch {
    // Network error, timeout, or malformed JSON — degrade gracefully.
    return { ...EMPTY };
  }
}
