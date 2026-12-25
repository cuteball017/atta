"use client"

import { useState, useEffect, useRef, useMemo, useCallback } from "react"
import Image from "next/image"
import useSWR from "swr"
import styles from "../index.module.css"
import { useRouter, useSearchParams } from "next/navigation"
import ProductModals, { type Product } from "@/components/productModals/productModals"
import DateRangePicker from "@/components/dateRangePicker/DateRangePicker"
import CategorySelect from "@/components/categorySelect/CategorySelect"
import { formatShortDateJst } from "@/utils/formatDate"

// Category options for the list filter (custom dropdown). 返却完了 / ゴミ箱 carry a
// tone so they render in their own colour.
const CATEGORY_OPTIONS = [
  { value: "", label: "すべて" },
  { value: "返却完了", label: "返却完了", tone: "returned" as const },
  { value: "ゴミ箱", label: "ゴミ箱", tone: "trash" as const },
  { value: "モバイル機器", label: "モバイル機器" },
  { value: "周辺機器", label: "周辺機器" },
  { value: "時計", label: "時計" },
  { value: "文具", label: "文具" },
  { value: "書籍・書類", label: "書籍・書類" },
  { value: "衣類・靴下", label: "衣類・靴下" },
  { value: "イヤホン", label: "イヤホン" },
  { value: "日用品・雑貨", label: "日用品・雑貨" },
  { value: "飲食物", label: "飲食物" },
  { value: "貴重品", label: "貴重品" },
]

export const fetchCache = "force-no-store"

