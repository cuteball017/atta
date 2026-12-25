"use client"

import { useState, useEffect, useLayoutEffect, useRef } from "react"
import Image from "next/image"
import useSWR from "swr"
import { useRouter, useSearchParams } from "next/navigation"
import styles from "./index.module.css"
import s from "./home.module.css"
import ProductModals, { type Product } from "@/components/productModals/productModals"
import AiSearch from "@/components/aiSearch/AiSearch"
import { formatShortDateJst, todayJstIso } from "@/utils/formatDate"

const PAGE_SIZE = 50

const ITEM_CATEGORIES = [
  "モバイル機器",
  "周辺機器",
  "時計",
  "文具",
  "書籍・書類",
  "衣類・靴下",
  "イヤホン",
  "日用品・雑貨",
  "飲食物",
  "貴重品",
] as const

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"]

// AI hero date label ("2026年7月25日(土)") — formatter built once at module
// scope; format(new Date()) still runs per render so the label stays current.
const HERO_DATE_FMT = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
})

type PanelKind = "date" | "place" | "category"
const PANEL_ORDER: PanelKind[] = ["date", "place", "category"]

function pad2(n: number) {
  return String(n).padStart(2, "0")
}

// m is 0-based month.
function isoOf(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`
}

function displayDate(iso: string) {
  return iso ? iso.replace(/-/g, "/") : ""
}

export default function SearchHome() {
  const router = useRouter()
  const searchParams = useSearchParams()

  // URL is the source of truth once a search has run — back/forward and
  // reloads restore both the criteria and the results.
  const searched = searchParams.get("searched") === "1"
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"))
  const urlStart = searchParams.get("start_date") ?? ""
  const urlEnd = searchParams.get("end_date") ?? ""
  const urlCategory = searchParams.get("category") ?? ""
  const urlScope = searchParams.get("place_scope") ?? ""
  const urlRoom = searchParams.get("place_room") ?? ""

  // Draft criteria edited in the bar before pressing 検索.
  const [draftStart, setDraftStart] = useState(urlStart)
  const [draftEnd, setDraftEnd] = useState(urlEnd)
  // カテゴリーは複数選択（OR 結合）。URL とは「,」区切りで往復する。
  // 空配列 = すべて（フィルターなし）。
  const [categories, setCategories] = useState<string[]>(
    urlCategory ? urlCategory.split(",").filter(Boolean) : []
  )
  const [roomChecked, setRoomChecked] = useState(urlScope !== "other")
  const [otherChecked, setOtherChecked] = useState(urlScope !== "room")
  const [roomText, setRoomText] = useState(urlRoom)

  const [activePanel, setActivePanel] = useState<PanelKind | null>(null)

  // Year/month direct picker inside the calendar. `panel` = which of the two
  // months was clicked; `mode` = whether the year or the month label was tapped;
  // y/m = that panel's currently shown year/month (so the un-tapped part is kept).
  const [picker, setPicker] = useState<
    { panel: "first" | "second"; mode: "year" | "month"; y: number; m: number } | null
  >(null)

  // Before the user touches a section (or runs a search) the bar shows a
  // neutral placeholder — nothing looks pre-selected. The actual defaults
  // (both place boxes checked, カテゴリー=すべて) still apply when searching.
  const [placeTouched, setPlaceTouched] = useState(searched)
  // カテゴリーは 適用 を押す（か検索を実行する）までバーに反映しない。
  // それまでバーはプレースホルダー色の「すべて」（既定値の案内）を表示する。
  const [categoryTouched, setCategoryTouched] = useState(searched)

  // Selected product → opens the shared detail/return/edit modal in place.
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)

  // AI search mode. Toggling remounts the search area so the flip animation
  // replays and (when leaving AI) the chat session is fully cleared.
  // `modeFlipped` stays false on first paint so the bar doesn't flip on load.
  const [aiMode, setAiMode] = useState(false)
  const [modeFlipped, setModeFlipped] = useState(false)
  // Whether the AI conversation has started. false = initial hero layout,
  // true = full-screen LLM-style chat. Reported by <AiSearch onActiveChange>.
  const [aiChatActive, setAiChatActive] = useState(false)
  const enterAi = () => {
    setModeFlipped(true)
    setAiMode(true)
    setAiChatActive(false)
    window.scrollTo(0, 0)
  }
  const exitAi = () => {
    setModeFlipped(true)
    setAiMode(false)
    setAiChatActive(false)
    window.scrollTo(0, 0)
  }

  // Today's date in Japan time, shown on the AI hero (the search itself is also
  // JST-anchored server-side).
  const todayJstLabel = (() => {
    try {
      return HERO_DATE_FMT.format(new Date())
    } catch {
      return ""
    }
  })()

  // AI mode fills the viewport below the header (no body scroll → header stays
  // put). We measure the header's height (the AI wrapper's distance from the top
  // at scroll 0) and subtract any bottom nav allowance (body padding-bottom).
  const aiWrapRef = useRef<HTMLDivElement>(null)
  const [aiAreaHeight, setAiAreaHeight] = useState("100dvh")
  useEffect(() => {
    if (!aiMode) return
    const measure = () => {
      const el = aiWrapRef.current
      if (!el) return
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top))
      const padB = Math.round(parseFloat(getComputedStyle(document.body).paddingBottom) || 0)
      setAiAreaHeight(`calc(100dvh - ${top + padB}px)`)
    }
    const raf = requestAnimationFrame(measure)
    window.addEventListener("resize", measure)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", measure)
    }
  }, [aiMode])

  // Home should always open fully reset: land at the very top, not a remembered
  // scroll position. (The header logo does a full reload, so a fresh mount here
  // means "returned home" — disable scroll restoration and jump to the top.)
  useEffect(() => {
    if (typeof window === "undefined") return
    const prev = history.scrollRestoration
    try {
      history.scrollRestoration = "manual"
    } catch {
      /* not supported — ignore */
    }
    window.scrollTo(0, 0)
    return () => {
      try {
        history.scrollRestoration = prev
      } catch {
        /* ignore */
      }
    }
  }, [])

  const searchAreaRef = useRef<HTMLDivElement>(null)
  const placeSegRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const navigatingRef = useRef(false)
  // Live ref to the latest executeSearch so the global Enter handler (below)
  // always sees the current criteria without re-binding on every keystroke.
  const executeSearchRef = useRef<() => void>(() => {})

  // The 場所 panel is narrow — sized/aligned to match exactly the 場所 segment
  // in the bar (the calendar & category panels stay wider). Measured against
  // the search area, which is the panels' positioning context.
  const [placeStyle, setPlaceStyle] = useState<React.CSSProperties | undefined>(undefined)

  // Calendar viewport (first visible month).
  const [viewYM, setViewYM] = useState<{ y: number; m: number }>(() => {
    const m = /^(\d{4})-(\d{2})/.exec(urlStart)
    if (m) return { y: Number(m[1]), m: Number(m[2]) - 1 }
    const t = new Date()
    return { y: t.getFullYear(), m: t.getMonth() }
  })

  // Re-sync drafts whenever the URL-synced criteria change (search run,
  // pagination, browser back/forward).
  useEffect(() => {
    setDraftStart(urlStart)
    setDraftEnd(urlEnd)
    setCategories(urlCategory ? urlCategory.split(",").filter(Boolean) : [])
    setRoomChecked(urlScope !== "other")
    setOtherChecked(urlScope !== "room")
    setRoomText(urlRoom)
  }, [urlStart, urlEnd, urlCategory, urlScope, urlRoom])

  // Once a search has run, its criteria are active — show them in the bar.
  useEffect(() => {
    if (searched) {
      setPlaceTouched(true)
      setCategoryTouched(true)
    }
  }, [searched])

  // Size the 場所 panel to the 場所 segment whenever it opens (and on resize).
  useLayoutEffect(() => {
    if (activePanel !== "place") return
    const measure = () => {
      const el = placeSegRef.current
      if (!el) return
      setPlaceStyle({ left: el.offsetLeft, width: el.offsetWidth, right: "auto" })
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [activePanel])

  // Close the open panel on outside click / Escape.
  useEffect(() => {
    if (!activePanel) return
    const onDown = (e: MouseEvent) => {
      if (searchAreaRef.current?.contains(e.target as Node)) return
      setActivePanel(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActivePanel(null)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [activePanel])

  // Data fetching via SWR — the query string is the cache key, shared globally
  // with /list. Revisiting the same filter combo is served from cache (no
  // request). Only fetches once a search has been run (key = null otherwise).
  const swrKey = (() => {
    if (!searched) return null
    const params = new URLSearchParams()
    params.set("offset", String((page - 1) * PAGE_SIZE))
    params.set("limit", String(PAGE_SIZE))
    if (urlStart) params.set("start_date", urlStart)
    if (urlEnd) params.set("end_date", urlEnd)
    if (urlCategory) params.set("category", urlCategory)
    if (urlScope) params.set("place_scope", urlScope)
    if (urlRoom) params.set("place_room", urlRoom)
    return `/api/productList?${params.toString()}`
  })()

  const { data, error: swrError, isLoading, mutate } = useSWR(
    swrKey,
    async (url: string) => {
      const res = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" },
      })
      if (res.status === 401) {
        router.push("/login")
        throw new Error("Unauthorized")
      }
      if (!res.ok) throw new Error("データの取得に失敗しました")
      return res.json()
    },
    {
      keepPreviousData: true,
      revalidateOnFocus: false,
      dedupingInterval: 180000,
    }
  )

  const products: Product[] = data?.data ?? []
  const hasMore = Boolean(data?.hasMore)
  const loading = isLoading
  const error = swrError ? (swrError instanceof Error ? swrError.message : "エラーが発生しました") : null

  // Release the pagination double-click lock once new data has arrived.
  useEffect(() => {
    navigatingRef.current = false
  }, [data])

  // When a panel opens, bring the whole card into view — including its bottom
  // padding (the gap below the クリア/適用 buttons). We anchor on the panel itself
  // (not the button row) so that padding stays on-screen, and lean on the
  // panel's `scroll-margin-bottom` (CSS) to clear the floating NavBar. A
  // ResizeObserver fires once when we start observing (covers the open) and
  // again on every height change (month 5↔6 weeks, year/month picker toggle),
  // so the bottom stays in view through resizes. `block: "nearest"` still
  // scrolls the minimum needed.
  useEffect(() => {
    if (!activePanel) return
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [activePanel])

  // ───────── Panel flow: 適用 opens the next input until everything is set ─────────
  const advanceFrom = (panel: PanelKind) => {
    const idx = PANEL_ORDER.indexOf(panel)
    setActivePanel(idx >= 0 && idx < PANEL_ORDER.length - 1 ? PANEL_ORDER[idx + 1] : null)
  }

  const applyDates = () => {
    if (draftStart && !draftEnd) setDraftEnd(draftStart)
    advanceFrom("date")
  }

  const applyPlace = () => {
    if (!roomChecked && !otherChecked) return
    setPlaceTouched(true)
    advanceFrom("place")
  }

  const applyCategory = () => {
    // 適用 で初めて選択内容（すべて含む）をバーに表示する
    setCategoryTouched(true)
    advanceFrom("category")
  }

  const executeSearch = () => {
    if (!roomChecked && !otherChecked) {
      setActivePanel("place")
      return
    }
    const params = new URLSearchParams()
    params.set("searched", "1")
    if (draftStart) {
      params.set("start_date", draftStart)
      params.set("end_date", draftEnd || draftStart)
    }
    if (categories.length > 0) params.set("category", categories.join(","))
    const scope = roomChecked && otherChecked ? "" : roomChecked ? "room" : "other"
    if (scope) params.set("place_scope", scope)
    if (roomChecked && roomText.trim()) params.set("place_room", roomText.trim())
    setActivePanel(null)
    router.push(`/?${params.toString()}`)
  }
  executeSearchRef.current = executeSearch

  // Main page: pressing Enter runs the search (like a form submit). We let
  // buttons/links handle their own Enter (avoid double-triggering), skip while
  // an IME conversion is in progress, and stay out of the way when the detail
  // modal is open. AI mode has its own input handling, so this is disabled there.
  useEffect(() => {
    if (aiMode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.isComposing) return
      if (selectedProduct) return
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === "BUTTON" || tag === "A" || tag === "TEXTAREA") return
      e.preventDefault()
      executeSearchRef.current()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [aiMode, selectedProduct])

  const updatePage = (next: number) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("page", String(next))
    router.push(`/?${params.toString()}`)
    window.scrollTo({ top: 0 })
  }

  // A clicked result opens the shared detail/return/edit modal in place — no
  // navigation to /list.
  const openDetail = (p: Product) => setSelectedProduct(p)

  const isReturned = (p: Product) =>
    Boolean((p.applicant ?? "").trim() && (p.return_at ?? "").trim())
  const isTrashed = (p: Product) => p.trash === true

  // ───────── Calendar ─────────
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

  // Set a panel to (y, m). The two months are always adjacent, so picking on the
  // FIRST panel sets it directly; picking on the SECOND sets the first to one
  // month earlier — keeping both sides consistent automatically.
  const applyPanel = (panel: "first" | "second", y: number, m: number) => {
    if (panel === "first") {
      setViewYM({ y, m })
    } else {
      const total = y * 12 + m - 1
      setViewYM({ y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 })
    }
    setPicker(null)
  }

  // Year choices for the picker: last 10 years through next year.
  const currentYear = new Date().getFullYear()
  const YEAR_OPTIONS = Array.from({ length: 12 }, (_, i) => currentYear - 10 + i)

  // Today (JST) as YYYY-MM-DD, to subtly mark it in the calendar.
  const todayIso = todayJstIso()

  // Reset the year/month picker whenever the date panel closes.
  useEffect(() => {
    if (activePanel !== "date") setPicker(null)
  }, [activePanel])

  const renderMonth = (y: number, m: number, second: boolean) => {
    const firstDow = new Date(y, m, 1).getDay()
    const days = new Date(y, m + 1, 0).getDate()
    const cells: (number | null)[] = [
      ...Array.from({ length: firstDow }, () => null as null),
      ...Array.from({ length: days }, (_, i) => i + 1),
    ]
    return (
      <div className={`${s.calMonth}${second ? ` ${s.calMonthSecond}` : ""}`}>
        <div className={s.calHeader}>
          <button
            type="button"
            className={s.calYmBtn}
            onClick={() => setPicker({ panel: second ? "second" : "first", mode: "year", y, m })}
          >
            {y}年
          </button>
          <button
            type="button"
            className={s.calYmBtn}
            onClick={() => setPicker({ panel: second ? "second" : "first", mode: "month", y, m })}
          >
            {m + 1}月
          </button>
        </div>
        <div className={s.calGrid}>
          {WEEKDAYS.map((w) => (
            <span key={w} className={s.calWeekday}>{w}</span>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <span key={`e${i}`} className={s.calDayEmpty} />
            const iso = isoOf(y, m, d)
            const selected = iso === draftStart || iso === draftEnd
            const inRange =
              Boolean(draftStart && draftEnd) && iso > draftStart && iso < draftEnd
            const isToday = iso === todayIso
            return (
              <button
                key={iso}
                type="button"
                className={`${s.calDay}${
                  selected ? ` ${s.calDaySelected}` : inRange ? ` ${s.calDayInRange}` : ""
                }${isToday ? ` ${s.calDayToday}` : ""}`}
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

  const secondYM =
    viewYM.m === 11 ? { y: viewYM.y + 1, m: 0 } : { y: viewYM.y, m: viewYM.m + 1 }

  // ───────── Segment display values ─────────
  // Untouched sections show a neutral placeholder so the bar starts "empty".
  const dateValue = draftStart
    ? `${displayDate(draftStart)} 〜 ${displayDate(draftEnd || draftStart)}`
    : ""
  const placeValue = !placeTouched
    ? ""
    : roomChecked && otherChecked
    ? roomText.trim()
      ? `客室 ${roomText.trim()} ＋その他`
      : "すべての場所"
    : roomChecked
    ? roomText.trim()
      ? `客室 ${roomText.trim()}`
      : "客室のみ"
    : otherChecked
    ? "客室以外"
    : ""
  // 複数選択の表示：適用（または検索実行）までは空 → バーにはプレース
  // ホルダー色の「すべて」が出る。適用後は 0件=すべて / 2件まで=名称を
  // 「・」区切り / 3件以上=件数表示。
  const categoryValue = !categoryTouched
    ? ""
    : categories.length === 0
    ? "すべて"
    : categories.length <= 2
    ? categories.join("・")
    : `${categories.length}件選択`

  const togglePanel = (panel: PanelKind) =>
    setActivePanel((prev) => (prev === panel ? null : panel))

  const renderSearchBar = () => (
    <>
      <div className={s.barRow}>
        <div className={s.searchBar}>
          <button
            type="button"
            className={`${s.segment}${activePanel === "date" ? ` ${s.segmentActive}` : ""}`}
            onClick={() => togglePanel("date")}
          >
            <span className={s.segmentLabel}>期間</span>
            <span className={`${s.segmentValue}${dateValue ? "" : ` ${s.segmentPlaceholder}`}`}>
              {dateValue || "日付を選択"}
            </span>
          </button>

          <button
            type="button"
            ref={placeSegRef}
            className={`${s.segment}${activePanel === "place" ? ` ${s.segmentActive}` : ""}`}
            onClick={() => togglePanel("place")}
          >
            <span className={s.segmentLabel}>場所</span>
            <span className={`${s.segmentValue}${placeValue ? "" : ` ${s.segmentPlaceholder}`}`}>
              {placeValue || "場所を選択"}
            </span>
          </button>

          <button
            type="button"
            className={`${s.segment}${activePanel === "category" ? ` ${s.segmentActive}` : ""}`}
            onClick={() => togglePanel("category")}
          >
            <span className={s.segmentLabel}>カテゴリー</span>
            {/* 未選択時はプレースホルダー色で「すべて」（既定値の案内であって
                選択済みの強調ではない） */}
            <span className={`${s.segmentValue}${categoryValue ? "" : ` ${s.segmentPlaceholder}`}`}>
              {categoryValue || "すべて"}
            </span>
          </button>
        </div>

        <button type="button" className={s.searchButton} onClick={executeSearch}>
          検索
        </button>
      </div>

      {activePanel === "date" && (
        <div className={s.panel} ref={panelRef} role="dialog" aria-label="期間を選択">
          {picker ? (
            <>
              <p className={s.panelTitle}>
                {picker.mode === "year" ? "年を選択" : "月を選択"}
              </p>
              <div className={s.ymGrid}>
                {picker.mode === "year"
                  ? YEAR_OPTIONS.map((yy) => (
                      <button
                        key={yy}
                        type="button"
                        className={`${s.ymItem}${yy === picker.y ? ` ${s.ymItemActive}` : ""}`}
                        onClick={() => applyPanel(picker.panel, yy, picker.m)}
                      >
                        {yy}年
                      </button>
                    ))
                  : Array.from({ length: 12 }, (_, i) => i).map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        className={`${s.ymItem}${mm === picker.m ? ` ${s.ymItemActive}` : ""}`}
                        onClick={() => applyPanel(picker.panel, picker.y, mm)}
                      >
                        {mm + 1}月
                      </button>
                    ))}
              </div>
              <div className={s.panelActions}>
                <button type="button" className={s.clearButton} onClick={() => setPicker(null)}>
                  戻る
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={s.calendarWrap}>
                <button
                  type="button"
                  className={`${s.calNav} ${s.calNavPrev}`}
                  onClick={() => shiftMonth(-1)}
                  aria-label="前の月"
                >
                  ‹
                </button>
                {renderMonth(viewYM.y, viewYM.m, false)}
                {renderMonth(secondYM.y, secondYM.m, true)}
                <button
                  type="button"
                  className={`${s.calNav} ${s.calNavNext}`}
                  onClick={() => shiftMonth(1)}
                  aria-label="次の月"
                >
                  ›
                </button>
              </div>
              <p className={s.calHint}>開始日 → 終了日の順に選択してください</p>
              <div className={s.panelActions}>
                <button
                  type="button"
                  className={s.clearButton}
                  onClick={() => {
                    setDraftStart("")
                    setDraftEnd("")
                  }}
                >
                  クリア
                </button>
                <button type="button" className={s.applyButton} onClick={applyDates}>
                  適用
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {activePanel === "place" && (
        <div
          className={`${s.panel} ${s.panelPlace}`}
          ref={panelRef}
          style={placeStyle}
          role="dialog"
          aria-label="場所を選択"
        >
          <p className={s.panelTitle}>場所で絞り込む</p>
          <div className={s.placeOption}>
            <input
              type="checkbox"
              id="placeRoom"
              className={s.placeCheckbox}
              checked={roomChecked}
              onChange={(e) => {
                setRoomChecked(e.target.checked)
                setPlaceTouched(true)
              }}
            />
            <label htmlFor="placeRoom" className={s.placeLabel}>客室</label>
            <input
              type="text"
              inputMode="numeric"
              className={s.roomInput}
              placeholder="部屋番号を入力（例: 1203）"
              value={roomText}
              onChange={(e) => {
                // 客室 is defined as a digits-only place, so the room number
                // input only accepts digits.
                setRoomText(e.target.value.replace(/[^0-9]/g, ""))
                setPlaceTouched(true)
              }}
              disabled={!roomChecked}
            />
          </div>
          <div className={s.placeOption}>
            <input
              type="checkbox"
              id="placeOther"
              className={s.placeCheckbox}
              checked={otherChecked}
              onChange={(e) => {
                setOtherChecked(e.target.checked)
                setPlaceTouched(true)
              }}
            />
            <label htmlFor="placeOther" className={s.placeLabel}>
              客室以外のすべての場所
            </label>
          </div>
          {!roomChecked && !otherChecked && (
            <p className={s.placeWarn}>少なくとも1つ選択してください</p>
          )}
          <div className={s.panelActions}>
            <button
              type="button"
              className={s.applyButton}
              onClick={applyPlace}
              disabled={!roomChecked && !otherChecked}
            >
              適用
            </button>
          </div>
        </div>
      )}

      {activePanel === "category" && (
        <div className={s.panel} ref={panelRef} role="dialog" aria-label="カテゴリーを選択">
          <p className={s.panelTitle}>カテゴリーで絞り込む</p>
          <div className={s.categoryGrid}>
            {/* すべて = 選択なし（フィルターなし）。デフォルトで押された表示になる */}
            <button
              type="button"
              className={`${s.categoryChipBtn}${
                categories.length === 0 ? ` ${s.categoryChipBtnActive}` : ""
              }`}
              onClick={() => setCategories([])}
            >
              すべて
            </button>
            {ITEM_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`${s.categoryChipBtn}${categories.includes(c) ? ` ${s.categoryChipBtnActive}` : ""}`}
                onClick={() => {
                  // 各チップは独立トグル（複数選択で OR 検索）
                  setCategories((prev) =>
                    prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
                  )
                }}
              >
                {c}
              </button>
            ))}
          </div>
          <div className={s.panelActions}>
            <button type="button" className={s.applyButton} onClick={applyCategory}>
              適用
            </button>
          </div>
        </div>
      )}
    </>
  )

  return (
    <div className={`${styles.pageWrapper} ${s.page}${aiMode && aiChatActive ? ` ${s.pageAi}` : ""}`}>
      {aiMode ? (
        <div
          ref={aiWrapRef}
          className={aiChatActive ? s.aiArea : s.hero}
          style={aiChatActive ? { height: aiAreaHeight } : undefined}
        >
          {!aiChatActive && (
            <div key="ai-greeting" className={s.aiGreeting}>
              <h1 className={s.heroTitle}>
                お忘れ物を、<span className={s.heroAccent}>AIで</span>見つける。
              </h1>
              <p className={s.heroSubtitle}>
                探している物の特徴を入力すると、登録済みの拾得物から候補をご案内します。
              </p>
              <p className={s.aiNote}>当日から45日以内に登録された拾得物のみ検索できます。</p>
              {todayJstLabel && (
                <p className={s.aiToday}>本日（日本時間）：{todayJstLabel}</p>
              )}
            </div>
          )}
          <div
            key="ai-wrap"
            className={
              aiChatActive
                ? s.aiStable
                : `${s.searchArea}${modeFlipped ? ` ${s.modeAnim}` : ""}`
            }
          >
            <AiSearch onExit={exitAi} onActiveChange={setAiChatActive} />
          </div>
        </div>
      ) : !searched ? (
        <section className={s.hero}>
          <h1 className={s.heroTitle}>
            お忘れ物を、<span className={s.heroAccent}>すぐに</span>見つける。
          </h1>
          <p className={s.heroSubtitle}>
            期間・場所・カテゴリーを選んで、登録済みの拾得物を検索できます。
          </p>
          <div className={s.searchArea} ref={searchAreaRef}>
            <div className={`${s.barWithToggle}${modeFlipped ? ` ${s.modeAnim}` : ""}`}>
              <button
                type="button"
                className={s.aiToggle}
                onClick={enterAi}
                aria-label="AI検索に切り替え"
                title="AI検索に切り替え"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 9a8 8 0 0 1 13.7-3.6L20 8" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 15a8 8 0 0 1-13.7 3.6L4 16" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 4v4h-4M4 20v-4h4" />
                </svg>
                <span className={s.aiToggleLabel}>AI検索</span>
              </button>
              <div className={s.barWrap}>{renderSearchBar()}</div>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className={s.stickyBar}>
            <div className={`${s.searchArea} ${s.stickyInner}`} ref={searchAreaRef}>
              {renderSearchBar()}
            </div>
          </div>

          <div className={`${styles.container} ${s.resultsArea}`}>
            {loading && <p className={styles.loading}>Loading...</p>}
            {error && <p className={styles.error}>⚠️ {error}</p>}

            {!loading && !error && (
              <div className={styles.resultsContainer}>
                <div className={styles.resultsHeader}>
                  <h2 className={styles.resultsTitle}>
                    検索結果 {products.length}件{hasMore ? "+" : ""}（{page}ページ）
                  </h2>
                </div>

                {products.length === 0 ? (
                  <p className={s.noResults}>条件に一致する拾得物は見つかりませんでした。</p>
                ) : (
                  <ul className={styles.productLists}>
                    {products.map((product, index) => {
                      const returned = isReturned(product)
                      const trashed = isTrashed(product)
                      const dateSource =
                        returned && product.return_at ? product.return_at : product.created_at
                      const shortDate = formatShortDateJst(dateSource)
                      return (
                        <li
                          key={product.id}
                          className={
                            trashed
                              ? `${styles.productItem} ${styles.trashedItem}`
                              : returned
                              ? `${styles.productItem} ${styles.returnedItem}`
                              : styles.productItem
                          }
                          onClick={() => openDetail(product)}
                          title="詳細を表示"
                        >
                          <div className={styles.productImageContainer}>
                            <Image
                              src={
                                product.img_url === "sample_pic"
                                  ? "/sample.png"
                                  : product.signed_img_url ?? "/sample.png"
                              }
                              alt="Product Image"
                              width={400}
                              height={400}
                              className={styles.productImage}
                              sizes="(max-width: 599px) 45vw, (max-width: 1023px) 45vw, (max-width: 1365px) 30vw, 22vw"
                              priority={index < 10}
                              unoptimized
                            />
                          </div>
                          <div className={styles.productDetails}>
                            {trashed ? (
                              <span className={`${styles.categoryChip} ${styles.trashedBadge}`}>
                                ゴミ箱
                              </span>
                            ) : returned ? (
                              <span className={`${styles.categoryChip} ${styles.returnedBadge}`}>
                                返却完了
                              </span>
                            ) : (
                              product.category && (
                                <span className={styles.categoryChip}>{product.category}</span>
                              )
                            )}
                            <div className={styles.productName}>{product.name}</div>
                            <div className={styles.productFooter}>
                              <span className={styles.productPlace}>{product.place}</span>
                              <span className={styles.productDate}>{shortDate}</span>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}

                {(page > 1 || hasMore) && (
                  <nav className={styles.paginationControls} aria-label="ページ送り">
                    <button
                      type="button"
                      className={styles.paginationButton}
                      onClick={() => {
                        if (navigatingRef.current || page === 1) return
                        navigatingRef.current = true
                        updatePage(page - 1)
                      }}
                      disabled={page === 1 || loading}
                      aria-label="前のページ"
                    >
                      <span aria-hidden="true">←</span>
                      <span className={styles.paginationButtonLabel}>前へ</span>
                    </button>

                    <span className={styles.paginationCurrent} aria-current="page">
                      {page} ページ
                    </span>

                    <button
                      type="button"
                      className={styles.paginationButton}
                      onClick={() => {
                        if (navigatingRef.current || !hasMore) return
                        navigatingRef.current = true
                        updatePage(page + 1)
                      }}
                      disabled={!hasMore || loading}
                      aria-label="次のページ"
                    >
                      <span className={styles.paginationButtonLabel}>次へ</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </nav>
                )}
              </div>
            )}
          </div>
        </>
      )}

      <ProductModals
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onMutated={() => mutate()}
      />
    </div>
  )
}
