"use client";

import { useRouter } from "next/navigation";
import WebCamCapture from "@/components/webCam/webCam";
import { setDraft } from "@/utils/registerDraft";
import { useT } from "@/components/i18n/langProvider";

export default function CameraPage() {
  const router = useRouter();
  const { t } = useT();

  function handleConfirm(imageDataUrl: string) {
    try {
      // Stash the capture before moving on. The image stays in sessionStorage
      // so the preview is shown from memory, not re-fetched from storage.
      // A new capture = a new item: blank the AI fields left by a previous
      // analysis (setDraft merges), so a retake opens a CLEAN form instead of
      // showing the old item until the new analysis lands. analysisStartedAt
      // is deliberately kept — lead time measures from the FIRST analysis,
      // retakes included.
      setDraft({
        imageDataUrl,
        analyzed: false,
        name: "",
        name_kana: "",
        brand: "",
        color: "",
        feature: "",
      });
    } catch {
      alert(t.errors.unexpected);
      return;
    }
    // Go straight to the form — it runs the AI analysis in the background while
    // the staff fills the manual fields (no separate analysis/wait screen).
    router.push("/register/new");
  }

  return (
    // Black page behind the camera overlay: if the overlay ever fails to cover
    // the full screen (old-WebView quirks), the leak shows as black, not a
    // white band. Invisible on healthy devices — the overlay covers it all.
    <div style={{ background: "#000", minHeight: "100vh" }}>
      {/* Back POPS to home (entered via push from home) instead of pushing a
          new home entry — keeps home at the stack bottom so Android back exits
          there. */}
      <WebCamCapture onBack={() => router.back()} onConfirm={handleConfirm} />
    </div>
  );
}
