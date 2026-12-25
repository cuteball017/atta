"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import styles from "./index.module.css"

interface FormData {
  name: string
  address: string
  phone: string
  policeStation: string
  date: string
  facilityType: "" | "general" | "special"
  startDate: string
  endDate: string
}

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

interface Item {
  id: number
  name: string
  brand: string
  color: string
  feature: string
  remarks?: string | null
  place: string
  category: string
  created_at: string
  management_no?: string | null
  rights_claim?: boolean | null
}

const ITEMS_FIRST_PAGE_SPECIAL = 8
const ITEMS_PER_PAGE_SPECIAL = 10
const ITEMS_FIRST_PAGE_GENERAL = 11
const ITEMS_PER_PAGE_GENERAL = 13

const getTodayString = (): string => {
  const formatter = new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tokyo'
  })
  const parts = formatter.formatToParts(new Date())
  const year = parts.find(p => p.type === 'year')?.value
  const month = parts.find(p => p.type === 'month')?.value
  const day = parts.find(p => p.type === 'day')?.value
  return `${year}-${month}-${day}`
}

const formatDateJP = (dateStr: string): string => {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return dateStr
  const formatter = new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Tokyo'
  })
  const parts = formatter.formatToParts(d)
  const year = parts.find(p => p.type === 'year')?.value
  const month = parts.find(p => p.type === 'month')?.value
  const day = parts.find(p => p.type === 'day')?.value
  return `${year}年${month}月${day}日`
}

const formatDateTimeJP = (dateStr: string): string => {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ""
  const formatter = new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tokyo'
  })
  const parts = formatter.formatToParts(d)
  const year = parts.find(p => p.type === 'year')?.value
  const month = parts.find(p => p.type === 'month')?.value
  const day = parts.find(p => p.type === 'day')?.value
  const hour = parts.find(p => p.type === 'hour')?.value
  const minute = parts.find(p => p.type === 'minute')?.value
  return `${year}年${month}月${day}日${hour}時${minute}分`
}

