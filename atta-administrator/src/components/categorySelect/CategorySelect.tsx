"use client"

import { useEffect, useRef, useState } from "react"
import styles from "./categorySelect.module.css"

// A custom (non-native) category dropdown so its option "chips" can be fully
// styled — native <select> options can't be. Sits inside the list filter pill
// like a select, opens a panel of chip buttons matching the home search bar.
//
// すべてのオプションが独立トグルで複数選択できる。
// 実物カテゴリー同士は OR、tone 付きの 返却完了 / ゴミ箱 は他の選択と AND で
// 組み合わさる（例: ゴミ箱＋時計 = ゴミ箱の中の時計）。条件の解釈は
// API / SQL 側（p_categories / p_trash / p_returned）が行う。

export type CategoryOption = {
  value: string
  label: string
  tone?: "returned" | "trash" // special colour, matching 返却完了 / ゴミ箱
}

export default function CategorySelect({
  values,
  options,
  onChange,
}: {
  values: string[]
  options: CategoryOption[]
  onChange: (values: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // 選択中のオプションを options の並び順で（返却完了・ゴミ箱が先頭に来る）。
  const selectedOptions = options.filter(
    (o) => o.value && values.includes(o.value)
  )

  // トリガー表示：0件=すべて / 2件まで=名称を「・」区切り / 3件以上=件数。
  // tone（返却完了・ゴミ箱）の色はそのラベルにだけ付け、他のカテゴリー名や
  // 区切り文字は通常色のまま（色の混在を避けるため要素ごとに分けて描画）。
  const valueTone = (tone?: "returned" | "trash") =>
    tone === "returned"
      ? styles.valueReturned
      : tone === "trash"
      ? styles.valueTrash
      : ""
  const shownLabel =
    selectedOptions.length === 0 ? (
      "すべて"
    ) : selectedOptions.length <= 2 ? (
      <>
        {selectedOptions.map((o, i) => (
          <span key={o.value}>
            {i > 0 && "・"}
            <span className={valueTone(o.tone)}>{o.label}</span>
          </span>
        ))}
      </>
    ) : (
      `${selectedOptions.length}件選択`
    )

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

  // Keep the panel in view as it opens (mobile centers it via CSS instead).
  useEffect(() => {
    if (!open) return
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [open])

  const pick = (o: CategoryOption) => {
    if (o.value === "") {
      // すべて = 選択クリア
      onChange([])
      setOpen(false)
      return
    }
    // 独立トグル。組み合わせて選べるようパネルは開いたままにする。
    onChange(
      values.includes(o.value)
        ? values.filter((v) => v !== o.value)
        : [...values, o.value]
    )
  }

  const toneClass = (tone?: "returned" | "trash") =>
    tone === "returned"
      ? styles.optionReturned
      : tone === "trash"
      ? styles.optionTrash
      : ""

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.triggerLabel}>カテゴリー</span>
        <span className={styles.triggerValue}>{shownLabel}</span>
      </button>

      {open && (
        <div className={styles.panel} ref={panelRef}>
          {options.map((o) => {
            const active =
              o.value === "" ? values.length === 0 : values.includes(o.value)
            return (
              <button
                key={o.value || "all"}
                type="button"
                className={`${styles.option}${active ? ` ${styles.optionActive}` : ""} ${toneClass(o.tone)}`}
                onClick={() => pick(o)}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
