// Client-only helper that carries the in-progress registration between the
// camera → analysis → form → done steps via sessionStorage. The captured photo
// is kept here as a data URL so the preview never has to be re-fetched from
// storage (the bucket is private and write-only for this app).

const KEY = "atta-staff:register-draft";

// Carries the in-progress registration across camera → analysis → form. Holds
// the captured photo plus the AI-filled fields (name / brand / color /
// feature). The form's manual fields (place / category / remarks / additional
// image) are entered on the form page itself.
export interface RegisterDraft {
  /** Resized JPEG data URL of the captured photo (preview + upload + analysis). */
  imageDataUrl?: string;
  name?: string;
  /** Hidden hiragana reading of name (search-only) → lost_items.name_kana.
   *  Empty for manual entry or when the user edited name. */
  name_kana?: string;
  brand?: string;
  color?: string;
  /** AI feature description → lost_items.feature */
  feature?: string;
  /** When AI analysis first started (ms epoch). Used to measure lead time to
   *  registration → /api/evaluation-factor. Only set on the camera/AI path. */
  analysisStartedAt?: number;
  /** True once Gemini analysis has populated the fields. */
  analyzed?: boolean;
}

export function getDraft(): RegisterDraft {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as RegisterDraft) : {};
  } catch {
    return {};
  }
}

export function setDraft(patch: Partial<RegisterDraft>): RegisterDraft {
  const next = { ...getDraft(), ...patch };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Quota exceeded (very large image) — surfaced by the caller's try/catch.
  }
  return next;
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
