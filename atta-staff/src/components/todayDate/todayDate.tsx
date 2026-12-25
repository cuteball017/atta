"use client";

import { useEffect, useState } from "react";
import { formatDate, localeFor } from "@/utils/datetime";
import { useT } from "@/components/i18n/langProvider";

// Renders today's date in the browser's local timezone, formatted for the
// currently selected UI language. Done on the client so a UTC Worker clock
// doesn't show the wrong day.
export default function TodayDate({ className }: { className?: string }) {
  const { lang } = useT();
  const [label, setLabel] = useState("");
  useEffect(() => {
    setLabel(formatDate(new Date(), localeFor(lang)));
  }, [lang]);
  return <span className={className}>{label}</span>;
}
