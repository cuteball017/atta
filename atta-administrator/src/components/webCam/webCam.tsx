"use client";
import { useRef, useState, useCallback, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Webcam from "react-webcam";
import styles from "./index.module.css";
import { resizeImageDataUrl } from "@/utils/imageResize";
import { useNavBarVisibility } from "@/components/navBar/NavBarContext";

const videoConstraints = {
  width: 960,
  height: 960,
  facingMode: "environment",
};

const WebCamCapture: React.FC<{ onBack?: () => void; onCapture?: (imageDataUrl: string) => void }> = ({ onBack, onCapture }) => {
  const webcamRef = useRef<Webcam>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [picId, setPicId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const { setHidden } = useNavBarVisibility();

  // Hide global NavBar while the camera is actively running.
  useEffect(() => {
    setHidden(true);
    return () => setHidden(false);
  }, [setHidden]);

  // body のスクロールを止める
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, []);

  const capture = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setUrl(imageSrc);
    }
  }, [webcamRef]);

  const register = async () => {
    if (!url || isLoading) return;
    setIsLoading(true);

    let resized: string;
    try {
      // Resize client-side so uploads/analysis are dealing with ~100~200KB
      // instead of multi-MB camera output.
      resized = await resizeImageDataUrl(url, 768, 0.85);
    } catch {
      alert("画像処理に失敗しました");
      setIsLoading(false);
      return;
    }

    // Additional image mode — caller handles storage, just hand back the data URL.
    if (onCapture) {
      onCapture(resized);
      setIsLoading(false);
      return;
    }

    // Generate a draft ID and stash the captured image in sessionStorage.
    // The upload + DB insert both happen at /register/[id] submit time, so we
    // never leave an orphaned photo behind when the user abandons the flow.
    const draftId = (typeof crypto !== "undefined" && "randomUUID" in crypto)
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const startedAt = Date.now();

    try {
      sessionStorage.setItem(`captured-${draftId}`, resized);
    } catch {
      alert("画像の保存に失敗しました（容量不足の可能性）");
      setIsLoading(false);
      return;
    }

    setPicId(draftId);
    router.push(`/register/${draftId}?uploadedAt=${startedAt}`);
  };

  return (
    <>
      {!url && (
        <div className={styles.cameraContainer}>
          <div className={styles.cameraViewport}>
            <Webcam
              audio={false}
              ref={webcamRef}
              screenshotFormat="image/jpeg"
              videoConstraints={videoConstraints}
              className={styles.webcam}
            />
          </div>
          <div className={styles.cameraControls}>
            <button onClick={() => onBack ? onBack() : router.back()} className={styles.backButton} aria-label="戻る">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button onClick={capture} className={styles.captureButton} aria-label="撮影">
              <div className={styles.captureButtonInner}></div>
            </button>
            <button
              onClick={() => router.push("/")}
              className={styles.homeButton}
              aria-label="ホームへ"
              type="button"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12L12 3l9 9M5 10v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V10" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {url && (
        <div className={styles.previewContainer}>
          <div className={styles.previewImage}>
            <img src={url} alt="Screenshot" className={styles.capturedImage} />
          </div>
          <div className={styles.previewControls}>
            <button
              onClick={() => {
                setUrl(null);
              }}
              className={styles.retakeButton}
              disabled={isLoading}
              style={{ opacity: isLoading ? 0.5 : 1, cursor: isLoading ? "not-allowed" : "pointer" }}
            >
              撮り直す
            </button>
            <button
              onClick={() => {
                register();
              }}
              className={styles.registerButton}
              disabled={isLoading}
              style={{ opacity: isLoading ? 0.5 : 1, cursor: isLoading ? "not-allowed" : "pointer" }}
            >
              {isLoading ? "準備中..." : "画像分析"}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default WebCamCapture;
