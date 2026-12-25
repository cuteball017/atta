"use client";

import { useEffect, useRef, useState, useCallback, ChangeEvent } from "react";
import Webcam from "react-webcam";
import styles from "./index.module.css";
import { useT } from "@/components/i18n/langProvider";
import { resizeImageDataUrl, resizeImageFile } from "@/utils/imageResize";

// Sensor-NATIVE 4:3 landscape numbers on purpose: getUserMedia evaluates
// width/height against the sensor's native (landscape) orientation, and the
// browser then rotates the track to match how the phone is held — so a
// portrait phone receives 1440×1920 (3:4) automatically. Requesting portrait
// numbers (or an aspectRatio hint) here confuses mode selection on some
// devices and produces an unrotated landscape preview. No square request →
// no sensor crop → full field of view, like the stock camera app.
// These are "ideal" constraints: devices without 1920×1440 fall back to the
// closest supported 4:3 mode instead of failing.
const videoConstraints = {
  width: 1920,
  height: 1440,
  facingMode: "environment",
};

interface WebCamCaptureProps {
  onBack: () => void;
  /** Receives a resized JPEG data URL (already ~400–650KB). */
  onConfirm: (imageDataUrl: string) => void;
  /** Label for the confirm button (defaults to the "AIで分析" wording). */
  confirmLabel?: string;
}

// Full-screen camera capture: snap → preview → confirm/retake. A file picker
// fallback covers devices without a usable camera (e.g. desktop). The
// confirmed image is handed back as a resized data URL; the parent decides
// where it goes next.
export default function WebCamCapture({
  onBack,
  onConfirm,
  confirmLabel,
}: WebCamCaptureProps) {
  const { t } = useT();
  const webcamRef = useRef<Webcam>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Lock the screen to portrait WHILE the camera UI is open, and release it
  // on leave — the rest of the app keeps the system's rotation setting.
  // Best-effort: works in the installed PWA (Android); plain browser tabs and
  // iOS don't support lock() and simply ignore it (promise rejection caught).
  useEffect(() => {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
      unlock?: () => void;
    };
    orientation?.lock?.("portrait").catch(() => {});
    return () => {
      try {
        orientation?.unlock?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const capture = useCallback(() => {
    const shot = webcamRef.current?.getScreenshot();
    if (shot) setPreview(shot);
  }, []);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFile(file);
      setPreview(resized);
    } catch {
      setError(t.errors.unexpected);
    }
  };

  const confirm = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      // Already-resized file-picker images pass through unchanged; webcam
      // screenshots get shrunk here.
      const resized = preview.startsWith("data:image/jpeg")
        ? await resizeImageDataUrl(preview, 1280, 0.9)
        : preview;
      onConfirm(resized);
    } catch {
      setError(t.errors.unexpected);
      setBusy(false);
    }
  };

  // Full-screen "rotate back to portrait" prompt: shown by CSS only when a
  // PHONE is in landscape (short landscape viewport — desktop stays usable).
  // Complements the orientation lock, which browsers only honor when the app
  // is installed; in a plain tab this overlay is the fallback.
  const rotateGuard = (
    <div className={styles.rotateOverlay} role="alert">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18h.01" />
      </svg>
      {t.camera.portraitOnly}
    </div>
  );

  if (preview) {
    return (
      <div className={styles.previewScreen}>
        {rotateGuard}
        <div className={styles.previewImageWrap}>
          {/* Plain <img>: the captured blob is shown directly, never re-fetched. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" className={styles.previewImage} />
        </div>
        <div className={styles.previewControls}>
          <button
            type="button"
            className={styles.retake}
            onClick={() => setPreview(null)}
            disabled={busy}
          >
            {t.camera.retake}
          </button>
          <button
            type="button"
            className={styles.analyze}
            onClick={confirm}
            disabled={busy}
          >
            {busy ? t.camera.preparing : confirmLabel ?? t.camera.analyze}
          </button>
        </div>
        {error && <p className={styles.error}>{error}</p>}
      </div>
    );
  }

  return (
    <div className={styles.cameraScreen}>
      {rotateGuard}
      <div className={styles.viewport}>
        <Webcam
          audio={false}
          ref={webcamRef}
          screenshotFormat="image/jpeg"
          // Lossless-quality first encode: the frame is JPEG-compressed only
          // once, at the final resize (react-webcam's default 0.92 here would
          // add a second, earlier generation of loss).
          screenshotQuality={1}
          // Capture at the STREAM's resolution (1440×1920). Without this,
          // react-webcam sizes the screenshot canvas to the <video>'s CSS
          // width (~390px on phones), so the high-res stream would never reach
          // the saved file and the later "resize to 1280" would have nothing
          // to shrink.
          forceScreenshotSourceSize
          videoConstraints={videoConstraints}
          className={styles.video}
          onUserMediaError={() => setError(t.camera.permissionError)}
        />
        {/* Centering guide (screen-only overlay — never in the photo). The
            prompt analyses the CENTRAL object, so the brackets nudge staff to
            put the item where the AI will look. */}
        <div className={styles.frameGuide} aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.back}
          onClick={onBack}
          aria-label={t.common.back}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <button
          type="button"
          className={styles.shutter}
          onClick={capture}
          aria-label={t.camera.capture}
        >
          <span className={styles.shutterInner} />
        </button>

        <label className={styles.library} aria-label={t.camera.chooseFromLibrary}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="9" cy="10" r="1.6" />
            <path strokeLinecap="round" strokeLinejoin="round" d="m4 18 5-5 4 4 3-3 4 4" />
          </svg>
          <input
            type="file"
            accept="image/*"
            className={styles.fileInput}
            onChange={onFile}
          />
        </label>
      </div>
    </div>
  );
}
