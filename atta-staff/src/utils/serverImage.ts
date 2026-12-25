// Server-only helpers for validating/decoding the data URLs the client sends.
// Defends against oversized payloads and non-image MIME types before we hand
// bytes to Gemini or the photo storage.

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

/** Parse "data:image/<type>;base64,<payload>" into mime + raw base64. */
export function decodeImageDataUrl(
  value: unknown
): { mime: string; base64: string } | null {
  if (typeof value !== "string" || value.length === 0) return null;
  // Upper bound on the data URL string (~14MB base64 ≈ 10MB binary).
  if (value.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64) return null;

  const match = value.match(
    /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/
  );
  if (!match) return null;

  const mime = match[1];
  const base64 = match[2].replace(/\s+/g, "");
  if (!mime.startsWith("image/")) return null;

  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const byteLength = Math.floor((base64.length * 3) / 4) - padding;
  if (byteLength <= 0 || byteLength > MAX_IMAGE_BYTES) return null;

  return { mime, base64 };
}

/** Decode a data URL (or bare base64) into bytes, or null if invalid/oversized. */
export function dataUrlToBytes(input: unknown): Uint8Array | null {
  if (typeof input !== "string") return null;
  try {
    const commaIdx = input.indexOf(",");
    const payload =
      commaIdx >= 0 && input.startsWith("data:")
        ? input.slice(commaIdx + 1)
        : input;
    if (!/^[A-Za-z0-9+/=\s]+$/.test(payload)) return null;
    const buf = Buffer.from(payload.replace(/\s+/g, ""), "base64");
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}
