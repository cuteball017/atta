"use client"

import { useEffect, useRef, useState } from "react"
import styles from "./productModals.module.css"
import { todayJstIso } from "@/utils/formatDate"

// 返却日の単一日付ピッカー（ネイティブ type=date の代わり）。
// 年・月・日は日本語表記（2026年7月13日 / カレンダーの見出しも「◯年 ◯月」）。
// 返却モーダルは overflow-y:auto でスクロールするため、ポップオーバーは切れないよう
// インライン展開（フィールドの下にカレンダーが開く）。

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]
const pad2 = (n: number) => String(n).padStart(2, "0")
const isoOf = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`

export default function ReturnDatePicker({
  value,
  onChange,
  label = "返却日",
  triggerClassName,
  showLabel = true,
}: {
  value: string
  onChange: (iso: string) => void
  // フィールドの表示ラベル。返却モーダル以外（内容編集の拾得日など）でも
  // 同じカレンダー UI を使い回せるように差し替え可能にしてある。
  label?: string
  // トリガーに追加するクラス（設置先のフォームに背景色などを合わせる用）。
  triggerClassName?: string
  // false でフィールド内のラベル表示を消す（設置先が外側にラベルを置く場合）。
  // label は aria 用の名称として引き続き使われる。
  showLabel?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [picker, setPicker] = useState<"year" | "month" | null>(null)
  const [viewYM, setViewYM] = useState<{ y: number; m: number }>(() => {
    const m = /^(\d{4})-(\d{2})/.exec(value)
    if (m) return { y: Number(m[1]), m: Number(m[2]) - 1 }
    const t = new Date()
    return { y: t.getFullYear(), m: t.getMonth() }
  })
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
        setPicker(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false)
        setPicker(null)
      }
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const todayIso = todayJstIso()

  const shownJp = value
    ? `${value.slice(0, 4)}年${Number(value.slice(5, 7))}月${Number(value.slice(8, 10))}日`
    : ""

  const openPanel = () => {
    const m = /^(\d{4})-(\d{2})/.exec(value)
    if (m) setViewYM({ y: Number(m[1]), m: Number(m[2]) - 1 })
    setPicker(null)
    setOpen(true)
  }

  const shiftMonth = (delta: number) =>
    setViewYM((prev) => {
      const total = prev.y * 12 + prev.m + delta
      return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 }
    })

  const selectDay = (iso: string) => {
    onChange(iso)
    setOpen(false)
    setPicker(null)
  }

  const currentYear = new Date().getFullYear()
  const YEAR_OPTIONS = Array.from({ length: 12 }, (_, i) => currentYear - 10 + i)

  const firstDow = new Date(viewYM.y, viewYM.m, 1).getDay()
  const days = new Date(viewYM.y, viewYM.m + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDow }, () => null as null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ]

  return (
    <div className={styles.returnDateRoot} ref={rootRef}>
      <button
        type="button"
        className={`${styles.returnField} ${styles.returnFieldButton}${triggerClassName ? ` ${triggerClassName}` : ""}`}
        onClick={() => (open ? setOpen(false) : openPanel())}
      >
        {showLabel && <span className={styles.returnFieldLabel}>{label}</span>}
        <span className={`${styles.returnInput}${shownJp ? "" : ` ${styles.returnDatePlaceholder}`}`}>
          {shownJp || "日付を選択"}
        </span>
      </button>

      {open && (
        <div
          className={styles.rdcOverlay}
          onClick={() => {
            setOpen(false)
            setPicker(null)
          }}
        />
      )}
      {open && (
        <div className={styles.rdcPanel} role="dialog" aria-label={`${label}を選択`}>
          {picker ? (
            <>
              <div className={styles.rdcYmGrid}>
                {picker === "year"
                  ? YEAR_OPTIONS.map((yy) => (
                      <button
                        key={yy}
                        type="button"
                        className={`${styles.rdcYmItem}${yy === viewYM.y ? ` ${styles.rdcYmItemActive}` : ""}`}
                        onClick={() => {
                          setViewYM((v) => ({ ...v, y: yy }))
                          setPicker(null)
                        }}
                      >
                        {yy}年
                      </button>
                    ))
                  : Array.from({ length: 12 }, (_, i) => i).map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        className={`${styles.rdcYmItem}${mm === viewYM.m ? ` ${styles.rdcYmItemActive}` : ""}`}
                        onClick={() => {
                          setViewYM((v) => ({ ...v, m: mm }))
                          setPicker(null)
                        }}
                      >
                        {mm + 1}月
                      </button>
                    ))}
              </div>
              <div className={styles.rdcActions}>
                <button type="button" className={styles.rdcBack} onClick={() => setPicker(null)}>
                  戻る
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={styles.rdcHead}>
                <button type="button" className={styles.rdcNav} onClick={() => shiftMonth(-1)} aria-label="前の月">
                  ‹
                </button>
                <div className={styles.rdcYm}>
                  <button type="button" className={styles.rdcYmBtn} onClick={() => setPicker("year")}>
                    {viewYM.y}年
                  </button>
                  <button type="button" className={styles.rdcYmBtn} onClick={() => setPicker("month")}>
                    {viewYM.m + 1}月
                  </button>
                </div>
                <button type="button" className={styles.rdcNav} onClick={() => shiftMonth(1)} aria-label="次の月">
                  ›
                </button>
              </div>
              <div className={styles.rdcGrid}>
                {WEEKDAYS.map((w) => (
                  <span key={w} className={styles.rdcWeekday}>
                    {w}
                  </span>
                ))}
                {cells.map((d, i) => {
                  if (d === null) return <span key={`e${i}`} className={styles.rdcDayEmpty} />
                  const iso = isoOf(viewYM.y, viewYM.m, d)
                  const selected = iso === value
                  const isToday = iso === todayIso
                  return (
                    <button
                      key={iso}
                      type="button"
                      className={`${styles.rdcDay}${selected ? ` ${styles.rdcDaySelected}` : ""}${
                        isToday ? ` ${styles.rdcDayToday}` : ""
                      }`}
                      onClick={() => selectDay(iso)}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
