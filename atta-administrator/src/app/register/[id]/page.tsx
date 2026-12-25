"use client";
import { useEffect, useState, useRef, useCallback, CSSProperties, use } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import WebcamCapture from "@/components/webCam/webCam";
import { useReauth, isReauthCancelled } from "@/components/auth/ReauthProvider";
import styles from "./index.module.css";

interface Params {
  id: string;
}

type Analysis = {
  name?: string;
  name_kana?: string;
  brand?: string;
  color?: string;
  feature?: string;
};

// Japanese yen denominations (largest first) for the cash counter shown in place
// of 特徴 when the item is currency. Staff count the exact breakdown by hand — the
// AI never fabricates counts — and the result is written into feature.
const JPY_DENOMINATIONS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];

function formatJpyFeature(coins: Record<number, number>): string {
  const used = JPY_DENOMINATIONS.filter((d) => (coins[d] ?? 0) > 0);
  if (used.length === 0) return "";
  const total = used.reduce((s, d) => s + d * coins[d], 0);
  const parts = used.map((d) => `${d}円×${coins[d]}`);
  return `合計${total}円（${parts.join("、")}）`;
}

const coinBtnStyle: CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 8,
  border: "1px solid #e95c66",
  background: "#fff",
  color: "#e95c66",
  fontSize: 18,
  fontWeight: 700,
  cursor: "pointer",
  lineHeight: 1,
};
const segBtnStyle = (active: boolean): CSSProperties => ({
  flex: 1,
  padding: "10px 0",
  borderRadius: 8,
  border: `1.5px solid ${active ? "#e95c66" : "#ddd"}`,
  background: active ? "#e95c66" : "#fff",
  color: active ? "#fff" : "#555",
  fontWeight: 700,
  cursor: "pointer",
});

