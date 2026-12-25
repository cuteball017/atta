// Client-only helpers for shrinking captured photos before upload/analysis.
// Reduces large webcam captures (often 1~3MB) to ~100~200KB, which cuts
// upload time, Gemini analysis time, and network usage.

const DEFAULT_MAX_DIM = 768;
const DEFAULT_QUALITY = 0.85;

/**
 * Resize a data URL (e.g. from `webcamRef.getScreenshot()`) so the longest
 * side fits within `maxDim` pixels, encoded as JPEG.
 */
export async function resizeImageDataUrl(
  dataUrl: string,
  maxDim: number = DEFAULT_MAX_DIM,
  quality: number = DEFAULT_QUALITY
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      if (w === 0 || h === 0) {
        reject(new Error("Image has zero dimensions"));
        return;
      }
      const longest = Math.max(w, h);
      const scale = longest > maxDim ? maxDim / longest : 1;
      const targetW = Math.round(w * scale);
      const targetH = Math.round(h * scale);

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas 2D context unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("Image decode failed"));
    img.src = dataUrl;
  });
}
