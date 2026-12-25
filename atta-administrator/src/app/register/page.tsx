"use client";
import { useState, useRef, useEffect, CSSProperties } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import WebcamCapture from "@/components/webCam/webCam";
import { useReauth, isReauthCancelled } from "@/components/auth/ReauthProvider";
import styles from "./index.module.css";

// Cash counter (JP yen) shown in place of 特徴 when the name is currency — matches
// the camera-register flow and atta-staff. Staff enter exact counts; the result
// is written into feature.
const JPY_DENOMINATIONS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];
function formatJpyFeature(coins: Record<number, number>): string {
  const used = JPY_DENOMINATIONS.filter((d) => (coins[d] ?? 0) > 0);
  if (used.length === 0) return "";
  const total = used.reduce((s, d) => s + d * coins[d], 0);
  return `合計${total}円（${used.map((d) => `${d}円×${coins[d]}`).join("、")}）`;
}
const coinBtnStyle: CSSProperties = {
  width: 34, height: 34, borderRadius: 8, border: "1px solid #e95c66",
  background: "#fff", color: "#e95c66", fontSize: 18, fontWeight: 700, cursor: "pointer", lineHeight: 1,
};
const segBtnStyle = (active: boolean): CSSProperties => ({
  flex: 1, padding: "10px 0", borderRadius: 8,
  border: `1.5px solid ${active ? "#e95c66" : "#ddd"}`,
  background: active ? "#e95c66" : "#fff", color: active ? "#fff" : "#555",
  fontWeight: 700, cursor: "pointer",
});

/**
 * テキスト入力の登録フォーム。
 * 画像 ID を使わず、入力内容をそのまま POST して登録する。
 */