function Page(props: { params: Promise<Params> }) {
  const params = use(props.params);
  const searchParams = useSearchParams();
  const uploadedAt = searchParams.get("uploadedAt") ? parseInt(searchParams.get("uploadedAt") as string) : null;

  // 画像URL
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  // 追加写真（1枚のみ）
  const [additionalImage, setAdditionalImage] = useState<string | null>(null);
  const [showAdditionalCameraModal, setShowAdditionalCameraModal] = useState(false);
  // 画像URL取得のエラー（上部バナーで表示）
  const [imageError, setImageError] = useState<string | null>(null);
  // Gemini の特徴分析エラー（画像の下で表示）
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  // 分析中フラグ：true の間は「画像 + ローディング」のみを表示
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(true);
  // 分析結果の保持（「特徴の分析」要約に使用）
  const [analysis, setAnalysis] = useState<Analysis>({});
  // 評価保存エラー
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  // Prevent double-submit. Reset on failure so the user can retry.
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef(false);

  // AI-filled fields kept as controlled state (needed for the currency switch and
  // for clearing the hidden kana reading when the name is edited).
  const [name, setName] = useState("");
  // Hidden hiragana reading of name (kana search only); cleared if name is edited.
  const [nameKana, setNameKana] = useState("");
  const [feature, setFeature] = useState("");
  // Finder's rights: false = 棄権 (default), true = 有権. Sent to the DB as boolean.
  const [rightsClaim, setRightsClaim] = useState(false);
  // Cash counter (JP yen): { denomination: count }. Shown in place of 特徴 when the
  // AI classifies the item as currency, so staff enter exact counts.
  const [coins, setCoins] = useState<Record<number, number>>({});
  const isCurrency = name.includes("貨幣");
  const coinTotal = JPY_DENOMINATIONS.reduce((sum, d) => sum + d * (coins[d] ?? 0), 0);
  const adjustCoin = (d: number, delta: number) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, (c[d] ?? 0) + delta) }));
  const setCoinCount = (d: number, v: string) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, Math.floor(Number(v) || 0)) }));

  // Simple fields stay uncontrolled (refs).
  const brandRef = useRef<HTMLInputElement>(null);
  const colorRef = useRef<HTMLInputElement>(null);
  const placeRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const remarksRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  // 登録 API はセッション切れ（401）時にその場で再ログインできる fetch を使う
  const { authFetch } = useReauth();

  /**
   * Apply analysis result to the form. Empty values leave fields blank so the
   * user can fill them in manually.
   */
  const applyAnalysisToForm = useCallback((data: Analysis | null) => {
    setAnalysis(data ?? {});
    setName(data?.name ?? "");
    setNameKana(data?.name_kana ?? "");
    setFeature(data?.feature ?? "");
    if (brandRef.current) brandRef.current.value = data?.brand ?? "";
    if (colorRef.current) colorRef.current.value = data?.color ?? "";
  }, []);

  /**
   * Call /api/gemini with an `imageBase64` data URL. The server only accepts
   * base64 — the client is responsible for getting the bytes.
   */
  const analyzeImage = useCallback(
    async (imageBase64: string) => {
      setAnalysisError(null);
      setIsAnalyzing(true);
      try {
        const res = await fetch(`/api/gemini`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64 }),
        });
        if (!res.ok) throw new Error("Gemini API 応答エラー");
        const data: Analysis = await res.json();
        applyAnalysisToForm(data ?? {});
      } catch (e) {
        console.error(e);
        setAnalysisError("特徴抽出に失敗しました。手入力するか、再試行してください。");
        applyAnalysisToForm(null);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [applyAnalysisToForm]
  );

  /**
   * The captured image lives in sessionStorage (set by WebCamCapture right
   * before navigation). The photo isn't uploaded until submit, so if the cache
   * is gone we can't proceed.
   */
  const fetchImageData = useCallback(async () => {
    setImageError(null);
    setAnalysisError(null);
    setIsAnalyzing(true);

    let cachedDataUrl: string | null = null;
    try {
      cachedDataUrl = sessionStorage.getItem(`captured-${params.id}`);
    } catch {
      cachedDataUrl = null;
    }

    if (!cachedDataUrl) {
      setImageError("画像が見つかりません。撮影し直してください。");
      setIsAnalyzing(false);
      return;
    }

    setImgUrl(cachedDataUrl);
    await analyzeImage(cachedDataUrl);
  }, [params.id, analyzeImage]);

  const lastInitializedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastInitializedIdRef.current !== params.id) {
      lastInitializedIdRef.current = params.id;
      fetchImageData();
    }
  }, [params.id, fetchImageData]);

  /**
   * 登録処理
   */
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (isSubmitting) return;

    const category = categoryRef.current?.value;
    if (!category || category === "") {
      alert("カテゴリーを入力してください");
      return;
    }

    if (!imgUrl || !imgUrl.startsWith("data:")) {
      alert("画像が見つかりません。撮影し直してください。");
      return;
    }

    const brand = brandRef.current?.value;
    const color = colorRef.current?.value;
    const place = placeRef.current?.value;
    const remarks = remarksRef.current?.value;
    // For currency, feature is the exact coin/bill breakdown from the counter.
    const featureValue = isCurrency ? formatJpyFeature(coins) : feature;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    let succeeded = false;
    try {
      const response = await authFetch(`/api/register/${params.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          name_kana: nameKana,
          brand,
          color,
          feature: featureValue,
          place,
          category,
          remarks,
          rights_claim: rightsClaim,
          mainImage: imgUrl,
          additionalImage: additionalImage,
        }),
      });

      if (!response.ok) {
        alert("登録に失敗しました。");
        return;
      }

      succeeded = true;

      try {
        sessionStorage.removeItem(`captured-${params.id}`);
      } catch {
        /* no-op */
      }

      // lead_time 保存 (登録完了後) — best-effort, failure doesn't undo registration.
      setEvaluationError(null);
      if (uploadedAt) {
        const leadTimeMs = Date.now() - uploadedAt;
        const leadTimeSeconds = parseFloat((leadTimeMs / 1000).toFixed(2));
        try {
          const evaluationResponse = await fetch("/api/evaluation-factor", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ leadTime: leadTimeSeconds }),
          });
          if (!evaluationResponse.ok) {
            setEvaluationError("時間測定の保存に失敗しました（登録は完了しました）");
          }
        } catch {
          setEvaluationError("時間測定の保存に失敗しました（登録は完了しました）");
        }
      }

      alert("登録しました。");
      if (evaluationError) alert(evaluationError);

      router.push(`/register?mode=camera`);
    } catch (e) {
      // 再ログインを取りやめた場合は何も出さない（写真・入力はそのまま残る）
      if (!isReauthCancelled(e)) alert("登録に失敗しました。");
    } finally {
      if (!succeeded) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const handleAdditionalImageCapture = (imageDataUrl: string) => {
    setAdditionalImage(imageDataUrl);
    setShowAdditionalCameraModal(false);
  };

  const removeAdditionalImage = () => {
    setAdditionalImage(null);
  };

  const handleRetryAll = () => {
    fetchImageData();
  };

  const handleRetryAnalyze = () => {
    if (!imgUrl) return;
    if (imgUrl.startsWith("data:")) {
      analyzeImage(imgUrl);
    } else {
      fetchImageData();
    }
  };

  return (
    <>
      {imageError && (
        <div className={styles.errorBanner} role="alert" aria-live="assertive">
          <span>{imageError}</span>
          <button type="button" className={styles.retryButton} onClick={handleRetryAll}>
            再試行
          </button>
        </div>
      )}

      {isAnalyzing ? (
        <div className={styles.loadingWrap}>
          {imgUrl && (
            <div className={styles.imgWrapper}>
              <Image src={imgUrl} width={240} height={240} alt="解析対象の画像" className={styles.img} />
            </div>
          )}
          <div className={styles.status} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <span>画像を解析中です…</span>
          </div>
        </div>
      ) : null}

      <form onSubmit={onSubmit} className={styles.form}>
        {!isAnalyzing && imgUrl && (
          <div className={styles.imgWrapper}>
            <Image src={imgUrl} width={240} height={240} alt="解析対象の画像" className={styles.img} />
          </div>
        )}

        {analysisError && (
          <div className={styles.inlineError} role="alert" aria-live="assertive">
            <div>{analysisError}</div>
            <button type="button" className={styles.retryButtonDark} onClick={handleRetryAnalyze}>
              特徴分析を再試行
            </button>
          </div>
        )}

        {!isAnalyzing &&
          !analysisError &&
          (analysis?.feature || analysis?.name || analysis?.brand || analysis?.color) && (
            <div className={styles.analysisBox}>
              <h3 className={styles.analysisTitle}>特徴の分析</h3>
              <ul className={styles.analysisList}>
                {analysis?.name && (
                  <li>
                    <strong>名称:</strong> {analysis.name}
                  </li>
                )}
                {analysis?.brand && (
                  <li>
                    <strong>ブランド:</strong> {analysis.brand}
                  </li>
                )}
                {analysis?.color && (
                  <li>
                    <strong>色:</strong> {analysis.color}
                  </li>
                )}
                {analysis?.feature && (
                  <li>
                    <strong>特徴:</strong> {analysis.feature}
                  </li>
                )}
              </ul>
            </div>
          )}

        <div className={styles.inputContainer}>
          <div className={styles.inputBox}>
            <label htmlFor="name">名称</label>
            <input
              type="text"
              id="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameKana(""); // edited name → AI reading no longer valid
              }}
              placeholder="例）ワイヤレスイヤホン"
              aria-label="名称"
            />
          </div>
          <div className={styles.inputBox}>
            <label htmlFor="brand">ブランド名</label>
            <input type="text" id="brand" ref={brandRef} placeholder="例）Sony" aria-label="ブランド名" />
          </div>
          <div className={styles.inputBox}>
            <label htmlFor="color">色</label>
            <input type="text" id="color" ref={colorRef} placeholder="例）ブラック" aria-label="色" />
          </div>

          {isCurrency ? (
            <div style={{ marginBottom: 10 }}>
              <div style={{ marginBottom: 6, fontWeight: 600, fontSize: 14 }}>
                金種・枚数（合計 {coinTotal.toLocaleString()}円）
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {JPY_DENOMINATIONS.map((d) => (
                  <div
                    key={d}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
                  >
                    <span style={{ minWidth: 72, fontWeight: 600 }}>{d.toLocaleString()}円</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button type="button" onClick={() => adjustCoin(d, -1)} style={coinBtnStyle} aria-label={`${d}円を1枚減らす`}>
                        −
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={coins[d] ?? 0}
                        onChange={(e) => setCoinCount(d, e.target.value)}
                        style={{ width: 60, textAlign: "center", padding: "6px", borderRadius: 5, border: "1px solid #ccc" }}
                        aria-label={`${d}円の枚数`}
                      />
                      <button type="button" onClick={() => adjustCoin(d, 1)} style={coinBtnStyle} aria-label={`${d}円を1枚増やす`}>
                        ＋
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.inputBox}>
              <label htmlFor="feature">特徴</label>
              <input
                type="text"
                id="feature"
                value={feature}
                onChange={(e) => setFeature(e.target.value)}
                placeholder="例）ノイズキャンセリング、ケース付属 など"
                aria-label="特徴"
              />
            </div>
          )}

          <div className={styles.inputBox}>
            <label htmlFor="place">場所</label>
            <input type="text" id="place" ref={placeRef} placeholder="例）H棟1F エントランス" aria-label="場所" />
          </div>
          <div className={styles.inputBox}>
            <label htmlFor="category">カテゴリー</label>
            <select id="category" ref={categoryRef} className={styles.selectBox} defaultValue="" aria-label="カテゴリー">
              <option value="" disabled>
                カテゴリーを選択
              </option>
              <option value="モバイル機器">モバイル機器</option>
              <option value="周辺機器">周辺機器</option>
              <option value="時計">時計</option>
              <option value="文具">文具</option>
              <option value="書籍・書類">書籍・書類</option>
              <option value="衣類・靴下">衣類・靴下</option>
              <option value="イヤホン">イヤホン</option>
              <option value="日用品・雑貨">日用品・雑貨</option>
              <option value="飲食物">飲食物</option>
              <option value="貴重品">貴重品</option>
            </select>
          </div>

          {/* 権利（拾得者の権利主張）: 棄権 / 有権 */}
          <div className={styles.inputBox}>
            <label>権利</label>
            <div style={{ display: "flex", gap: 8, flex: 1 }}>
              <button type="button" onClick={() => setRightsClaim(false)} style={segBtnStyle(!rightsClaim)}>
                棄権
              </button>
              <button type="button" onClick={() => setRightsClaim(true)} style={segBtnStyle(rightsClaim)}>
                有権
              </button>
            </div>
          </div>

          <div className={styles.inputBox}>
            <label htmlFor="remarks">備考</label>
            <textarea
              id="remarks"
              ref={remarksRef}
              placeholder="例）傷あり、バッテリー残量70% など"
              aria-label="備考"
              rows={3}
              style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }}
            />
          </div>

          {/* 追加写真セクション */}
          <div className={styles.additionalImagesSection}>
            <div className={styles.additionalImagesHeader}>
              <label>画像の追加</label>
              {!additionalImage && (
                <button
                  type="button"
                  className={styles.addImageButton}
                  onClick={() => setShowAdditionalCameraModal(true)}
                  aria-label="写真を追加"
                >
                  +
                </button>
              )}
            </div>

            {additionalImage && (
              <div className={styles.additionalImageWrapper}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={additionalImage} alt="追加写真" className={styles.additionalImage} />
                <button
                  type="button"
                  className={styles.deleteImageButton}
                  onClick={() => removeAdditionalImage()}
                  aria-label="写真を削除"
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>

        {showAdditionalCameraModal && (
          <div className={styles.cameraModalOverlay}>
            <WebcamCapture
              onCapture={handleAdditionalImageCapture}
              onBack={() => setShowAdditionalCameraModal(false)}
            />
          </div>
        )}

        {!isAnalyzing && (
          <button className={styles.button} type="submit" disabled={isSubmitting}>
            {isSubmitting ? "登録中..." : "登録する"}
          </button>
        )}
      </form>
    </>
  );
}

export default Page;
