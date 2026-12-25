"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./new.module.css";
import { useT } from "@/components/i18n/langProvider";
import { CATEGORY_VALUES_JA } from "@/messages";
import WebCamCapture from "@/components/webCam/webCam";
import {
  clearDraft,
  getDraft,
  setDraft,
  type RegisterDraft,
} from "@/utils/registerDraft";

// Japanese yen denominations (largest first) for the cash counter, shown in
// place of 特徴 when the item is currency. The staff counts manually — the AI
// never fabricates coin counts — and the result is written into feature.
const JPY_DENOMINATIONS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];

// Fields that must be filled before a registration is accepted (form order).
type RequiredKey = "name" | "color" | "place" | "category";
const REQUIRED: RequiredKey[] = ["name", "color", "place", "category"];

function formatJpyFeature(coins: Record<number, number>): string {
  const used = JPY_DENOMINATIONS.filter((d) => (coins[d] ?? 0) > 0);
  if (used.length === 0) return "";
  const total = used.reduce((s, d) => s + d * coins[d], 0);
  const parts = used.map((d) => `${d}円×${coins[d]}`);
  return `合計${total}円（${parts.join("、")}）`;
}

// Single-screen registration. The AI analyses the photo in the BACKGROUND while
// the staff fills the manual fields (場所 / カテゴリー / 権利 / 備考), so no one
// waits on a spinner. The AI fields (名称/ブランド/色/特徴) auto-fill when ready
// and never overwrite a field the user already typed during the wait.
export default function RegisterFormPage() {
  const router = useRouter();
  const { t } = useT();
  const [draft, setDraftState] = useState<RegisterDraft>({});

  const [name, setName] = useState("");
  // Hidden hiragana reading of name (search-only); cleared if name is edited.
  const [nameKana, setNameKana] = useState("");
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [feature, setFeature] = useState("");
  const [place, setPlace] = useState("");
  const [category, setCategory] = useState("");
  const [remarks, setRemarks] = useState("");
  // Finder's rights: false = 棄権 (default), true = 有権. Sent to the DB as boolean.
  const [rightsClaim, setRightsClaim] = useState(false);
  // Cash counter (JP yen): { denomination: count }. Shown in place of 特徴 when
  // the AI classifies the item as currency, so staff enter exact counts.
  const [coins, setCoins] = useState<Record<number, number>>({});
  // Cash mode is EXPLICIT state, not a live check on the name text: the AI
  // result auto-enables it once, and staff can toggle it freely afterwards —
  // editing the name never flips the UI (and never silently drops input).
  const [cashMode, setCashMode] = useState(false);
  const coinTotal = JPY_DENOMINATIONS.reduce(
    (sum, d) => sum + d * (coins[d] ?? 0),
    0
  );
  const adjustCoin = (d: number, delta: number) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, (c[d] ?? 0) + delta) }));
  const setCoinCount = (d: number, v: string) =>
    setCoins((c) => ({ ...c, [d]: Math.max(0, Math.floor(Number(v) || 0)) }));

  // One optional extra photo → lost_items.add_img_url.
  const [additionalImage, setAdditionalImage] = useState<string | null>(null);
  const [showAddCamera, setShowAddCamera] = useState(false);

  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  // Background AI analysis state (camera path only).
  const [analysisStatus, setAnalysisStatus] = useState<
    "idle" | "loading" | "error"
  >("idle");
  // AI fields the user has edited — never overwritten by auto-fill.
  const touched = useRef<Set<string>>(new Set());
  const analysisRan = useRef(false);
  // Synchronous guard: a second click in the same tick can't pass the async
  // `status` check, so this ref blocks duplicate submits (= duplicate inserts).
  const submittingRef = useRef(false);
  // Set once registration succeeds. A late-arriving analysis result checks this
  // and drops itself — otherwise it would resurrect the cleared draft and leak
  // the previous item's fields into the next registration.
  const registeredRef = useRef(false);

  // Required-field guidance. `missing` drives the blocking modal on submit;
  // `hintEmpty` turns on the soft highlight of EMPTY required fields — armed
  // once the AI result lands (camera path) or a submit was blocked — and each
  // field's highlight clears itself the moment it gets a value.
  const [missing, setMissing] = useState<RequiredKey[]>([]);
  const [hintEmpty, setHintEmpty] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const colorRef = useRef<HTMLInputElement>(null);
  const placeRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const isEmpty = (k: RequiredKey) =>
    k === "name"
      ? name.trim() === ""
      : k === "color"
        ? color.trim() === ""
        : k === "place"
          ? place.trim() === ""
          : category === "";
  const needs = (k: RequiredKey) => hintEmpty && isEmpty(k);
  const requiredLabel: Record<RequiredKey, string> = {
    name: t.register.nameLabel,
    color: t.register.colorLabel,
    place: t.register.placeLabel,
    category: t.register.categoryLabel,
  };
  const requiredRef = {
    name: nameRef,
    color: colorRef,
    place: placeRef,
    category: categoryRef,
  };

  // Analyse the captured photo. `force` (re-analyse) refills AI fields even if
  // edited; the initial auto-fill leaves user-typed fields alone.
  async function analyze(imageDataUrl: string, force: boolean) {
    // Stamp when AI analysis first starts → lead time to registration
    // (evaluation_factor). Set once so re-analysis keeps the original start.
    if (!getDraft().analysisStartedAt) {
      setDraft({ analysisStartedAt: Date.now() });
    }
    setAnalysisStatus("loading");
    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ imageBase64: imageDataUrl }),
      });
      const data = await res.json();
      // Drop the result if registration already completed, or if the draft no
      // longer belongs to this photo (cleared or replaced while we were
      // waiting) — never write stale fields into someone else's draft.
      if (registeredRef.current || getDraft().imageDataUrl !== imageDataUrl) {
        return;
      }
      const fill = (key: string, apply: () => void) => {
        if (force || !touched.current.has(key)) apply();
      };
      fill("name", () => {
        setName(data.name ?? "");
        setNameKana(data.name_kana ?? ""); // kana pairs with the AI name
      });
      fill("brand", () => setBrand(data.brand ?? ""));
      fill("color", () => setColor(data.color ?? ""));
      fill("feature", () => setFeature(data.feature ?? ""));
      // Auto-enable cash mode when the AI classifies the item as currency;
      // re-analysis re-evaluates it. Staff keep full manual control after.
      const aiSaysCash = (data.name ?? "").includes("貨幣");
      if (force) setCashMode(aiSaysCash);
      else if (aiSaysCash && !touched.current.has("name")) setCashMode(true);
      if (force) touched.current.clear();
      // Persist AI fields so returning to the page doesn't re-charge the API.
      setDraft({
        name: data.name ?? "",
        name_kana: data.name_kana ?? "",
        brand: data.brand ?? "",
        color: data.color ?? "",
        feature: data.feature ?? "",
        analyzed: true,
      });
      setDraftState((p) => ({ ...p, analyzed: true }));
      setAnalysisStatus(res.ok ? "idle" : "error");
      // AI result is in — nudge the staff toward whatever is still empty.
      setHintEmpty(true);
    } catch {
      setAnalysisStatus("error");
      setHintEmpty(true);
    }
  }

  useEffect(() => {
    if (analysisRan.current) return;
    analysisRan.current = true;

    const d = getDraft();
    setDraftState(d);
    setName(d.name ?? "");
    setNameKana(d.name_kana ?? "");
    setBrand(d.brand ?? "");
    setColor(d.color ?? "");
    setFeature(d.feature ?? "");
    // Returning to the form with an already-analysed currency draft → restore
    // cash mode (the auto-enable in analyze() only runs on fresh analyses).
    if ((d.name ?? "").includes("貨幣")) setCashMode(true);
    // Camera path not yet analysed → run AI in the background while the staff
    // fills the manual fields below.
    if (d.imageDataUrl && !d.analyzed) {
      void analyze(d.imageDataUrl, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return; // already submitting → ignore extra clicks
    // Submitting is blocked while the AI analysis is in flight (button is
    // disabled too — this covers implicit form submission). Analysis errors do
    // NOT block: staff can always register manually.
    if (analysisStatus === "loading") return;
    // Required: 名称 / 色 / 場所 / カテゴリー. A blocked submit opens the modal
    // listing what's missing and highlights those fields. (Validation runs
    // before locking so the user can fix it and retry.)
    const miss = REQUIRED.filter(isEmpty);
    if (miss.length > 0) {
      setMissing(miss);
      setHintEmpty(true);
      return;
    }
    submittingRef.current = true;
    setStatus("loading");
    setMessage("");

    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name,
          name_kana: nameKana,
          brand,
          color,
          feature: cashMode ? formatJpyFeature(coins) : feature,
          place,
          category,
          remarks,
          rights_claim: rightsClaim,
          image: draft.imageDataUrl ?? "",
          additionalImage: additionalImage ?? "",
        }),
      });

      if (!res.ok) {
        // Save failed → re-enable so the user can retry.
        setStatus("error");
        setMessage(t.register.errorGeneric);
        submittingRef.current = false;
        return;
      }

      // lead_time (AI analysis → registration complete), best-effort — a failure
      // here must NOT undo the successful registration. Only the AI/camera path
      // has a start stamp; manual text entries skip this.
      // Read from sessionStorage, not the `draft` state: analyze() stamps this
      // AFTER mount, so the `draft` state snapshot taken on mount never has it.
      const startedAt = getDraft().analysisStartedAt;
      if (startedAt) {
        const leadTimeSeconds = parseFloat(
          ((Date.now() - startedAt) / 1000).toFixed(2)
        );
        // Fire-and-forget: don't delay the done screen for a metrics write.
        // The body is built here, so clearDraft() below can't affect it, and
        // keepalive lets the request finish even if the app closes right away.
        void fetch("/api/evaluation-factor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          keepalive: true,
          body: JSON.stringify({ leadTime: leadTimeSeconds }),
        }).catch(() => {
          /* non-fatal: registration already succeeded */
        });
      }

      // Success → keep disabled; we navigate away. Remember which path this was
      // so "続けて登録する" returns to the same mode (camera vs manual).
      const mode = draft.imageDataUrl ? "camera" : "text";
      registeredRef.current = true; // block any in-flight analysis writes
      clearDraft();
      // `replace`, not push: the form must not stay in history behind the done
      // screen (its back-trap + unwind exits depend on this stack shape).
      router.replace(`/register/done?mode=${mode}`);
    } catch {
      setStatus("error");
      setMessage(t.errors.network);
      submittingRef.current = false;
    }
  }

  // The add-photo camera is a full-screen overlay; render it above the form.
  if (showAddCamera) {
    return (
      <WebCamCapture
        confirmLabel={t.register.addImageConfirm}
        onBack={() => setShowAddCamera(false)}
        onConfirm={(img) => {
          setAdditionalImage(img);
          setShowAddCamera(false);
        }}
      />
    );
  }

  return (
    <form className={styles.page} onSubmit={handleSubmit}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => router.back()}
          aria-label={t.common.back}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className={styles.title}>{t.register.title}</h1>
        <span className={styles.spacer} />
      </header>

      {draft.imageDataUrl && (
        <>
          <div className={styles.photo}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={draft.imageDataUrl} alt="" className={styles.photoImg} />
            {analysisStatus === "loading" ? (
              <span className={`${styles.autoBadge} ${styles.analyzingBadge}`}>
                <span className={styles.spinner} aria-hidden="true" />
                {t.analysis.analyzing}
              </span>
            ) : draft.analyzed ? (
              <span className={styles.autoBadge}>
                ✦ {t.register.autoFilledBadge}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.reanalyzeBtn}
            onClick={() =>
              draft.imageDataUrl && analyze(draft.imageDataUrl, true)
            }
            disabled={analysisStatus === "loading"}
          >
            {t.analysis.reanalyze}
          </button>
        </>
      )}

      {analysisStatus === "error" && (
        <p className={styles.error}>{t.analysis.failed}</p>
      )}

      <label
        className={`${styles.field} ${needs("name") ? styles.fieldNeeded : ""}`}
      >
        <span className={styles.label}>
          {t.register.nameLabel}
          {needs("name") && (
            <span className={styles.requiredChip}>{t.common.required}</span>
          )}
        </span>
        <input
          ref={nameRef}
          className={styles.input}
          value={name}
          onChange={(e) => {
            touched.current.add("name");
            setName(e.target.value);
            setNameKana(""); // edited name → AI reading no longer valid
          }}
          placeholder={t.register.namePlaceholder}
        />
      </label>

      <label className={styles.field}>
        <span className={styles.label}>{t.register.brandLabel}</span>
        <input
          className={styles.input}
          value={brand}
          onChange={(e) => {
            touched.current.add("brand");
            setBrand(e.target.value);
          }}
          placeholder={t.register.brandPlaceholder}
        />
      </label>

      <label
        className={`${styles.field} ${needs("color") ? styles.fieldNeeded : ""}`}
      >
        <span className={styles.label}>
          {t.register.colorLabel}
          {needs("color") && (
            <span className={styles.requiredChip}>{t.common.required}</span>
          )}
        </span>
        <input
          ref={colorRef}
          className={styles.input}
          value={color}
          onChange={(e) => {
            touched.current.add("color");
            setColor(e.target.value);
          }}
          placeholder={t.register.colorPlaceholder}
        />
      </label>

      <button
        type="button"
        className={`${styles.cashToggle} ${cashMode ? styles.cashToggleOn : ""}`}
        onClick={() => {
          // Switching modes resets BOTH inputs so neither mode's entry can
          // leak into (or be accidentally submitted from) the other.
          setFeature("");
          setCoins({});
          setCashMode((v) => !v);
        }}
      >
        <span className={styles.cashToggleText}>
          <span className={styles.cashToggleTitle}>現金として登録</span>
          <span className={styles.cashToggleNote}>
            {cashMode ? "金種・枚数を入力します" : "貨幣の場合はオンにしてください"}
          </span>
        </span>
        <span className={styles.switch} aria-hidden="true">
          <span className={styles.knob} />
        </span>
      </button>

      {cashMode ? (
        <div className={styles.field}>
          <div className={styles.coinHead}>
            <span className={styles.label}>金種・枚数</span>
            <span className={styles.coinTotal}>
              合計 {coinTotal.toLocaleString()}円
            </span>
          </div>
          <div className={styles.coinList}>
            {JPY_DENOMINATIONS.map((d) => (
              <div className={styles.coinRow} key={d}>
                <span className={styles.coinDenom}>{d.toLocaleString()}円</span>
                <div className={styles.stepper}>
                  <button
                    type="button"
                    className={styles.stepBtn}
                    onClick={() => adjustCoin(d, -1)}
                    aria-label={`${d}円を1枚減らす`}
                  >
                    −
                  </button>
                  <input
                    className={styles.coinInput}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={coins[d] ?? 0}
                    onChange={(e) => setCoinCount(d, e.target.value)}
                    aria-label={`${d}円の枚数`}
                  />
                  <button
                    type="button"
                    className={styles.stepBtn}
                    onClick={() => adjustCoin(d, 1)}
                    aria-label={`${d}円を1枚増やす`}
                  >
                    ＋
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <label className={styles.field}>
          <span className={styles.label}>{t.register.featureLabel}</span>
          <textarea
            className={styles.textarea}
            value={feature}
            onChange={(e) => {
              touched.current.add("feature");
              setFeature(e.target.value);
            }}
            rows={2}
            placeholder={t.register.featurePlaceholder}
          />
        </label>
      )}

      <label
        className={`${styles.field} ${needs("place") ? styles.fieldNeeded : ""}`}
      >
        <span className={styles.label}>
          {t.register.placeLabel}
          {needs("place") && (
            <span className={styles.requiredChip}>{t.common.required}</span>
          )}
        </span>
        <input
          ref={placeRef}
          className={styles.input}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          placeholder={t.register.placePlaceholder}
        />
      </label>

      <label
        className={`${styles.field} ${needs("category") ? styles.fieldNeeded : ""}`}
      >
        <span className={styles.label}>
          {t.register.categoryLabel}
          {needs("category") && (
            <span className={styles.requiredChip}>{t.common.required}</span>
          )}
        </span>
        <div className={styles.selectWrap}>
          <select
            ref={categoryRef}
            className={styles.select}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="" disabled>
              {t.register.categoryPlaceholder}
            </option>
            {t.register.categoryOptions.map((label, i) => (
              // Label is translated, but the VALUE stored is always the
              // Japanese category (the admin app reads Japanese).
              <option key={CATEGORY_VALUES_JA[i]} value={CATEGORY_VALUES_JA[i]}>
                {label}
              </option>
            ))}
          </select>
          <svg
            className={styles.selectChevron}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </label>

      <div className={styles.field}>
        <span className={styles.label}>{t.register.rightsLabel}</span>
        <div className={styles.segment}>
          <button
            type="button"
            className={`${styles.segBtn} ${!rightsClaim ? styles.segActive : ""}`}
            onClick={() => setRightsClaim(false)}
          >
            棄権
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${rightsClaim ? styles.segActive : ""}`}
            onClick={() => setRightsClaim(true)}
          >
            有権
          </button>
        </div>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>{t.register.remarksLabel}</span>
        <textarea
          className={styles.textarea}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          rows={3}
          placeholder={t.register.remarksPlaceholder}
        />
      </label>

      {/* Additional photo only applies to the camera path — the manual
          (text-only) registration has no photo, so this section is hidden. */}
      {draft.imageDataUrl && (
        <div className={styles.field}>
          <div className={styles.addHeader}>
            <span className={styles.label}>{t.register.addImageLabel}</span>
            {!additionalImage && (
              <button
                type="button"
                className={styles.addBtn}
                onClick={() => setShowAddCamera(true)}
                aria-label={t.register.addImageAria}
              >
                ＋
              </button>
            )}
          </div>
          {additionalImage && (
            <div className={styles.addPreview}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={additionalImage} alt="" className={styles.addPreviewImg} />
              <button
                type="button"
                className={styles.delBtn}
                onClick={() => setAdditionalImage(null)}
                aria-label={t.register.removeImageAria}
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {message && <p className={styles.error}>{message}</p>}

      {/* Required-fields modal: blocks the submit, lists what's missing, and
          the single action drops focus into the first missing field. */}
      {missing.length > 0 && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="required-modal-title"
        >
          <div className={styles.modal}>
            <div className={styles.modalIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" d="M12 8v5M12 16.5h.01" />
              </svg>
            </div>
            <h2 id="required-modal-title" className={styles.modalTitle}>
              {t.register.requiredModalTitle}
            </h2>
            <p className={styles.modalBody}>{t.register.requiredModalBody}</p>
            <ul className={styles.modalList}>
              {missing.map((k) => (
                <li key={k} className={styles.modalItem}>
                  <span className={styles.modalDot} aria-hidden="true" />
                  {requiredLabel[k]}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={styles.modalBtn}
              onClick={() => {
                const first = missing[0];
                setMissing([]);
                requiredRef[first].current?.focus();
              }}
            >
              {t.register.requiredModalOk}
            </button>
          </div>
        </div>
      )}

      <button
        type="submit"
        className={styles.submit}
        disabled={status === "loading" || analysisStatus === "loading"}
      >
        {status === "loading" ? (
          t.register.submitting
        ) : analysisStatus === "loading" ? (
          t.analysis.analyzing
        ) : (
          <>✓ {t.register.submit}</>
        )}
      </button>
    </form>
  );
}
