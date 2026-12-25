"use client";

import { useEffect } from "react";
import { clearDraft } from "@/utils/registerDraft";

// Rendered on the home screen. Returning to home means abandoning any
// in-progress registration, so wipe the draft (captured photo + AI fields) for
// a clean start — otherwise the next "直接入力で登録" would show the leftover
// photo/analysis from a flow the user backed out of.
export default function ResetDraft() {
  useEffect(() => {
    clearDraft();
  }, []);
  return null;
}
