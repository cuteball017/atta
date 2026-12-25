"use client"

import { useEffect, useRef, useState } from "react"
import styles from "./dateRangePicker.module.css"
import { todayJstIso } from "@/utils/formatDate"

// Date-range calendar (期間) for the list filter. Looks and behaves like the one
// on the home page: a segment trigger + a dual-month calendar panel with a
// year/month quick-picker. The root uses display:contents so the trigger sits
// inside the parent pill segment and the panel anchors to that segment (which
// is position:relative).

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]

function pad2(n: number) {
  return String(n).padStart(2, "0")
}
function isoOf(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`
}
function displayDate(iso: string) {
  return iso ? iso.replace(/-/g, "/") : ""
}

type Picker =
  | { panel: "first" | "second"; mode: "year" | "month"; y: number; m: number }
  | null

export default function DateRangePicker({
  startDate,
  endDate,
  onApply,
}: {
  startDate: string
  endDate: string
  onApply: (start: string, end: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [draftStart, setDraftStart] = useState(startDate)
  const [draftEnd, setDraftEnd] = useState(endDate)
  const [picker, setPicker] = useState<Picker>(null)
  const [viewYM, setViewYM] = useState<{ y: number; m: number }>(() => {
    const m = /^(\d{4})-(\d{2})/.exec(startDate)
    if (m) return { y: Number(m[1]), m: Number(m[2]) - 1 }
    const t = new Date()
    return { y: t.getFullYear(), m: t.getMonth() }
  })

  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const openPanel = () => {
    setDraftStart(startDate)
    setDraftEnd(endDate)
    const m = /^(\d{4})-(\d{2})/.exec(startDate)
    if (m) setViewYM({ y: Number(m[1]), m: Number(m[2]) - 1 })
    setPicker(null)
    setOpen(true)
  }

  // Outside click / Escape closes without applying.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  // Keep the panel in view as its height changes (month 5↔6 weeks, picker toggle).
  useEffect(() => {
    if (!open) {
      setPicker(null)
      return
    }
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [open])

  const onDayClick = (iso: string) => {
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(iso)
      setDraftEnd("")
    } else if (iso < draftStart) {
      setDraftStart(iso)
    } else {
      setDraftEnd(iso)
    }
  }

  const shiftMonth = (delta: number) => {
    setViewYM((prev) => {
      const total = prev.y * 12 + prev.m + delta
      return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 }
    })
  }

  const applyPanel = (panel: "first" | "second", y: number, m: number) => {
    if (panel === "first") {
      setViewYM({ y, m })
    } else {
      const total = y * 12 + m - 1
      setViewYM({ y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 })
    }
    setPicker(null)
  }

  const apply = () => {
    onApply(draftStart, draftEnd || draftStart)
    setOpen(false)
  }

  const currentYear = new Date().getFullYear()
  const YEAR_OPTIONS = Array.from({ length: 12 }, (_, i) => currentYear - 10 + i)
  const todayIso = todayJstIso()

  const secondYM =
    viewYM.m === 11 ? { y: viewYM.y + 1, m: 0 } : { y: viewYM.y, m: viewYM.m + 1 }

  // Show the draft while open (live), otherwise the committed value from props.
  const shownStart = open ? draftStart : startDate
  const shownEnd = open ? draftEnd : endDate
  const shown = shownStart
    ? `${displayDate(shownStart)} 〜 ${displayDate(shownEnd || shownStart)}`
    : ""

  const renderMonth = (y: number, m: number, second: boolean) => {
    const firstDow = new Date(y, m, 1).getDay()
    const days = new Date(y, m + 1, 0).getDate()
    const cells: (number | null)[] = [
      ...Array.from({ length: firstDow }, () => null as null),
      ...Array.from({ length: days }, (_, i) => i + 1),
    ]
    return (
      <div className={`${styles.calMonth}${second ? ` ${styles.calMonthSecond}` : ""}`}>
        <div className={styles.calHeader}>
          <button
            type="button"
            className={styles.calYmBtn}
            onClick={() => setPicker({ panel: second ? "second" : "first", mode: "year", y, m })}
          >
            {y}年
          </button>
          <button
            type="button"
            className={styles.calYmBtn}
            onClick={() => setPicker({ panel: second ? "second" : "first", mode: "month", y, m })}
          >
            {m + 1}月
          </button>
        </div>
        <div className={styles.calGrid}>
          {WEEKDAYS.map((w) => (
            <span key={w} className={styles.calWeekday}>
              {w}
            </span>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <span key={`e${i}`} className={styles.calDayEmpty} />
            const iso = isoOf(y, m, d)
            const selected = iso === draftStart || iso === draftEnd
            const inRange =
              Boolean(draftStart && draftEnd) && iso > draftStart && iso < draftEnd
            const isToday = iso === todayIso
            return (
              <button
                key={iso}
                type="button"
                className={`${styles.calDay}${
                  selected ? ` ${styles.calDaySelected}` : inRange ? ` ${styles.calDayInRange}` : ""
                }${isToday ? ` ${styles.calDayToday}` : ""}`}
                onClick={() => onDayClick(iso)}
              >
                {d}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={`${styles.trigger}${open ? ` ${styles.triggerActive}` : ""}`}
        onClick={() => (open ? setOpen(false) : openPanel())}
      >
        <span className={styles.triggerLabel}>期間</span>
        <span className={`${styles.triggerValue}${shown ? "" : ` ${styles.triggerPlaceholder}`}`}>
          {shown || "日付を選択"}
        </span>
      </button>

      {open && (
        <div className={styles.panel} ref={panelRef} role="dialog" aria-label="期間を選択">
          {picker ? (
            <>
              <p className={styles.panelTitle}>
                {picker.mode === "year" ? "年を選択" : "月を選択"}
              </p>
              <div className={styles.ymGrid}>
                {picker.mode === "year"
                  ? YEAR_OPTIONS.map((yy) => (
                      <button
                        key={yy}
                        type="button"
                        className={`${styles.ymItem}${yy === picker.y ? ` ${styles.ymItemActive}` : ""}`}
                        onClick={() => applyPanel(picker.panel, yy, picker.m)}
                      >
                        {yy}年
                      </button>
                    ))
                  : Array.from({ length: 12 }, (_, i) => i).map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        className={`${styles.ymItem}${mm === picker.m ? ` ${styles.ymItemActive}` : ""}`}
                        onClick={() => applyPanel(picker.panel, picker.y, mm)}
                      >
                        {mm + 1}月
                      </button>
                    ))}
              </div>
              <div className={styles.panelActions}>
                <button type="button" className={styles.clearButton} onClick={() => setPicker(null)}>
                  戻る
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={styles.calendarWrap}>
                <button
                  type="button"
                  className={`${styles.calNav} ${styles.calNavPrev}`}
                  onClick={() => shiftMonth(-1)}
                  aria-label="前の月"
                >
                  ‹
                </button>
                {renderMonth(viewYM.y, viewYM.m, false)}
                {renderMonth(secondYM.y, secondYM.m, true)}
                <button
                  type="button"
                  className={`${styles.calNav} ${styles.calNavNext}`}
                  onClick={() => shiftMonth(1)}
                  aria-label="次の月"
                >
                  ›
                </button>
              </div>
              <p className={styles.calHint}>開始日 → 終了日の順に選択してください</p>
              <div className={styles.panelActions}>
                <button
                  type="button"
                  className={styles.clearButton}
                  onClick={() => {
                    setDraftStart("")
                    setDraftEnd("")
                  }}
                >
                  クリア
                </button>
                <button type="button" className={styles.applyButton} onClick={apply}>
                  適用
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