export default function ListPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const openProductIdParam = searchParams.get("openProductId")

  // products / hasMore / loading / error are derived from the SWR hook further
  // down (keyed by the query string).

  // URL-synced filter / pagination state. The URL is the source of truth, so
  // [Home] / logo navigation (which clears the query string) naturally resets
  // everything, and the back/forward buttons restore prior states.
  const PAGE_SIZE = 50
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"))
  const urlQ = searchParams.get("q") ?? ""
  // カテゴリーは「,」区切りで複数。全オプションが独立トグルで、
  // 実物カテゴリー同士は OR、返却完了 / ゴミ箱 は他と AND で組み合わさる
  // （解釈は API / SQL 側）。
  const selectedCategory = searchParams.get("category") ?? ""
  const selectedCategories = useMemo(
    () => (selectedCategory ? selectedCategory.split(",").filter(Boolean) : []),
    [selectedCategory]
  )
  const startDate = searchParams.get("start_date") ?? ""
  const endDate = searchParams.get("end_date") ?? ""
  const hideCompleted = searchParams.get("hide_completed") === "1"

  // Forwarded from the search top page (/) so that a clicked search result
  // opens here inside the same filtered context. The list UI itself never
  // edits these — they only arrive via navigation.
  const placeScope = searchParams.get("place_scope") ?? ""
  const placeRoom = searchParams.get("place_room") ?? ""

  // Local controlled input for the search field, debounced into the URL.
  const [searchQuery, setSearchQuery] = useState(urlQ)

  // Helper: update query-string params without dropping unrelated keys
  // (e.g. openProductId).
  const updateUrl = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString())
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === "") params.delete(key)
        else params.set(key, value)
      })
      // Changing any filter (not just paging) means the user has left the
      // search-page context — drop the forwarded place params so they don't
      // keep silently constraining results.
      if (Object.keys(updates).some((k) => k !== "page")) {
        params.delete("place_scope")
        params.delete("place_room")
      }
      const qs = params.toString()
      router.push(qs ? `/list?${qs}` : "/list")
    },
    [searchParams, router]
  )

  // The selected item opens the shared detail/return/edit modal subsystem.
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)

  // Synchronous lock for pagination clicks. The disabled prop on the button
  // is reactive to React state, so there's a brief window after a click where
  // the button is still clickable while hasMore/loading haven't updated yet.
  // This ref prevents skipping ahead two pages on a rapid double-click.
  const navigatingRef = useRef(false)

  // Pagination "back to top". Two subtleties:
  //  - window.scrollTo alone can be a no-op here: with body{overflow-x:hidden}
  //    while html/body are height:100%, some browsers make <body> the real
  //    scroll container, so every candidate scroller must be reset.
  //  - We also repeat the reset AFTER the new page's data has rendered (see
  //    the data effect below), in case anything during the route transition
  //    put the old position back.
  const scrollResetPendingRef = useRef(false)
  const scrollViewportToTop = () => {
    window.scrollTo(0, 0)
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }

  // Build the API URL from the current URL-synced filter / page state.
  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams()
    params.set("offset", String((page - 1) * PAGE_SIZE))
    params.set("limit", String(PAGE_SIZE))
    if (urlQ) params.set("q", urlQ)
    if (selectedCategory) params.set("category", selectedCategory)
    if (startDate) params.set("start_date", startDate)
    if (endDate) params.set("end_date", endDate)
    if (hideCompleted) params.set("hide_completed", "1")
    if (placeScope) params.set("place_scope", placeScope)
    if (placeRoom) params.set("place_room", placeRoom)
    return params.toString()
  }, [page, urlQ, selectedCategory, startDate, endDate, hideCompleted, placeScope, placeRoom])

  // ───────── Data fetching via SWR ─────────
  // The query string is the cache key, so revisiting a previously-seen filter
  // combination (e.g. toggling category back and forth) is served from the
  // in-memory cache WITHOUT another /api/productList request — fewer Vercel
  // invocations, no slowdown. `keepPreviousData` keeps the current grid on
  // screen while the next page/filter loads (no "Loading..." flash), and
  // `dedupingInterval` suppresses duplicate requests for the same key.
  const swrKey = `/api/productList?${buildQueryString()}`

  const { data, error: swrError, isLoading, isValidating, mutate } = useSWR(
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
      revalidateOnFocus: false,   // no extra request on tab refocus
      dedupingInterval: 180000,   // same key within 3 min → cache, no request
    }
  )

  const products: Product[] = data?.data ?? []
  const hasMore = Boolean(data?.hasMore)
  const loading = isLoading
  const error = swrError ? (swrError instanceof Error ? swrError.message : "エラーが発生しました") : null

  // Refresh the current view after a mutation (edit / move-to-trash / return).
  const refresh = useCallback(() => mutate(), [mutate])

  // 新しいデータが届いた時刻（JST HH:mm）。3分キャッシュのため「この画面が
  // どれだけ古いか」を利用者が判断できるよう、更新ボタンの横に表示する。
  const [lastUpdated, setLastUpdated] = useState<string>("")
  useEffect(() => {
    if (!data) return
    setLastUpdated(
      new Intl.DateTimeFormat("ja-JP", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "Asia/Tokyo",
      }).format(new Date())
    )
  }, [data])

  // 更新ボタン：検索条件・ページはそのまま、現在の表示をサーバーから取り直す
  // （SWR の 3 分キャッシュを無視して再取得）。取得中は連打を無視する。
  // 内容に変化が無いと data の参照が変わらず [data] の effect が走らないため、
  // 更新時刻の反映と先頭へのスクロールは mutate の完了を待ってここで行う。
  // 二重実行の安全装置：
  //  - refreshingRef … クリック直後に同期でロック（isValidating は再描画後に
  //    しか反映されないため、連打の一瞬をこれで塞ぐ）
  //  - refreshing    … ボタンの無効化・回転表示用の state
  // 取得が終わる（成功・失敗どちらでも）まで次の押下は無視される。
  const refreshingRef = useRef(false)
  const [refreshing, setRefreshing] = useState(false)
  const handleRefresh = useCallback(async () => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    try {
      await mutate()
      setLastUpdated(
        new Intl.DateTimeFormat("ja-JP", {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
          timeZone: "Asia/Tokyo",
        }).format(new Date())
      )
      scrollViewportToTop()
    } catch {
      /* エラー表示は SWR 側の error に任せる */
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
    }
  }, [mutate])

  // Release the pagination double-click lock once new data has arrived, and
  // finish the pending pagination scroll reset now that the new page is on
  // screen (runs after commit → wins over anything the transition did).
  useEffect(() => {
    navigatingRef.current = false
    if (scrollResetPendingRef.current) {
      scrollResetPendingRef.current = false
      scrollViewportToTop()
    }
  }, [data])

  // Filter/page changes flow through the URL → swrKey changes → SWR fetches
  // (or serves cache). No manual refetch effect needed. Tab-refocus revalidation
  // is intentionally disabled in the SWR options to avoid extra requests.

  // Keep the controlled search input in sync when the URL `q` changes from
  // outside (e.g., [Home] navigation clearing the query string).
  useEffect(() => {
    setSearchQuery(urlQ)
  }, [urlQ])

  // Debounce: push the search input into the URL ~300ms after the user stops
  // typing. Filter changes always reset to page 1 (omit page → defaults to 1).
  useEffect(() => {
    if (searchQuery === urlQ) return
    const t = setTimeout(() => {
      updateUrl({ q: searchQuery || null, page: null })
    }, 300)
    return () => clearTimeout(t)
  }, [searchQuery, urlQ, updateUrl])

  const isReturned = (p: Product) =>
    Boolean((p.applicant ?? "").trim() && (p.return_at ?? "").trim())

  const isTrashed = (p: Product) => p.trash === true

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Closing clears the selected product → <ProductModals> unmounts and
      // resets its own internal state.
      if (e.key === "Escape") setSelectedProduct(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const openProductId = useMemo(() => {
    if (!openProductIdParam) return null
    const pid = Number(openProductIdParam)
    if (Number.isNaN(pid)) return null
    return pid
  }, [openProductIdParam])

  useEffect(() => {
    if (!openProductId) return
    if (products.length === 0) return

    const found = products.find((p) => p.id === openProductId)
    if (found) {
      setSelectedProduct(found)
    } else {
      alert("指定された商品が見つかりません。")
    }

    const params = new URLSearchParams(searchParams.toString())
    params.delete("openProductId")
    const query = params.toString()
    router.replace(query ? `/list?${query}` : "/list")
  }, [openProductId, products])

  // Clear the selected product and drop the openProductId from the URL. (Modal
  // scroll-lock and all return/edit logic live in <ProductModals>.)
  const closeProductModals = () => {
    setSelectedProduct(null)
    const params = new URLSearchParams(searchParams.toString())
    params.delete("openProductId")
    const query = params.toString()
    router.replace(query ? `/list?${query}` : "/list", { scroll: false })
  }

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.container}>
        <div className={styles.filterContainer}>
          <div className={styles.filterBarRow}>
            <div className={styles.filterBar}>
              <div className={`${styles.filterSeg} ${styles.segWide}`}>
                <label htmlFor="searchQuery" className={styles.segLabel}>検索</label>
                <input
                  id="searchQuery"
                  className={styles.segInput}
                  placeholder="商品名やブランド"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className={styles.filterSeg}>
                <CategorySelect
                  values={selectedCategories}
                  options={CATEGORY_OPTIONS}
                  onChange={(vals) =>
                    updateUrl({ category: vals.length ? vals.join(",") : null, page: null })
                  }
                />
              </div>

              <div className={`${styles.filterSeg} ${styles.segDatesSeg}`}>
                <DateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  onApply={(s, e) =>
                    updateUrl({ start_date: s || null, end_date: e || null, page: null })
                  }
                />
              </div>
            </div>

            {/* 返却完了 を選択中は「返却済みを非表示」と矛盾する（常に0件になる）ので隠す */}
            {!selectedCategories.includes("返却完了") && (
              <button
                type="button"
                className={`${styles.hideCompletedButton} ${hideCompleted ? styles.active : ""}`}
                onClick={() => updateUrl({ hide_completed: hideCompleted ? null : "1", page: null })}
              >
                {hideCompleted ? "✓ " : ""}返却済みを非表示
              </button>
            )}
          </div>
        </div>

        {loading && <p className={styles.loading}>Loading...</p>}
        {error && <p className={styles.error}>⚠️ {error}</p>}

        {!loading && !error && (
          <div className={styles.resultsContainer}>
            <div className={styles.resultsHeader}>
              <h2 className={styles.resultsTitle}>
                {urlQ.trim() !== "" || selectedCategory !== "" || startDate !== "" || endDate !== ""
                  ? `検索結果 ${products.length}件${hasMore ? "+" : ""} (${page}ページ)`
                  : `最新の拾得物 (${page}ページ)`}
              </h2>
              {/* 更新ピル：最終更新時刻＋回転アイコン。ピル全体がボタン。 */}
              <button
                type="button"
                className={`${styles.refreshButton}${refreshing || isValidating ? ` ${styles.refreshSpinning}` : ""}`}
                onClick={handleRefresh}
                disabled={refreshing || isValidating}
                aria-busy={refreshing || isValidating}
                aria-label="最新の状態に更新"
                title="最新の状態に更新"
              >
                <span className={styles.refreshTime} aria-live="polite">
                  {refreshing || isValidating ? "更新中" : lastUpdated ? `更新 ${lastUpdated}` : "更新"}
                </span>
                <span className={styles.refreshIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                    <path d="M21 3v6h-6" />
                  </svg>
                </span>
              </button>
            </div>
            <ul className={styles.productLists}>
              {products.map((product, index) => {
                const returned = isReturned(product)
                const trashed = isTrashed(product)
                const dateSource = returned && product.return_at ? product.return_at : product.created_at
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
                    onClick={() => setSelectedProduct(product)}
                    title={trashed ? "ゴミ箱（参照のみ）" : returned ? "返却完了（参照のみ）" : "詳細を表示"}
                  >
                    <div className={styles.productImageContainer}>
                      <Image
                        src={product.img_url === "sample_pic" ? "/sample.png" : (product.signed_img_url ?? "/sample.png")}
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
                        <span className={`${styles.categoryChip} ${styles.trashedBadge}`}>ゴミ箱</span>
                      ) : returned ? (
                        <span className={`${styles.categoryChip} ${styles.returnedBadge}`}>返却完了</span>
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

            {(page > 1 || hasMore) && (
              <nav className={styles.paginationControls} aria-label="ページ送り">
                <button
                  type="button"
                  className={styles.paginationButton}
                  onClick={() => {
                    if (navigatingRef.current || page === 1) return
                    navigatingRef.current = true
                    updateUrl({ page: page > 2 ? String(page - 1) : null })
                    // Query-only navigation keeps the segment mounted, so Next
                    // won't auto-scroll — reset manually now and once more
                    // after the new data renders.
                    scrollResetPendingRef.current = true
                    scrollViewportToTop()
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
                    updateUrl({ page: String(page + 1) })
                    // Query-only navigation keeps the segment mounted, so Next
                    // won't auto-scroll — reset manually now and once more
                    // after the new data renders.
                    scrollResetPendingRef.current = true
                    scrollViewportToTop()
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

      <ProductModals
        product={selectedProduct}
        onClose={closeProductModals}
        onMutated={refresh}
      />
    </div>
  )
}