const PDF_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  .pdf-root {
    font-family: 'Noto Sans JP', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'YuGothic', 'Meiryo', sans-serif;
    font-size: 12px;
    color: #000;
    background: white;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
    font-weight: 500;
  }
  .pdf-root strong,
  .pdf-root b,
  .pdf-root th,
  .pdf-root [style*="font-weight: bold"],
  .pdf-root [style*="font-weight:bold"] {
    font-weight: 700;
  }
  .page {
    width: 794px;
    padding: 20px 30px;
    background: white;
    position: relative;
  }
  .page-break {
    page-break-after: always;
    break-after: page;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 30px;
    margin-bottom: 10px;
    border-bottom: 1px solid #ccc;
    padding-bottom: 8px;
  }
  .left-header { font-size: 10px; line-height: 1.5; }
  .left-header p { margin-bottom: 2px; }
  .right-header { text-align: right; flex-shrink: 0; }
  .doc-title {
    font-size: 18px;
    font-weight: bold;
    line-height: 1.7;
    letter-spacing: 2px;
  }
  .date {
    font-size: 11px;
    margin-bottom: 6px;
    text-align: right;
  }
  .officer-info {
    display: flex;
    gap: 12px;
    margin-bottom: 6px;
    font-size: 11px;
  }
  .officer-label {
    font-weight: bold;
    border-right: 1px solid #ccc;
    padding-right: 10px;
    min-width: 140px;
    white-space: nowrap;
  }
  .officer-content { flex: 1; }
  .officer-content div { margin-bottom: 1px; }
  .storage-section { margin-bottom: 15px; }
  .storage-row {
    display: flex;
    font-size: 11px;
  }
  .storage-label {
    border: 1px solid #ccc;
    padding: 4px 8px;
    font-weight: bold;
    text-align: center;
    min-width: 90px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .storage-value {
    border: 1px solid #ccc;
    padding: 4px 8px;
    flex: 1;
  }
  .page-label {
    font-size: 14px;
    font-weight: bold;
    text-align: center;
    margin-bottom: 10px;
    padding-bottom: 6px;
    border-bottom: 1px solid #ccc;
  }
  table {
    width: 100%;
    max-width: 100%;
    border-collapse: collapse;
    font-size: 11px;
    table-layout: fixed;
  }
  th, td {
    border: 1px solid #ccc;
    padding: 4px 6px;
    text-align: left;
    vertical-align: top;
    word-break: break-all;
  }
  th {
    background-color: #f0f0f0;
    font-weight: bold;
    text-align: center;
    padding: 6px 4px;
    vertical-align: middle;
  }
  /* Draw each grid line only once (cell right + bottom, table top + left) so
     html2canvas can't render internal collapsed borders doubled/thicker —
     every line becomes a uniform 1px. Overrides the per-cell border above and
     any inline cell border. */
  table { border-top: 1px solid #ccc; border-left: 1px solid #ccc; }
  th, td {
    border: 0 !important;
    border-right: 1px solid #ccc !important;
    border-bottom: 1px solid #ccc !important;
  }
  .col-num { width: 35px; text-align: center; font-weight: bold; vertical-align: middle; }
  .col-amount { width: 45px; text-align: center; vertical-align: middle; }
  .col-item { }
  .col-date { width: 140px; text-align: center; font-size: 10px; word-break: keep-all; }
  .col-number { width: 55px; text-align: center; font-size: 10px; vertical-align: middle; }
  .first-page .item-row td { height: 80px; }
  .subsequent-page .item-row td { height: 95px; }
  .item-detail { margin-bottom: 3px; font-size: 11px; line-height: 1.4; }
  .item-important { font-size: 9px; margin-top: 2px; color: #333; }
  .item-sub {
    border-top: 1px solid #ccc;
    padding-top: 2px;
    margin-top: 3px;
    font-size: 10px;
    font-weight: bold;
    width: 75%;
  }
  .general-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10px;
  }
  .general-table td {
    border: 1px solid #ccc;
    padding: 6px;
    vertical-align: top;
    text-align: center;
  }
  .general-table .product-cell {
    text-align: left;
    font-size: 9px;
  }
  .general-table .remarks-cell {
    text-align: left;
  }
  .facility-info {
    margin-bottom: 12px;
    border: 1px solid #ccc;
    padding: 8px;
    font-size: 10px;
  }
  .facility-info-row {
    display: flex;
    margin-bottom: 4px;
  }
  .facility-info-row:last-child {
    margin-bottom: 0;
  }
  .facility-info-label {
    font-weight: bold;
    min-width: 120px;
  }
`

// Escape HTML to prevent XSS when interpolating user-controlled strings into
// HTML templates that are later injected via dangerouslySetInnerHTML / innerHTML.
function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return ""
  const s = typeof value === "string" ? value : String(value)
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function generateSpecialItemRow(item: Item, index: number): string {
  const parts: string[] = []
  if (item.name) parts.push(item.name)
  if (item.brand) parts.push(item.brand)
  if (item.color) parts.push(item.color)
  const description = escapeHtml(parts.join("、"))

  const pickupDateTime = item.created_at
    ? `${escapeHtml(formatDateTimeJP(item.created_at))}／${escapeHtml(item.place || "")}`
    : escapeHtml(item.place || "")

  return `
    <tr class="item-row">
      <td class="col-num">${index + 1}</td>
      <td class="col-amount"></td>
      <td>
        <div class="item-detail">${description}</div>
        <div class="item-important">（重要な物件に該当　口　箱回）</div>
        <div class="item-sub">売却・処分理由：</div>
        <div class="item-sub">売却・処分方法：</div>
      </td>
      <td class="col-date">${pickupDateTime}</td>
      <td class="col-date"></td>
      <td class="col-number"></td>
    </tr>
  `
}

// Initial / "fit" zoom for the preview, chosen from viewport width so the A4
// page isn't wider than the screen on phones/tablets. The ＋/− buttons adjust
// from here. Only affects the on-screen preview, not the downloaded PDF.
const computeFitZoom = (): number => {
  if (typeof window === "undefined") return 1
  const w = window.innerWidth
  if (w <= 767) return 0.45
  if (w <= 1024) return 0.85
  return 1
}

// Real-size zoom for the editable PDF: multiply every px so the content is
// genuinely larger (NO CSS transform/zoom — those break the caret in
// contentEditable). On save the px are divided back to 1× so the downloaded
// PDF stays sharp and clean. The 1× template uses integer px, so unscale rounds
// to integers → round-trips are exact (no drift).
const scalePx = (html: string, k: number): string =>
  k === 1
    ? html
    : html.replace(/(\d*\.?\d+)px/g, (_m, n) => `${+(parseFloat(n) * k).toFixed(3)}px`)
const unscalePx = (html: string, k: number): string =>
  k === 1
    ? html
    : html.replace(/(\d*\.?\d+)px/g, (_m, n) => `${Math.round(parseFloat(n) / k)}px`)

// ヘッダーのアクションアイコン（絵文字の代わりのストロークSVG）。
// 線の太さ・角丸をボタン文字のウェイトに合わせ、色は currentColor で
// ボタンの文字色をそのまま継承する。
const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg
    width={17}
    height={17}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
)

const IconPencil = () => (
  <Icon>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
  </Icon>
)

const IconDownload = () => (
  <Icon>
    <path d="M12 4v11" />
    <path d="m8 11 4 4 4-4" />
    <path d="M5 20h14" />
  </Icon>
)

const IconArrowLeft = () => (
  <Icon>
    <path d="M19 12H5" />
    <path d="m11 18-6-6 6-6" />
  </Icon>
)

const IconHome = () => (
  <Icon>
    <path d="m3 11 9-8 9 8" />
    <path d="M5 10v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V10" />
  </Icon>
)

const IconCheck = () => (
  <Icon>
    <path d="M20 6 9 17l-5-5" />
  </Icon>
)

const IconDocument = () => (
  <Icon>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5" />
  </Icon>
)

export default function ProductReportPage() {
  const router = useRouter()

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
          console.log("[ProductReport] Token expired, redirecting to login");
          router.push("/login")
        }
      } catch (err) {
        console.error("[ProductReport] Token check error:", err)
        router.push("/login")
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [formData, setFormData] = useState<FormData>({
    name: "",
    address: "",
    phone: "",
    policeStation: "",
    date: getTodayString(),
    facilityType: "",
    startDate: "",
    endDate: "",
  })

  // Pull 氏名/住所/電話/提出先警察署 from the facility's "使用中" output profile
  // (managed via the gear menu → 出力情報の登録). These are NOT shown or entered
  // on this page — they're printed into the PDF from the registered profile at
  // generation time.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch("/api/reportProfiles", { credentials: "same-origin" })
        if (!res.ok) return
        const data = await res.json()
        const profiles: Array<{
          name: string
          address: string
          phone: string
          police_station: string
          is_default: boolean
        }> = data.profiles ?? []
        const active = profiles.find((p) => p.is_default) ?? profiles[0]
        if (active && !cancelled) {
          setFormData((prev) => ({
            ...prev,
            name: active.name,
            address: active.address,
            phone: active.phone,
            policeStation: active.police_station,
          }))
        }
      } catch {
        // ignore — generation will warn if nothing was loaded
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => new Set<string>(ITEM_CATEGORIES)
  )
  // 返却完了 is a status, not a real category — opt-in (default off).
  // When false, the API filters out items with return_at set.
  const [includeReturned, setIncludeReturned] = useState(false)
  const [loading, setLoading] = useState(false)
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  const [fetchedItems, setFetchedItems] = useState<Item[]>([])
  // PDF preview zoom — controlled by the ＋/− buttons on the right of the gray area.
  const [zoom, setZoom] = useState(1)
  // Inline edit mode for the generated PDF (text + row deletion, format kept).
  // Session-only: leaving the page / regenerating refetches fresh data.
  const [editing, setEditing] = useState(false)
  const pdfRootRef = useRef<HTMLDivElement>(null)
  const zoomWrapRef = useRef<HTMLDivElement>(null)
  // Inline-edit real-size zoom: editBaseRef = the 1× edited HTML (source of
  // truth); renderedZoomRef = the zoom the live DOM is currently rendered at.
  const editBaseRef = useRef<string>("")
  const renderedZoomRef = useRef<number | null>(null)

  // While the full-screen PDF preview is open, lock body scroll so only the
  // preview's inner area scrolls (the fixed preview box itself never moves).
  useEffect(() => {
    if (!previewHtml) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [previewHtml])

  // Reserve the scaled size for the zoom wrapper so the gray area scrolls
  // correctly. We scale the PDF with transform: scale (NOT CSS zoom — zoom
  // breaks the caret/click mapping in contentEditable while editing), and
  // transform doesn't change layout size, so set the wrapper to natural × zoom.
  useEffect(() => {
    const root = pdfRootRef.current
    const wrap = zoomWrapRef.current
    if (!root || !wrap) return
    // Preview: content is 1× + CSS transform, so reserve natural × zoom. (Edit
    // mode renders at real size and sizes the wrapper in the edit effect below.)
    if (editing) return
    wrap.style.width = `${root.offsetWidth * zoom}px`
    wrap.style.height = `${root.offsetHeight * zoom}px`
  }, [zoom, previewHtml, editing])

  // On entering edit, the 1× source is the current preview HTML; reset the
  // render-zoom tracker so the edit effect renders it at the chosen size.
  useEffect(() => {
    if (editing) {
      editBaseRef.current = previewHtml ?? ""
      renderedZoomRef.current = null
    }
  }, [editing, previewHtml])

  // Inline-edit wiring: on entering edit mode, make each item row's cells
  // editable (text only — delete/space/newline) and inject a − button into the
  // row's number cell. The − removes that row and renumbers the rest. We operate
  // directly on the rendered PDF DOM so the layout is preserved exactly; saving
  // serializes it back to previewHtml (see saveEditing).
  useEffect(() => {
    const root = pdfRootRef.current
    if (!editing || !root) return

    // Render the editable PDF at the chosen magnification using REAL px sizes
    // (no CSS transform → the caret works in contentEditable). editBaseRef holds
    // the 1× source; on zoom change we sync it back from the DOM (unscale) then
    // re-render at the new size, preserving the user's edits.
    const prevZ = renderedZoomRef.current
    if (prevZ === null) {
      root.innerHTML = scalePx(editBaseRef.current, zoom)
    } else if (prevZ !== zoom) {
      editBaseRef.current = unscalePx(root.innerHTML, prevZ)
      root.innerHTML = scalePx(editBaseRef.current, zoom)
    }
    renderedZoomRef.current = zoom

    // 特例施設は 番号 が連番なので削除後に振り直す。
    // 一般施設は 番号＝管理番号（行ごとに固定）なので振り直さない。
    const renumber = () => {
      if (formData.facilityType !== "special") return
      root.querySelectorAll(".item-row .row-num-text").forEach((el, i) => {
        el.textContent = String(i + 1)
      })
    }

    // Re-flow rows across pages after a deletion so there are no gaps: gather
    // all remaining rows, then rebuild the pages (first page = firstCap rows,
    // the rest = restCap) reusing the existing header / table templates. The
    // actual <tr> elements are MOVED (so edits are preserved), and every row
    // after a deleted one moves up one slot.
    const repaginate = () => {
      const rows = Array.from(root.querySelectorAll<HTMLElement>(".item-row"))
      const pages = Array.from(root.querySelectorAll<HTMLElement>(".page"))
      if (!pages.length) return
      const isSpecial = formData.facilityType === "special"
      const firstCap = isSpecial ? ITEMS_FIRST_PAGE_SPECIAL : ITEMS_FIRST_PAGE_GENERAL
      const restCap = isSpecial ? ITEMS_PER_PAGE_SPECIAL : ITEMS_PER_PAGE_GENERAL

      const firstHeader = pages[0].firstElementChild as HTMLElement | null
      const firstTable = pages[0].querySelector("table")
      if (!firstTable) return
      const contPage = pages[1] || null
      const contHeader = contPage ? (contPage.firstElementChild as HTMLElement | null) : null
      const contTable = contPage ? contPage.querySelector("table") : null

      const buildTable = (tpl: Element) => {
        const table = document.createElement("table")
        if (tpl.className) table.className = tpl.className
        const st = tpl.getAttribute("style")
        if (st) table.setAttribute("style", st)
        const cg = tpl.querySelector("colgroup")
        if (cg) table.appendChild(cg.cloneNode(true))
        const th = tpl.querySelector("thead")
        if (th) table.appendChild(th.cloneNode(true))
        const tbody = document.createElement("tbody")
        table.appendChild(tbody)
        return { table, tbody }
      }

      const sizes: number[] = []
      let rem = rows.length
      let isFirst = true
      while (rem > 0) {
        const cap = isFirst ? firstCap : restCap
        sizes.push(Math.min(cap, rem))
        rem -= cap
        isFirst = false
      }
      if (!sizes.length) sizes.push(0)

      const newPages: HTMLElement[] = []
      let idx = 0
      sizes.forEach((size, p) => {
        const page = document.createElement("div")
        page.className = "page" + (p < sizes.length - 1 ? " page-break" : "")
        if (p === 0) {
          if (firstHeader) page.appendChild(firstHeader)
        } else if (contHeader) {
          page.appendChild(contHeader.cloneNode(true))
        }
        const { table, tbody } = buildTable(p === 0 ? firstTable : contTable || firstTable)
        for (let i = 0; i < size && idx < rows.length; i++) tbody.appendChild(rows[idx++])
        page.appendChild(table)
        newPages.push(page)
      })

      root.innerHTML = ""
      newPages.forEach((pg) => root.appendChild(pg))
      renumber()

      const wrap = zoomWrapRef.current
      if (wrap) {
        wrap.style.width = `${root.offsetWidth}px`
        wrap.style.height = `${root.offsetHeight}px`
      }
    }

    root.querySelectorAll(".item-row").forEach((row) => {
      row.querySelectorAll("td").forEach((cell) => {
        const td = cell as HTMLElement
        if (td.classList.contains("col-num")) {
          td.setAttribute("contenteditable", "false")
          if (!td.querySelector(".edit-del-btn")) {
            const n = (td.textContent || "").trim()
            td.innerHTML = `<span class="row-num-text">${n}</span>`
            td.style.position = "relative"
            const btn = document.createElement("button")
            btn.type = "button"
            btn.className = "edit-del-btn"
            btn.setAttribute("contenteditable", "false")
            btn.textContent = "－"
            btn.style.cssText =
              "position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;border:1px solid #d94c58;background:#e95c66;color:#fff;font-size:13px;font-weight:bold;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;z-index:10;"
            td.appendChild(btn)
          }
          return
        }
        if (td.querySelector(".pdf-check")) {
          // 権利/同意 cell: only the checkboxes toggle — the labels stay fixed
          // (not text-editable).
          td.setAttribute("contenteditable", "false")
          return
        }
        // Content cell: clip its content to the current cell height so editing
        // and line breaks stay inside the existing box — the frame never grows
        // (anything beyond the box is hidden). Wrap the cell's content in a
        // fixed-height, overflow-hidden, editable div.
        let clip = td.querySelector<HTMLElement>(":scope > .edit-clip")
        if (!clip) {
          const cs = getComputedStyle(td)
          const innerH =
            td.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
          clip = document.createElement("div")
          clip.className = "edit-clip"
          clip.style.cssText = `height:${Math.max(0, innerH)}px;overflow:hidden;box-sizing:border-box;`
          // vertical-align: middle のセル（現金(内訳) 等）は、セル一杯の
          // クリップで包むと中身が上寄せになってしまうため、flex で
          // 縦センターを維持する（text-align は td から継承される）。
          if (cs.verticalAlign === "middle") {
            clip.style.display = "flex"
            clip.style.flexDirection = "column"
            clip.style.justifyContent = "center"
          }
          while (td.firstChild) clip.appendChild(td.firstChild)
          td.appendChild(clip)
        }
        clip.setAttribute("contenteditable", "true")
      })
    })

    // 権利/同意 checkboxes: clickable but never text-editable — toggle the glyph
    // on click. State lives in the glyph (☐/☑) so it serializes cleanly.
    root.querySelectorAll(".pdf-check").forEach((c) =>
      c.setAttribute("contenteditable", "false")
    )

    // Keep every edit inside its fixed box: typing / auto-wrap / line breaks are
    // free while they fit, but any input that would overflow the box is rejected
    // (reverted to the last fitting state) — so content can never exceed the box.
    const lastGood = new WeakMap<HTMLElement, string>()
    root.querySelectorAll<HTMLElement>(".edit-clip").forEach((box) => {
      lastGood.set(box, box.innerHTML)
    })
    const enforce = (box: HTMLElement) => {
      if (box.scrollHeight > box.clientHeight + 1) {
        const prev = lastGood.get(box)
        if (prev !== undefined) {
          box.innerHTML = prev
          // Put the caret back at the end so the user can keep editing.
          const range = document.createRange()
          range.selectNodeContents(box)
          range.collapse(false)
          const sel = window.getSelection()
          sel?.removeAllRanges()
          sel?.addRange(range)
        }
      } else {
        lastGood.set(box, box.innerHTML)
      }
    }

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const del = target.closest(".edit-del-btn")
      if (del) {
        e.preventDefault()
        e.stopPropagation()
        del.closest(".item-row")?.remove()
        repaginate()
        return
      }
      const chk = target.closest(".pdf-check")
      if (chk) {
        e.preventDefault()
        chk.textContent = (chk.textContent || "").trim() === "☑" ? "☐" : "☑"
        return
      }
    }
    const onInput = (e: Event) => {
      if ((e as InputEvent).isComposing) return // wait until IME composition ends
      const box = (e.target as HTMLElement).closest<HTMLElement>(".edit-clip")
      if (box) enforce(box)
    }
    const onCompositionEnd = (e: Event) => {
      const box = (e.target as HTMLElement).closest<HTMLElement>(".edit-clip")
      if (box) enforce(box)
    }

    // Real-size content → the zoom wrapper is just the content's natural size.
    const wrap = zoomWrapRef.current
    if (wrap) {
      wrap.style.width = `${root.offsetWidth}px`
      wrap.style.height = `${root.offsetHeight}px`
    }

    root.addEventListener("click", onClick)
    root.addEventListener("input", onInput)
    root.addEventListener("compositionend", onCompositionEnd)
    return () => {
      root.removeEventListener("click", onClick)
      root.removeEventListener("input", onInput)
      root.removeEventListener("compositionend", onCompositionEnd)
    }
  }, [editing, zoom])

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const generateGeneralFacilityHTML = (items: Item[]): string => {
    const dateParts = formData.date || getTodayString()
    const [year, month, day] = dateParts.split('-')
    const policeLine = formData.policeStation || "〇〇"

    const pages: string[] = []
    let itemIndex = 0
    let pageNum = 0

    while (itemIndex < items.length) {
      const itemsPerPage = pageNum === 0 ? ITEMS_FIRST_PAGE_GENERAL : ITEMS_PER_PAGE_GENERAL
      const pageItems = items.slice(itemIndex, itemIndex + itemsPerPage)
      const hasMorePages = itemIndex + itemsPerPage < items.length

      let tableRows = ""
      for (let i = 0; i < pageItems.length; i++) {
        const item = pageItems[i]
        const nameAndBrand = []
        if (item.name) nameAndBrand.push(item.name)
        if (item.brand) nameAndBrand.push(item.brand)
        const namePartDisplay = escapeHtml(nameAndBrand.join("、"))

        // 貨幣: register フローが feature に書き込む「合計◯円（500円×1、…）」の
        // 合計金額だけを現金(内訳) 欄に入れる（欄が狭いため内訳は物品欄のまま）。
        // 名称に「貨幣」が無い、または feature に合計パターンが見つからない場合は
        // 空欄のままに倒す。
        const isCurrency = (item.name || "").includes("貨幣")
        const cashMatch = isCurrency
          ? (item.feature || "").match(/合計([0-9０-９,，]+円)/)
          : null
        const cashDetail = cashMatch ? cashMatch[1] : ""

        const otherDetails = []
        if (item.color) otherDetails.push(item.color)
        if (item.feature) otherDetails.push(item.feature)
        const specialPartDisplay = escapeHtml(otherDetails.join("、"))

        // 貨幣のときは備考も改行して続ける（空行は挟まない）。備考が無ければ何も出さない。
        const remarksLine =
          isCurrency && item.remarks
            ? `<div style="font-size: 8px; color: #333;">${escapeHtml(item.remarks)}</div>`
            : ""

        const pickupDateTime = item.created_at ? escapeHtml(formatDateTimeJP(item.created_at)) : ""

        // 番号欄＝管理番号（連番ではなく）。
        const mgmtNo = escapeHtml(item.management_no || "")
        const hasClaim = item.rights_claim === true
        // 権利主張あり → 拾得者欄は空欄のまま／権利は「有権」にチェック。
        // 権利主張なし → 拾得者欄に提出者(報告プロファイル)の氏名・住所・電話を入れ、
        //                権利は「棄権」にチェック。
        const finderCell = hasClaim
          ? `<div style="margin-bottom: 3px;">氏名又は名称</div>
              <div style="margin-bottom: 3px;">住所又は所在地</div>
              <div>電話番号その他の連絡先</div>`
          : `<div style="margin-bottom: 3px;">氏名又は名称　${escapeHtml(formData.name)}</div>
              <div style="margin-bottom: 3px;">住所又は所在地　${escapeHtml(formData.address)}</div>
              <div>電話番号その他の連絡先　${escapeHtml(formData.phone)}</div>`
        const yuken = hasClaim ? "☑" : "☐"
        const kiken = hasClaim ? "☐" : "☑"

        tableRows += `
          <tr class="item-row" style="height: 62px;">
            <td class="col-num${hasClaim ? " rights-claim-num" : ""}" style="border: 1px solid #ccc; padding: 2px; text-align: center; font-weight: bold; vertical-align: middle; font-size: 9px;">${mgmtNo}</td>
            <td style="border: 1px solid #ccc; padding: 2px; vertical-align: middle; text-align: center; font-size: 8px;">${escapeHtml(cashDetail)}</td>
            <td style="border: 1px solid #ccc; padding: 4px; vertical-align: top;">
              <div style="font-size: 9px; font-weight: bold; margin-bottom: 2px;">${namePartDisplay}</div>
              <div style="font-size: 8px; color: #333;">${specialPartDisplay}</div>${remarksLine}
            </td>
            <td style="border: 1px solid #ccc; padding: 3px; vertical-align: top; font-size: 7px;">
              ${finderCell}
            </td>
            <td style="border: 1px solid #ccc; padding: 2px; vertical-align: top; font-size: 8px;">
              <div style="margin-bottom: 1px;"><span class="pdf-check" contenteditable="false" style="cursor:pointer;user-select:none;">${yuken}</span> 有権</div>
              <div style="margin-bottom: 1px;"><span class="pdf-check" contenteditable="false" style="cursor:pointer;user-select:none;">${kiken}</span> 棄権</div>
              <div style="margin-bottom: 3px;"><span class="pdf-check" contenteditable="false" style="cursor:pointer;user-select:none;">☐</span> 失権</div>
              <div style="border-top: 1px solid #ccc; padding-top: 2px; text-align: center; font-size: 7px;">同意</div>
              <div style="display: flex; justify-content: center; gap: 8px; font-size: 8px;"><span><span class="pdf-check" contenteditable="false" style="cursor:pointer;user-select:none;">☑</span> 有</span><span><span class="pdf-check" contenteditable="false" style="cursor:pointer;user-select:none;">☐</span> 無</span></div>
            </td>
            <td style="border: 1px solid #ccc; padding: 2px; text-align: center; font-size: 8px; vertical-align: top;">
              <div style="margin-bottom: 2px;">${pickupDateTime}</div>
              <div style="font-weight: bold;">${escapeHtml(item.place || "")}</div>
            </td>
            <td style="border: 1px solid #ccc; padding: 2px; vertical-align: middle;"></td>
          </tr>
        `
      }

      const headerSection = pageNum === 0 ? `
        <div style="border: 1px solid #ccc; padding: 12px 16px; margin-bottom: 8px;">
          <div style="text-align: center; font-size: 20px; font-weight: bold; letter-spacing: 6px; margin-bottom: 6px;">提　出　書</div>
          <div style="text-align: center; font-size: 12px; margin-bottom: 14px;">遺失物法第4条第1項又は第13条第1項の規定により、次のとおり物件を提出します。</div>

          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
            <div style="font-size: 13px; font-weight: bold; white-space: nowrap; padding-top: 14px;">
              ${escapeHtml(policeLine)}　警察署長　殿
            </div>
            <div style="width: 60%; font-size: 13px; line-height: 2; text-align: right;">
              <div style="font-size: 11px; margin-bottom: 5px;">${year}年　${month}月　${day}日</div>
              <div style="font-weight: bold;">氏名又は名称　　${escapeHtml(formData.name)}</div>
              <div style="font-weight: bold;">住所又は所在地　${escapeHtml(formData.address)}</div>
            </div>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #ccc; font-size: 11px;">
            <div style="display: flex; align-items: stretch;">
              <div style="border: 1px solid #ccc; padding: 8px 12px; white-space: nowrap; display: flex; align-items: center;">※受理番号</div>
              <div style="border: 1px solid #ccc; border-left: none; min-width: 150px; padding: 8px 12px;"></div>
            </div>
            <div>電話番号その他の連絡先　${escapeHtml(formData.phone)}</div>
          </div>
        </div>
      ` : `
        <div style="font-size: 12px; font-weight: bold; margin-bottom: 8px;">提出書（続き）</div>
      `

      const colgroup = `
        <colgroup>
          <col style="width: 30px;" />
          <col style="width: 68px;" />
          <col style="width: 196px;" />
          <col style="width: 158px;" />
          <col style="width: 66px;" />
          <col style="width: 108px;" />
          <col style="width: 88px;" />
        </colgroup>
      `

      const tableHeader = `
        <thead>
          <tr>
            <th rowspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 8px; font-weight: bold; text-align: center; vertical-align: middle;">番号</th>
            <th colspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 9px; font-weight: bold; text-align: center;">物件の種類及び特徴等</th>
            <th rowspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 8px; font-weight: bold; text-align: center; vertical-align: middle;">拾得者の<br/>氏名、住所等</th>
            <th rowspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 8px; font-weight: bold; text-align: center; vertical-align: middle;">権利</th>
            <th rowspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 8px; font-weight: bold; text-align: center; vertical-align: middle;">拾得日時<br/>・場所</th>
            <th rowspan="2" style="border: 1px solid #ccc; padding: 4px 2px; font-size: 8px; font-weight: bold; text-align: center; vertical-align: middle;">交付日時</th>
          </tr>
          <tr>
            <th style="border: 1px solid #ccc; padding: 3px 2px; font-size: 8px; font-weight: bold; text-align: center;">現金<br/>(内訳)</th>
            <th style="border: 1px solid #ccc; padding: 3px 2px; font-size: 8px; font-weight: bold; text-align: center;">物品</th>
          </tr>
        </thead>
      `

      const page = `
        <div class="page${hasMorePages ? " page-break" : ""}">
          ${headerSection}
          <table style="width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0;">
            ${colgroup}
            ${tableHeader}
            <tbody>${tableRows}</tbody>
          </table>
        </div>
      `

      pages.push(page)
      itemIndex += itemsPerPage
      pageNum++
    }

    return pages.join("")
  }

  const generateSpecialFacilityHTML = (items: Item[]): string => {
    const dateDisplay = formData.date ? formatDateJP(formData.date) : formatDateJP(getTodayString())

    const tableHeader = `
      <thead>
        <tr>
          <th class="col-num">番号</th>
          <th class="col-amount">金額</th>
          <th class="col-item">物件の種類及び特徴等／物品</th>
          <th class="col-date">拾得日時・場所</th>
          <th class="col-date">交付日時</th>
          <th class="col-number">決課番号</th>
        </tr>
      </thead>
    `

    const firstPageItems = items.slice(0, ITEMS_FIRST_PAGE_SPECIAL)
    const firstPageRows = firstPageItems.map((item, i) => generateSpecialItemRow(item, i)).join("")

    const hasMorePages = items.length > ITEMS_FIRST_PAGE_SPECIAL

    const page1 = `
      <div class="page${hasMorePages ? " page-break" : ""}">
        <div class="header">
          <div class="left-header">
            <p><strong>別紀様式第11号</strong>（第31条、第32条、第33条関係）</p>
            <p style="margin-top: 5px;">遵失物法</p>
            <p>第17条</p>
            <p>第20条第3項　の規定により提出をします。</p>
            <p>第21条第2項</p>
          </div>
          <div class="right-header">
            <div class="doc-title">
              保　管　物　件<br>
              物件売却届出書<br>
              物　件　処　分
            </div>
          </div>
        </div>

        <div class="date">${escapeHtml(dateDisplay)}</div>

        <div class="officer-info">
          <div class="officer-label">${escapeHtml(formData.policeStation || "〇〇")}　警察署長　殿</div>
          <div class="officer-content">
            <div>氏名又は名称　${escapeHtml(formData.name)}</div>
            <div>住所又は所在地　${escapeHtml(formData.address)}</div>
            <div>電話番号その他の連絡先　${escapeHtml(formData.phone)}</div>
          </div>
        </div>

        <div class="storage-section">
          <div class="storage-row">
            <div class="storage-label">番号管理</div>
            <div class="storage-value">&nbsp;</div>
          </div>
          <div class="storage-row">
            <div class="storage-label">保管箱</div>
            <div class="storage-value">名称　同上</div>
          </div>
          <div class="storage-row">
            <div class="storage-label">施設の</div>
            <div class="storage-value">所在地　同上</div>
          </div>
          <div class="storage-row">
            <div class="storage-label">名住等</div>
            <div class="storage-value">の他の連絡先　同上</div>
          </div>
        </div>

        <table class="first-page">
          ${tableHeader}
          <tbody>${firstPageRows}</tbody>
        </table>
      </div>
    `

    const pages: string[] = [page1]
    const remainingItems = items.slice(ITEMS_FIRST_PAGE_SPECIAL)

    for (let p = 0; p < Math.ceil(remainingItems.length / ITEMS_PER_PAGE_SPECIAL); p++) {
      const startIdx = p * ITEMS_PER_PAGE_SPECIAL
      const pageItems = remainingItems.slice(startIdx, startIdx + ITEMS_PER_PAGE_SPECIAL)
      const rows = pageItems.map((item, i) => generateSpecialItemRow(item, ITEMS_FIRST_PAGE_SPECIAL + startIdx + i)).join("")

      const isLast = p === Math.ceil(remainingItems.length / ITEMS_PER_PAGE_SPECIAL) - 1

      pages.push(`
        <div class="page${isLast ? "" : " page-break"}">
          <div class="page-label">保管物件届出書（続き）</div>
          <table class="subsequent-page">
            ${tableHeader}
            <tbody>${rows}</tbody>
          </table>
        </div>
      `)
    }

    return pages.join("")
  }

  const handleGenerateReport = async () => {
    if (!formData.name || !formData.address || !formData.phone) {
      alert("出力情報が登録されていません。右上の ⚙ メニュー →「出力情報の登録」から登録してください。")
      return
    }

    if (!formData.facilityType) {
      alert("施設の種類を選択してください")
      return
    }

    if (selectedCategories.size === 0) {
      alert("カテゴリーを1つ以上選択してください")
      return
    }

    setLoading(true)

    try {
      const response = await fetch("/api/generateReport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          address: formData.address,
          phone: formData.phone,
          startDate: formData.startDate,
          endDate: formData.endDate,
          categories: Array.from(selectedCategories),
          includeReturned,
        }),
      })

      if (!response.ok) {
        throw new Error("レポート生成に失敗しました")
      }

      const data = await response.json()
      const items = data.items || []
      setFetchedItems(items)

      const htmlContent =
        formData.facilityType === "general"
          ? generateGeneralFacilityHTML(items)
          : generateSpecialFacilityHTML(items)

      setZoom(computeFitZoom())
      setPreviewHtml(htmlContent)
    } catch (error) {
      console.error("Report error:", error)
      alert(error instanceof Error ? error.message : "エラーが発生しました")
    } finally {
      setLoading(false)
    }
  }

  const handleDownloadPDF = async () => {
    if (!previewHtml) return
    setLoading(true)
    try {
      const html2pdfModule = await import("html2pdf.js")
      const html2pdf = html2pdfModule.default || html2pdfModule

      const wrapper = document.createElement("div")
      wrapper.style.position = "absolute"
      wrapper.style.left = "-9999px"
      wrapper.style.top = "0"
      document.body.appendChild(wrapper)

      const styleEl = document.createElement("style")
      styleEl.textContent = PDF_STYLES
      wrapper.appendChild(styleEl)

      const element = document.createElement("div")
      element.className = "pdf-root"
      element.innerHTML = previewHtml
      wrapper.appendChild(element)

      const dateStr = formData.date.replace(/-/g, "")
      const opt = {
        margin: 0,
        filename: `保管物件届出書_${dateStr}.pdf`,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, scrollY: 0, width: 794, windowWidth: 794 },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" as const },
        pagebreak: { mode: ["css", "legacy"] },
      }

      try {
        await html2pdf().set(opt).from(element).save()
      } finally {
        document.body.removeChild(wrapper)
      }
    } catch (error) {
      console.error("PDF download error:", error)
      alert("PDFダウンロードに失敗しました")
    } finally {
      setLoading(false)
    }
  }

  const startEditing = () => setEditing(true)

  // 戻る — discard inline edits, restore the committed (1×) preview HTML.
  const cancelEditing = () => {
    if (pdfRootRef.current) pdfRootRef.current.innerHTML = previewHtml ?? ""
    renderedZoomRef.current = null
    setEditing(false)
  }

  // 保存 — serialize the edited DOM back to previewHtml. Strip edit-only
  // artifacts (− buttons, contenteditable) AND divide the px back to 1× so the
  // downloaded PDF renders at the correct size, sharp and clean.
  const saveEditing = () => {
    const root = pdfRootRef.current
    if (!root) {
      setEditing(false)
      return
    }
    const z = renderedZoomRef.current ?? 1
    const clone = root.cloneNode(true) as HTMLElement
    clone.querySelectorAll(".edit-del-btn").forEach((b) => b.remove())
    clone
      .querySelectorAll("[contenteditable]")
      .forEach((el) => el.removeAttribute("contenteditable"))
    // 編集用クリップ（固定高さの包み）は展開して元のセル構造に戻す。
    // 残したままだと vertical-align: middle のセル（現金(内訳) 等）の
    // 縦センターが保存後も崩れる。中身は enforce でセルに収まっている。
    clone.querySelectorAll(".edit-clip").forEach((clip) => {
      const parent = clip.parentElement
      if (!parent) return
      while (clip.firstChild) parent.insertBefore(clip.firstChild, clip)
      clip.remove()
    })
    setPreviewHtml(unscalePx(clone.innerHTML, z))
    renderedZoomRef.current = null
    setEditing(false)
  }

  return (
    <div className={styles.container}>
      {!previewHtml ? (
        <div className={styles.formSection}>
          <h1 className={styles.title}>保管物件届出書 PDF生成</h1>

          <div className={styles.formGroup}>
            <label htmlFor="date" className={styles.label}>
              日付
            </label>
            <input
              id="date"
              name="date"
              type="date"
              className={styles.input}
              value={formData.date}
              onChange={handleInputChange}
            />
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="startDate" className={styles.label}>
              対象期間（開始日）
            </label>
            <input
              id="startDate"
              name="startDate"
              type="date"
              className={styles.input}
              value={formData.startDate}
              onChange={handleInputChange}
            />
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="endDate" className={styles.label}>
              対象期間（終了日）
            </label>
            <input
              id="endDate"
              name="endDate"
              type="date"
              className={styles.input}
              value={formData.endDate}
              onChange={handleInputChange}
            />
          </div>

          <div className={styles.formGroup}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className={styles.label} style={{ marginBottom: 0 }}>カテゴリー</span>
              <button
                type="button"
                onClick={() => {
                  if (selectedCategories.size === ITEM_CATEGORIES.length) {
                    setSelectedCategories(new Set())
                  } else {
                    setSelectedCategories(new Set(ITEM_CATEGORIES))
                  }
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#d6678a",
                  fontSize: 12,
                  cursor: "pointer",
                  fontWeight: 600,
                  padding: "2px 4px",
                }}
              >
                {selectedCategories.size === ITEM_CATEGORIES.length ? "全て解除" : "全て選択"}
              </button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ITEM_CATEGORIES.map((cat) => {
                const checked = selectedCategories.has(cat)
                return (
                  <label
                    key={cat}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "6px 12px",
                      border: `1px solid ${checked ? "#f4a8bc" : "#e5e5e5"}`,
                      borderRadius: 16,
                      background: checked ? "#fff5f8" : "#fff",
                      color: checked ? "#c2547a" : "#999",
                      fontSize: 13,
                      cursor: "pointer",
                      fontWeight: checked ? 500 : 400,
                      transition: "all 0.15s ease",
                      userSelect: "none",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedCategories((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(cat)
                          else next.delete(cat)
                          return next
                        })
                      }}
                      style={{ width: 14, height: 14, accentColor: "#f4a8bc", cursor: "pointer", margin: 0 }}
                    />
                    {cat}
                  </label>
                )
              })}
              {/* 返却完了 — status filter (default off). Green tint when checked
                  to mirror the main page's returned-item styling. */}
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  border: `1px solid ${includeReturned ? "#a5d6a7" : "#e5e5e5"}`,
                  borderRadius: 16,
                  background: includeReturned ? "#e8f5e9" : "#fff",
                  color: includeReturned ? "#2e7d32" : "#999",
                  fontSize: 13,
                  cursor: "pointer",
                  fontWeight: includeReturned ? 500 : 400,
                  transition: "all 0.15s ease",
                  userSelect: "none",
                }}
              >
                <input
                  type="checkbox"
                  checked={includeReturned}
                  onChange={(e) => setIncludeReturned(e.target.checked)}
                  style={{ width: 14, height: 14, accentColor: "#66bb6a", cursor: "pointer", margin: 0 }}
                />
                返却完了
              </label>
            </div>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="facilityType" className={styles.label}>
              施設の種類
            </label>
            <select
              id="facilityType"
              name="facilityType"
              className={styles.input}
              value={formData.facilityType}
              onChange={handleInputChange}
            >
              <option value="" disabled style={{color: '#999'}}>施設の種類を選択</option>
              <option value="general">一般施設</option>
              <option value="special">特例施設</option>
            </select>
          </div>

          <div className={styles.buttonGroup}>
            <button
              className={styles.generateBtn}
              onClick={handleGenerateReport}
              disabled={loading}
            >
              {loading ? (
                "生成中..."
              ) : (
                <>
                  <IconDocument />
                  PDF生成
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.previewSection}>
          <div className={styles.previewHeader}>
            <h2>{editing ? "PDF 編集" : "PDF プレビュー"}</h2>
            <div className={styles.previewButtonGroup}>
              {editing ? (
                <>
                  <button className={styles.downloadBtn} onClick={saveEditing}>
                    <IconCheck />
                    保存
                  </button>
                  <button className={styles.homeBtn} onClick={cancelEditing}>
                    <IconArrowLeft />
                    戻る
                  </button>
                </>
              ) : (
                <>
                  <button className={styles.editBtn} onClick={startEditing}>
                    <IconPencil />
                    編集
                  </button>
                  <button className={styles.downloadBtn} onClick={handleDownloadPDF}>
                    <IconDownload />
                    ダウンロード
                  </button>
                  <button
                    className={styles.generateBtn}
                    onClick={() => setPreviewHtml(null)}
                  >
                    <IconArrowLeft />
                    戻る
                  </button>
                  <button
                    className={styles.homeBtn}
                    onClick={() => router.push("/")}
                  >
                    <IconHome />
                    ホームへ
                  </button>
                </>
              )}
            </div>
          </div>
          {editing && (
            <div className={styles.editHint}>
              枠の大きさは固定です。枠内では自由に改行・編集できますが、枠を超える入力はできません。行左上の <span>－</span> で行を削除できます。番号（管理番号）は編集できません。
            </div>
          )}
          {fetchedItems.length > 0 && (
            <div className={`${styles.claimSummary}${editing ? ` ${styles.claimSummaryEditing}` : ""}`}>
              {(() => {
                const presentNos = fetchedItems
                  .map((it) => it.management_no)
                  .filter((n): n is string => !!n)
                const rangeStart = presentNos[0] ?? "—"
                const rangeEnd = presentNos[presentNos.length - 1] ?? "—"
                const claimed = fetchedItems.filter((it) => it.rights_claim === true)
                return (
                  <>
                    <div className={styles.claimSummarySection}>
                      <div className={styles.claimSummaryLabel}>管理番号の範囲</div>
                      <div className={styles.claimSummaryRange}>
                        {rangeStart}
                        <span className={styles.claimSummaryTilde}>〜</span>
                        {rangeEnd}
                      </div>
                    </div>
                    <div className={styles.claimSummaryDivider} />
                    <div className={styles.claimSummarySection}>
                      <div className={styles.claimSummaryLabel}>権利「有権」の物品</div>
                      {claimed.length > 0 ? (
                        <div className={styles.claimChips}>
                          {claimed.map((it) => (
                            <span key={it.id} className={styles.claimChip}>
                              {it.management_no || "—"}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className={styles.claimEmpty}>なし</div>
                      )}
                    </div>
                  </>
                )
              })()}
            </div>
          )}
          <div className={styles.previewIframe}>
            <style
              dangerouslySetInnerHTML={{
                __html: editing ? scalePx(PDF_STYLES, zoom) : PDF_STYLES,
              }}
            />
            <div ref={zoomWrapRef} className={styles.zoomWrap}>
              <div
                ref={pdfRootRef}
                className="pdf-root"
                style={{ transform: editing ? "none" : `scale(${zoom})`, transformOrigin: "top left" }}
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>

          <div className={styles.zoomControls}>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 100) / 100))}
              aria-label="拡大"
            >
              ＋
            </button>
            <span className={styles.zoomLabel}>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.3, Math.round((z - 0.1) * 100) / 100))}
              aria-label="縮小"
            >
              －
            </button>
            <button
              type="button"
              className={styles.zoomFit}
              onClick={() => setZoom(computeFitZoom())}
              aria-label="画面に合わせる"
            >
              ⤢
            </button>
          </div>
        </div>
      )}

      {loading && (
        <div className={styles.loadingContainer}>
          <div className={styles.loadingWrap}>
            <div className={styles.status} role="status" aria-live="polite">
              <span className={styles.spinner} aria-hidden="true" />
              <span>PDF生成中...</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