function ManualRegisterForm({ onBack, onSuccess }: { onBack: () => void; onSuccess?: () => void }) {
  // name / feature are controlled so the currency cash-counter can switch in.
  const [name, setName] = useState("");
  const [feature, setFeature] = useState("");
  // Finder's rights: false = 棄権 (default), true = 有権.
  const [rightsClaim, setRightsClaim] = useState(false);
  const [coins, setCoins] = useState<Record<number, number>>({});
  const isCurrency = name.includes("貨幣");
  const coinTotal = JPY_DENOMINATIONS.reduce((s, d) => s + d * (coins[d] ?? 0), 0);
  const adjustCoin = (d: number, delta: number) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, (c[d] ?? 0) + delta) }));
  const setCoinCount = (d: number, v: string) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, Math.floor(Number(v) || 0)) }));

  const brandRef = useRef<HTMLInputElement>(null);
  const colorRef = useRef<HTMLInputElement>(null);
  const placeRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const remarksRef = useRef<HTMLTextAreaElement>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  // 登録 API はセッション切れ（401）時にその場で再ログインできる fetch を使う
  const { authFetch } = useReauth();

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    if (isSubmitting) return;

    const category = categoryRef.current?.value;
    if (!category || category === "") {
      alert("カテゴリーを入力してください");
      return;
    }

    const payload = {
      name,
      // Manual entry has no AI reading — kana is left empty (kana search only).
      name_kana: "",
      brand: brandRef.current?.value,
      color: colorRef.current?.value,
      feature: isCurrency ? formatJpyFeature(coins) : feature,
      place: placeRef.current?.value,
      category: category,
      remarks: remarksRef.current?.value,
      rights_claim: rightsClaim,
    };

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await authFetch(`/api/register/sample_pic`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        alert("登録しました");
        // 入力値初期化
        setName("");
        setFeature("");
        setRightsClaim(false);
        setCoins({});
        if (brandRef.current) brandRef.current.value = "";
        if (colorRef.current) colorRef.current.value = "";
        if (placeRef.current) placeRef.current.value = "";
        if (categoryRef.current) categoryRef.current.value = "";
        if (remarksRef.current) remarksRef.current.value = "";
        if (onSuccess) onSuccess();
      } else {
        alert("登録に失敗しました");
      }
    } catch (e) {
      // 再ログインを取りやめた場合は何も出さない（入力はそのまま残る）
      if (!isReauthCancelled(e)) alert("登録に失敗しました");
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <div className={styles.inputContainer}>
        <div className={styles.inputBox}>
          <label htmlFor="name">名称</label>
          <input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={styles.inputBox}>
          <label htmlFor="brand">ブランド名</label>
          <input id="brand" type="text" ref={brandRef} />
        </div>
        <div className={styles.inputBox}>
          <label htmlFor="color">色</label>
          <input id="color" type="text" ref={colorRef} />
        </div>

        {isCurrency ? (
          <div style={{ marginBottom: 10 }}>
            <div style={{ marginBottom: 6, fontWeight: 600, fontSize: 14 }}>
              金種・枚数（合計 {coinTotal.toLocaleString()}円）
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {JPY_DENOMINATIONS.map((d) => (
                <div key={d} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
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
            <input id="feature" type="text" value={feature} onChange={(e) => setFeature(e.target.value)} />
          </div>
        )}

        <div className={styles.inputBox}>
          <label htmlFor="place">場所</label>
          <input id="place" type="text" ref={placeRef} />
        </div>
        <div className={styles.inputBox}>
          <label htmlFor="category">カテゴリー</label>
          <select id="category" ref={categoryRef} className={styles.selectBox} defaultValue="">
            <option value="" disabled>カテゴリーを選択</option>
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

        {/* 権利: 棄権 / 有権 */}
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
            rows={3}
            style={{ width: "85%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }}
          />
        </div>
      </div>

      <div className={styles.actionsRow}>
        <button className={styles.button} type="submit" disabled={isSubmitting}>
          {isSubmitting ? "登録中..." : "登録"}
        </button>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => onBack()}
          disabled={isSubmitting}
        >
          戻る
        </button>
      </div>
    </form>
  );
}

function Page() {
  const searchParams = useSearchParams();
  const initialMode = (searchParams?.get("mode") as "choice" | "camera" | "manual") ?? "choice";
  const [mode, setMode] = useState<"choice" | "camera" | "manual">(initialMode);
  const router = useRouter();

  // タブがバックグラウンドから戻ったときにトークンを再検証する
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.hidden) return;
      
      // タブが表示されたら、トークンだけを素早く確認する
      try {
        const res = await fetch("/api/auth/session", {
          method: "GET",
          headers: { "Cache-Control": "no-cache" },
        })
        if (!res.ok) {
          console.log("[Register] Token expired, redirecting to login");
          router.push("/login")
        }
      } catch (err) {
        console.error("[Register] Token check error:", err)
        router.push("/login")
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (mode === "camera") {
    // 写真から登録: カメラ撮影（WebcamCapture）へ
    return (
      <div>
        <WebcamCapture onBack={() => setMode('choice')} />
      </div>
    )
  }

  if (mode === "manual") {
    // テキスト入力: 入力フォームを表示
    return (
      <ManualRegisterForm
        onBack={() => setMode("choice")}
        onSuccess={() => {
          // 登録後も続けて入力できるよう、mode は変えない
          setMode("manual");
        }}
      />
    );
  }

  // 最初の画面: 登録方法を選ぶ 2 つのボタン
  return (
    <div className={styles.choiceContainer}>
      <div className={styles.choiceCard}>
        <h2 className={styles.choiceTitle}>登録方法を選択してください</h2>
        <div className={styles.choiceButtons}>
          <button
            className={styles.button}
            onClick={() => setMode("camera")}
            type="button"
          >
            画像AIで登録
          </button>
          <button
            className={styles.secondaryButton}
            onClick={() => setMode("manual")}
            type="button"
          >
            手書きで登録
          </button>
        </div>
      </div>
    </div>
  );
}

export default Page;
