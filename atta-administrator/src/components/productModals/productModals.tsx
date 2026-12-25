"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import dynamic from "next/dynamic"
import type { SignaturePadInstance } from "./SignaturePad"
import ReturnDatePicker from "./ReturnDatePicker"
import { useReauth, isReauthCancelled } from "@/components/auth/ReauthProvider"
import styles from "./productModals.module.css"

// 署名キャンバス（react-signature-canvas）は返却フローのステップ3でしか使わない
// 重いライブラリ。ホーム/一覧に常時マウントされる本モーダルの初期バンドルから外し、
// 実際にステップ3を描画するときだけ別チャンクとして読み込む（ssr:false =
// ブラウザ専用のため）。型は import type で取り込むのでバンドルには含まれない。
const SignaturePad = dynamic(() => import("./SignaturePad"), { ssr: false })

export interface Product {
  id: number
  name: string
  brand: string
  color: string
  feature: string
  place: string
  img_url: string
  add_img_url?: string | null
  signed_img_url?: string | null
  signed_add_img_url?: string | null
  created_at: string
  category: string
  applicant?: string | null
  return_at?: string | null
  remarks?: string | null
  trash?: boolean | null
  management_no?: string | null
  rights_claim?: boolean | null
}

type ReturnLang = "ja" | "ko" | "ch" | "en"

const RETURN_LANG_OPTIONS: { code: ReturnLang; label: string }[] = [
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "ch", label: "中文" },
  { code: "en", label: "English" },
]

const RETURN_TEXTS: Record<ReturnLang, {
  title: string
  check1: string
  check2: string
  check3: string
  footer: string
  next: string
  back: string
  signPrompt: string
}> = {
  ja: {
    title: "以下の内容をご確認の上、すべてにチェックを入れてください。",
    check1: "お渡しする物品が、間違いなくお客様ご自身の所有物（または正当な代理で受け取る物品）であることを確認しました。",
    check2: "物品の現在の状態（キズ、汚れ、内容物の有無など）を確認し、現状のまま受け取ります。",
    check3: "受領後における、本物品に関する一切の異議申し立て（破損や紛失による損害賠償請求など）を行わないことに同意します。",
    footer: "上記に同意し、物品を受領いたしました。 ✍️ 署名記入欄は次のステップにあります。",
    next: "署名へ",
    back: "戻る",
    signPrompt: "署名欄に署名してください。",
  },
  ko: {
    title: "아래 내용을 확인하신 후 모두 체크해 주세요.",
    check1: "전달받는 물품이 본인 소유물(또는 정당한 대리 수령품)임을 확인하였습니다.",
    check2: "물품의 현재 상태(흠집, 오염, 내용물 유무 등)를 확인하고, 현 상태 그대로 수령합니다.",
    check3: "수령 후 본 물품에 관한 일체의 이의 제기(파손 또는 분실로 인한 손해배상 청구 등)를 하지 않을 것에 동의합니다.",
    footer: "위 내용에 동의하며 물품을 수령하였습니다. ✍️ 서명란은 다음 단계에 있습니다.",
    next: "서명으로",
    back: "돌아가기",
    signPrompt: "서명란에 서명해 주세요.",
  },
  ch: {
    title: "请确认以下内容并全部勾选。",
    check1: "本人确认所交付的物品确实为本人所有（或代为合法领取的物品）。",
    check2: "本人已确认物品当前状态（划痕、污渍、内容物有无等），并按现状领取。",
    check3: "本人同意领取后不就该物品提出任何异议（包括因破损或丢失而提出的损害赔偿等）。",
    footer: "本人同意以上内容，并已领取物品。 ✍️ 签名栏在下一步。",
    next: "前往签名",
    back: "返回",
    signPrompt: "请在签名板上签名。",
  },
  en: {
    title: "Please review the following and check all boxes.",
    check1: "I confirm that the item being handed over is, without doubt, my own property (or an item I am authorized to receive on someone else's behalf).",
    check2: "I have verified the current condition of the item (scratches, stains, contents, etc.) and accept it as-is.",
    check3: "I agree not to make any claims (including damages for breakage or loss) regarding this item after receipt.",
    footer: "I agree to the above and have received the item. ✍️ The signature field is on the next step.",
    next: "To Signature",
    back: "Back",
    signPrompt: "Please sign on the signature pad.",
  },
}

const isReturned = (p: Product) =>
  Boolean((p.applicant ?? "").trim() && (p.return_at ?? "").trim())
const isTrashed = (p: Product) => p.trash === true

// created_at（timestamptz）の JST における日付部分（YYYY-MM-DD）。
// en-CA ロケールは YYYY-MM-DD 形式で出力される。
const jstDateIso = (ts: string) => {
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(d)
}

// Shared product detail / return / edit / trash modal subsystem.
// `product` is the currently-selected item (null = nothing open). `onClose`
// clears it in the parent; `onMutated` refreshes the parent's list data after
// an edit / move-to-trash. Used by both the search top page and /list so the
// modal opens in place (no navigation) and the logic lives in one spot.
export default function ProductModals({
  product,
  onClose,
  onMutated,
}: {
  product: Product | null
  onClose: () => void
  onMutated: () => void | Promise<unknown>
}) {
  const [currentImageIndex, setCurrentImageIndex] = useState(0)
  // 書き込み API はセッション切れ（401）時にその場で再ログインできる fetch を使う
  const { authFetch } = useReauth()
  // 詳細モーダルの写真枠の縦横比。読み込んだ写真の実寸から決める：
  // 幅は固定で、1:1 の写真は正方形、3:4 の写真は縦に 4/3 倍伸びる
  // （縮小して余白を作るのではなく、枠の方を写真に合わせる）。
  const [detailImgRatio, setDetailImgRatio] = useState<number | null>(null)

  const [showEditActionConfirm, setShowEditActionConfirm] = useState(false)
  const [editAction, setEditAction] = useState<"edit" | "delete" | null>(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editName, setEditName] = useState("")
  const [editBrand, setEditBrand] = useState("")
  const [editColor, setEditColor] = useState("")
  const [editFeature, setEditFeature] = useState("")
  const [editPlace, setEditPlace] = useState("")
  const [editCategory, setEditCategory] = useState("")
  const [editImgUrl, setEditImgUrl] = useState("")
  const [editRemarks, setEditRemarks] = useState("")
  // 拾得日（JST の日付部分のみ、YYYY-MM-DD）。保存時は日付が変わった場合だけ
  // created_date として送り、サーバー側が JST の時刻を保ったまま日付を差し替える。
  const [editDate, setEditDate] = useState("")

  const [showReturnModal, setShowReturnModal] = useState(false)
  const [returnStep, setReturnStep] = useState<1 | 2 | 3>(1)
  const [returnName, setReturnName] = useState("")
  const [returnDate, setReturnDate] = useState("")
  const [returnRemarks] = useState("")
  const [isReturnCompleted] = useState(false)
  const [check1, setCheck1] = useState(false)
  const [check2, setCheck2] = useState(false)
  const [check3, setCheck3] = useState(false)
  const [returnLang, setReturnLang] = useState<ReturnLang>("ja")
  // 返却方法（郵送 / 手渡し）。既定は郵送。DB には保存しない UI 上の分岐のみ。
  // 郵送は同意チェック・署名（step2/3）を省略し、確認モーダルを1回挟んで
  // そのまま返却完了として登録する。
  const [returnMethod, setReturnMethod] = useState<"handover" | "postal">("postal")
  const [showPostalConfirm, setShowPostalConfirm] = useState(false)
  const [postalSubmitting, setPostalSubmitting] = useState(false)
  // step1 の本文にスクロール余地があるときだけ、下端のフェード＋▼ を表示
  const [showScrollHint, setShowScrollHint] = useState(false)
  const allChecked = check1 && check2 && check3

  const padRef = useRef<SignaturePadInstance | null>(null)
  const returnModalRef = useRef<HTMLDivElement>(null)
  const returnScrollRef = useRef<HTMLDivElement>(null)
  const [signatureDataURL, setSignatureDataURL] = useState<string | null>(null)
  const [signatureSaveConfirmed, setSignatureSaveConfirmed] = useState(false)

  // Lock body scroll whenever any modal is open (i.e. a product is selected).
  useEffect(() => {
    document.body.style.overflow = product ? "hidden" : ""
    return () => {
      document.body.style.overflow = ""
    }
  }, [product])

  // Reset all sub-modal state whenever the selected product changes/clears,
  // so each open starts clean.
  useEffect(() => {
    setCurrentImageIndex(0)
    setDetailImgRatio(null)
    setShowEditActionConfirm(false)
    setEditAction(null)
    setShowEditModal(false)
    setShowReturnModal(false)
    setReturnStep(1)
    setReturnName("")
    setReturnDate("")
    setCheck1(false)
    setCheck2(false)
    setCheck3(false)
    setReturnLang("ja")
    setReturnMethod("postal")
    setShowPostalConfirm(false)
    setPostalSubmitting(false)
    setSignatureDataURL(null)
    setSignatureSaveConfirmed(false)
  }, [product])

  // Reset the return modal's scroll position when its step changes.
  useEffect(() => {
    if (returnModalRef.current) returnModalRef.current.scrollTop = 0
  }, [returnStep])

  // 返却 step1 のスクロール本体：スクロールしない初期表示で、写真の下の
  // 3 つの入力欄（氏名・返却日・返却方法）が必ず全部見えるようにする。
  //   1) 収まらない分だけ写真を縮める（下限 120px）
  //   2) それでも収まる範囲で、初期表示の下端を「返却方法の下端」に揃える
  //      （ボタンはその下にスクロールで現れる。全部収まるなら何もしない）
  //   3) 極端に低い画面で 3 欄すら入らない場合は、完全に収まる最後の要素で切る
  // モーダルの min-height は縮められるよう解除し、step を離れたら全部戻す。
  useEffect(() => {
    if (!showReturnModal || returnStep !== 1) return
    const body = returnScrollRef.current
    if (!body) return

    const reset = () => {
      body.style.maxHeight = ""
      const modal = returnModalRef.current
      if (modal) modal.style.minHeight = ""
      const img = body.querySelector<HTMLElement>(`.${styles.returnModalImageBox}`)
      if (img) {
        img.style.width = ""
        img.style.height = ""
      }
    }

    const fit = () => {
      reset()
      if (body.scrollHeight <= body.clientHeight + 1) return

      const stepBody = body.firstElementChild as HTMLElement | null
      if (!stepBody) return
      const modal = returnModalRef.current
      const img = stepBody.querySelector<HTMLElement>(`.${styles.returnModalImageBox}`)
      const fields = stepBody.querySelector<HTMLElement>(`.${styles.returnFields}`)
      const padBottom = parseFloat(getComputedStyle(body).paddingBottom) || 0
      const limit = body.clientHeight - padBottom
      const bottomOf = (el: Element) =>
        el.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop

      // 1) 3 欄の下端が見える範囲を超えていたら、その分だけ写真を縮める
      if (fields && img) {
        const over = bottomOf(fields) - limit
        if (over > 0) {
          const cur = img.getBoundingClientRect().height
          const next = Math.max(120, Math.floor(cur - over))
          img.style.width = `${next}px`
          img.style.height = `${next}px`
        }
      }

      // 全部（ボタンまで）収まったなら、そのまま
      const last = stepBody.lastElementChild
      if (last && bottomOf(last) <= limit) return

      // 2) 3 欄が収まっているなら、初期表示の下端を返却方法の下端に揃える
      if (fields && bottomOf(fields) <= limit) {
        body.style.maxHeight = `${Math.ceil(bottomOf(fields) + padBottom)}px`
        if (modal) modal.style.minHeight = "auto"
        return
      }

      // 3) それでも入らない極小画面：完全に収まる最後の要素で切る
      const candidates: HTMLElement[] = []
      Array.from(stepBody.children).forEach((el) => {
        const h = el as HTMLElement
        if (h.classList.contains(styles.returnFields)) {
          Array.from(h.children).forEach((c) => candidates.push(c as HTMLElement))
        } else {
          candidates.push(h)
        }
      })
      let best = 0
      for (const el of candidates) {
        const b = bottomOf(el)
        if (b <= limit) best = Math.max(best, b)
      }
      if (best > 0) {
        body.style.maxHeight = `${Math.ceil(best + padBottom)}px`
        if (modal) modal.style.minHeight = "auto"
      }
    }

    // 最下部まで送ったら消す（4px の遊びで丸め誤差を吸収）
    const updateHint = () => {
      setShowScrollHint(body.scrollHeight - body.scrollTop - body.clientHeight > 4)
    }
    const fitAndHint = () => {
      fit()
      updateHint()
    }

    fitAndHint()
    window.addEventListener("resize", fitAndHint)
    body.addEventListener("scroll", updateHint, { passive: true })
    return () => {
      window.removeEventListener("resize", fitAndHint)
      body.removeEventListener("scroll", updateHint)
      reset()
      setShowScrollHint(false)
    }
  }, [showReturnModal, returnStep])

  // step1 の主ボタン：手渡しは step2（同意）へ、郵送は確認モーダルへ。
  const onReturnStep1Primary = () => {
    if (!returnName.trim() || !returnDate.trim()) {
      alert("氏名と日付を入力してください。")
      return
    }
    if (returnMethod === "postal") {
      setShowPostalConfirm(true)
      return
    }
    setReturnStep(2)
  }

  const clearSignature = () => {
    padRef.current?.clear()
    setSignatureDataURL(null)
  }

  const saveSignature = async () => {
    const dataURL = padRef.current?.toDataURL("image/png")
    if (!dataURL) {
      alert("署名がありません。")
      return
    }
    setSignatureDataURL(dataURL)
    try {
      const res = await authFetch(`/api/signatureSave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signatureData: dataURL, product_id: product?.id }),
      })
      if (!res.ok) throw new Error("署名保存に失敗しました")
      alert("署名を保存しました。")
      setSignatureSaveConfirmed(true)
    } catch (err) {
      setSignatureSaveConfirmed(false)
      if (isReauthCancelled(err)) return // 再ログインを取りやめ → 入力はそのまま
      console.error(err)
      alert("署名保存中にエラーが発生しました")
    }
  }

  // 返却登録の共通処理。手渡しは署名保存後（completeReturn）、郵送は確認
  // モーダルから直接呼ばれる。API は署名を要求しないので同じ呼び出しで済む。
  const submitReturn = async () => {
    if (!product) return
    try {
      const res = await authFetch(`/api/returnRequest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: product.id,
          applicant: returnName,
          return_at: returnDate,
          remarks: returnRemarks,
        }),
      })
      if (!res.ok) throw new Error("返却処理に失敗しました")
      onClose()
      // Refresh the list via SWR (like the edit/delete paths) instead of a full
      // window.location.reload() — no re-download of the bundle/images, just the
      // changed rows.
      await onMutated()
      alert("返却処理が完了しました")
    } catch (err) {
      if (isReauthCancelled(err)) return // 再ログインを取りやめ → 入力はそのまま
      console.error(err)
      alert("エラーが発生しました")
    }
  }

  const completeReturn = async () => {
    if (!signatureDataURL) {
      alert("署名を保存してください。")
      return
    }
    await submitReturn()
  }

  if (!product) return null

  return (
    <>
      {!showReturnModal && !showEditModal && (
        <div className={styles.modalOverlay} onClick={onClose}>
          <div
            className={`${styles.modal} ${styles.detailModal}${
              // 縦長（3:4）写真で枠が高くなるときは、1024px 以上で文字を一段階大きく
              // する（CSS 側のメディアクエリで幅を判定）。
              detailImgRatio !== null && detailImgRatio < 0.95 ? ` ${styles.detailTallPhoto}` : ""
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeaderBar}>
              <button
                type="button"
                className={styles.closeButton}
                onClick={onClose}
                aria-label="閉じる"
              >
                ×
              </button>
            </div>

            <div className={styles.modalScrollBody}>
              <div className={styles.modalContent}>
                <div className={styles.modalImageContainer}>
                  {/* Arrows are absolutely positioned against the CONTAINER's
                      side margins (not the photo), so they sit beside the photo
                      without covering it — and being out of flow, they never
                      shrink the photo box either (one-photo and two-photo
                      items render the photo at the exact same size). */}
                  <div
                    className={styles.modalImageBox}
                    style={detailImgRatio ? { aspectRatio: String(detailImgRatio) } : undefined}
                  >
                    <Image
                      src={(() => {
                        const filename = currentImageIndex === 0 ? product.img_url : product.add_img_url
                        const signed = currentImageIndex === 0 ? product.signed_img_url : product.signed_add_img_url
                        if (filename === "sample_pic") return "/sample.png"
                        return signed ?? "/sample.png"
                      })()}
                      alt={currentImageIndex === 0 ? "Product Image" : "Additional Product Image"}
                      fill
                      sizes="(max-width: 767px) 90vw, 40vw"
                      className={styles.modalImage}
                      onLoad={(e) => {
                        const img = e.currentTarget
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          setDetailImgRatio(img.naturalWidth / img.naturalHeight)
                        }
                      }}
                      priority
                      unoptimized
                    />
                  </div>
                  {product.add_img_url && (
                    <>
                      <button
                        className={`${styles.imageNavButton} ${styles.imageNavPrev}`}
                        onClick={() => setCurrentImageIndex((prev) => (prev === 0 ? 1 : 0))}
                        aria-label="前の画像"
                      >
                        ❮
                      </button>
                      <button
                        className={`${styles.imageNavButton} ${styles.imageNavNext}`}
                        onClick={() => setCurrentImageIndex((prev) => (prev === 0 ? 1 : 0))}
                        aria-label="次の画像"
                      >
                        ❯
                      </button>
                    </>
                  )}
                </div>

                <div className={styles.modalDetails}>
                  <h2 className={styles.modalTitle}>{product.name}</h2>
                  <div className={styles.modalInfo}>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>管理番号：</span>
                      {product.management_no || "—"}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>ブランド：</span>
                      {product.brand}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>色：</span>
                      {product.color}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>特徴：</span>
                      {product.feature}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>場所：</span>
                      {product.place}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>カテゴリー：</span>
                      {product.category}
                    </div>
                    <div className={styles.modalInfoItem}>
                      <span className={styles.modalLabel}>登録日：</span>
                      {new Date(product.created_at).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })}
                    </div>
                    {product.remarks && (
                      <div className={styles.modalInfoItem}>
                        <span className={styles.modalLabel}>備考：</span>
                        {product.remarks}
                      </div>
                    )}
                  </div>

                  {isTrashed(product) ? (
                    <p className={styles.trashedNotice}>
                      この商品はゴミ箱に移動済みのため、編集できません。
                    </p>
                  ) : isReturned(product) ? (
                    <p className={styles.alreadyReturned}>
                      {product.return_at ? new Date(product.return_at).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }) : ""}
                      に返却完了されています。
                    </p>
                  ) : (
                    <div className={styles.detailButtons}>
                      <button
                        className={styles.modalButton}
                        onClick={() => {
                          setShowReturnModal(true)
                          setReturnStep(1)
                        }}
                      >
                        返却処理
                      </button>
                      <button
                        className={`${styles.modalButton} ${styles.modalButtonSecondary}`}
                        onClick={() => {
                          setEditName(product.name || "")
                          setEditBrand(product.brand || "")
                          setEditColor(product.color || "")
                          setEditFeature(product.feature || "")
                          setEditPlace(product.place || "")
                          setEditCategory(product.category || "")
                          setEditImgUrl(product.img_url || "")
                          setEditRemarks(product.remarks || "")
                          setEditDate(jstDateIso(product.created_at))
                          setShowEditModal(true)
                        }}
                      >
                        内容編集
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showEditModal && (
        <div className={styles.modalOverlay} onClick={() => setShowEditModal(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <button className={styles.closeButton} onClick={() => setShowEditModal(false)}>×</button>
            <h3 style={{ fontWeight: 700, fontSize: "18px", margin: "0 0 14px" }}>内容編集</h3>
            <div className={styles.editForm}>
              <div className={styles.editField}>
                <label>名称</label>
                <input className={styles.editInput} placeholder="名称を入力" type="text" value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div className={styles.editField}>
                <label>ブランド</label>
                <input className={styles.editInput} placeholder="ブランドを入力" type="text" value={editBrand} onChange={(e) => setEditBrand(e.target.value)} />
              </div>
              <div className={styles.editField}>
                <label>色</label>
                <input className={styles.editInput} placeholder="色を入力" type="text" value={editColor} onChange={(e) => setEditColor(e.target.value)} />
              </div>
              <div className={styles.editField}>
                <label>特徴</label>
                <input className={styles.editInput} placeholder="特徴を入力" type="text" value={editFeature} onChange={(e) => setEditFeature(e.target.value)} />
              </div>
              <div className={styles.editField}>
                <label>場所</label>
                <input className={styles.editInput} placeholder="場所を入力" type="text" value={editPlace} onChange={(e) => setEditPlace(e.target.value)} />
              </div>
              <div className={styles.editField}>
                <label>カテゴリー</label>
                <select className={styles.editInput} value={editCategory} onChange={(e) => setEditCategory(e.target.value)} aria-label="カテゴリー選択">
                  <option value="">選択してください</option>
                  <option value="モバイル機器">モバイル機器</option>
                  <option value="周辺機器">周辺機器</option>
                  <option value="時計">時計</option>
                  <option value="文具">文具</option>
                  <option value="書籍・書類">書籍・書類</option>
                  <option value="衣類・靴下">衣類・靴下</option>
                  <option value="イヤホン">イヤホン</option>
                  <option value="日用品・雑貨">日用品・雑貨</option>
                  <option value="飲食物">飲食物</option>
                  <option value="貴重品">貴重品</option>
                </select>
              </div>
              {/* 拾得日：タップでカレンダーを開いて選択（返却日と同じピッカー）。
                  時刻は元の値を保ったまま日付だけ差し替えて保存される。 */}
              <div className={styles.editField}>
                <label>拾得日</label>
                <ReturnDatePicker
                  label="拾得日"
                  showLabel={false}
                  value={editDate}
                  onChange={setEditDate}
                  triggerClassName={styles.editDateTrigger}
                />
              </div>
              <div className={styles.editField}>
                <label>備考</label>
                <textarea className={styles.editInput} placeholder="例）傷あり、バッテリー残量70% など" value={editRemarks} onChange={(e) => setEditRemarks(e.target.value)} rows={3} style={{ width: "100%" }} />
              </div>
            </div>
            <div className={styles.modalButtons}>
              <button
                className={styles.modalButton}
                onClick={() => {
                  setEditAction("edit")
                  setShowEditActionConfirm(true)
                }}
                style={{ backgroundColor: "#dc3545" }}
              >
                編集反映
              </button>
              <button
                className={styles.modalButton}
                onClick={() => {
                  setEditAction("delete")
                  setShowEditActionConfirm(true)
                }}
                style={{ backgroundColor: "#dc3545" }}
              >
                ゴミ箱に移動
              </button>
              <button
                className={styles.modalButton}
                onClick={() => setShowEditModal(false)}
                style={{ backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditActionConfirm && (
        <div className={`${styles.modalOverlay} ${styles.confirmOverlay}`} onClick={() => setShowEditActionConfirm(false)}>
          <div
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "420px", padding: "52px 28px 26px" }}
          >
            <button className={styles.closeButton} onClick={() => setShowEditActionConfirm(false)}>×</button>
            <h3 style={{ margin: "0 0 22px", textAlign: "center", fontSize: "15px", fontWeight: 600, lineHeight: 1.5 }}>
              {editAction === "edit" ? "内容を更新してもよろしいですか？" : "この商品をゴミ箱に移動してもよろしいですか？"}
            </h3>
            <div className={styles.modalButtons} style={{ gap: "10px" }}>
              <button
                className={styles.modalButton}
                style={{ flex: 1, backgroundColor: editAction === "delete" ? "#dc3545" : "#e95c66", color: "#fff" }}
                onClick={async () => {
                  try {
                    if (editAction === "edit") {
                      const res = await authFetch("/api/productUpdate", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: product?.id,
                          name: editName,
                          brand: editBrand,
                          color: editColor,
                          feature: editFeature,
                          place: editPlace,
                          category: editCategory,
                          img_url: editImgUrl,
                          remarks: editRemarks,
                          // 拾得日を変更した場合だけ送る（未変更なら created_at は
                          // 触らず、秒以下の精度や並び順もそのまま保たれる）
                          ...(product && editDate && editDate !== jstDateIso(product.created_at)
                            ? { created_date: editDate }
                            : {}),
                        }),
                      })
                      if (!res.ok) {
                        const j = await res.json()
                        throw new Error(j.error || "更新に失敗しました")
                      }
                      alert("更新しました")
                    } else if (editAction === "delete") {
                      const res = await authFetch("/api/productDelete", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: product?.id }),
                      })
                      if (!res.ok) {
                        const j = await res.json()
                        throw new Error(j.error || "ゴミ箱への移動に失敗しました")
                      }
                      alert("ゴミ箱に移動しました")
                    }
                    setShowEditActionConfirm(false)
                    setShowEditModal(false)
                    onClose()
                    await onMutated()
                  } catch (e) {
                    if (isReauthCancelled(e)) return // 再ログインを取りやめ → 編集内容はそのまま
                    console.error(e)
                    alert(e instanceof Error ? e.message : "エラーが発生しました")
                  }
                }}
              >
                {editAction === "edit" ? "はい" : "移動"}
              </button>
              <button
                className={styles.modalButton}
                style={{ flex: 1, backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                onClick={() => setShowEditActionConfirm(false)}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {showReturnModal && (
        <div className={`${styles.modalOverlay} ${styles.returnOverlay}`} onClick={onClose}>
          <div
            ref={returnModalRef}
            className={`${styles.modal} ${styles.returnModal}${returnStep === 1 ? ` ${styles.returnModalScroll}` : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* step1 だけ：上部の閉じるバーを固定し、その下を独立してスクロール
                させる（詳細モーダルと同じ構造）。 */}
            {returnStep !== 1 && (
              <button className={styles.closeButton} onClick={onClose}>
                ×
              </button>
            )}

            {returnStep === 1 ? (
              <>
                <div className={styles.returnHeaderBar}>
                  <button className={styles.closeButton} onClick={onClose} aria-label="閉じる">
                    ×
                  </button>
                </div>
                <div className={styles.returnScrollBody} ref={returnScrollRef}>
                  <div key="step-1" className={styles.returnStepBody}>
                    <div className={styles.returnModalImageBox}>
                      <Image
                        src={product.img_url === "sample_pic" ? "/sample.png" : (product.signed_img_url ?? "/sample.png")}
                        alt="Product Image"
                        fill
                        sizes="200px"
                        className={styles.modalImage}
                        priority
                        unoptimized
                      />
                    </div>
                    <p className={styles.returnModalText}>
                      <strong>管理番号:</strong> {product.management_no || "—"}
                    </p>
                    <p className={styles.returnModalText}>
                      <strong>名称:</strong> {product.name}
                    </p>
                    <p className={styles.returnModalText}>
                      <strong>場所:</strong> {product.place}
                    </p>
                    <div className={styles.returnFields}>
                      <label className={styles.returnField}>
                        <span className={styles.returnFieldLabel}>氏名</span>
                        <input
                          type="text"
                          className={styles.returnInput}
                          placeholder="スタッフ氏名"
                          title="スタッフ氏名を入力"
                          value={returnName}
                          onChange={(e) => setReturnName(e.target.value)}
                        />
                      </label>
                      <ReturnDatePicker value={returnDate} onChange={setReturnDate} />
                      {/* 返却方法スイッチ：押すとつまみが反対側へスライドして切り替わる。
                          左＝郵送（既定）／右＝手渡し。DB には保存しない。 */}
                      <div className={styles.returnField} style={{ cursor: "default" }}>
                        <span className={styles.returnFieldLabel}>返却方法</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={returnMethod === "handover"}
                          aria-label="返却方法（郵送／手渡し）"
                          className={styles.methodSwitch}
                          onClick={() =>
                            setReturnMethod((m) => (m === "handover" ? "postal" : "handover"))
                          }
                        >
                          <span
                            className={styles.methodThumb}
                            style={{ transform: returnMethod === "handover" ? "translateX(100%)" : "translateX(0)" }}
                            aria-hidden="true"
                          />
                          <span
                            className={`${styles.methodOption}${returnMethod === "postal" ? ` ${styles.methodOptionActive}` : ""}`}
                          >
                            郵送返却
                          </span>
                          <span
                            className={`${styles.methodOption}${returnMethod === "handover" ? ` ${styles.methodOptionActive}` : ""}`}
                          >
                            手渡し返却
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className={styles.modalButtons}>
                      <button className={styles.modalButton} onClick={onReturnStep1Primary}>
                        {returnMethod === "postal" ? "登録する" : "次へ"}
                      </button>
                      <button
                        className={styles.modalButton}
                        onClick={onClose}
                        style={{ backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                      >
                        閉じる
                      </button>
                    </div>
                  </div>
                </div>
                {/* スクロールヒント：フェード＋▼。押すと最下部（ボタン）まで送る。 */}
                <div
                  className={`${styles.scrollHint}${showScrollHint ? "" : ` ${styles.scrollHintHidden}`}`}
                  aria-hidden={!showScrollHint}
                >
                  <button
                    type="button"
                    className={styles.scrollHintBtn}
                    aria-label="下へスクロール"
                    tabIndex={showScrollHint ? 0 : -1}
                    onClick={() => {
                      const b = returnScrollRef.current
                      if (b) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" })
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </div>
              </>
            ) : returnStep === 2 ? (
              <div key="step-2" className={styles.returnStepBody}>
                <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", paddingTop: "10px" }}>
                  <div style={{ display: "flex", gap: 6, marginBottom: 14, justifyContent: "center", flexWrap: "wrap" }}>
                    {RETURN_LANG_OPTIONS.map(({ code, label }) => {
                      const active = returnLang === code
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setReturnLang(code)}
                          style={{
                            padding: "5px 12px",
                            fontSize: 12,
                            borderRadius: 14,
                            border: `1px solid ${active ? "#e95c66" : "#ddd"}`,
                            background: active ? "#e95c66" : "#fff",
                            color: active ? "#fff" : "#666",
                            cursor: "pointer",
                            fontWeight: active ? 600 : 400,
                            transition: "all 0.15s ease",
                          }}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                  <p style={{ fontWeight: 700, fontSize: 17, marginBottom: 16, color: "#333" }}>
                    {RETURN_TEXTS[returnLang].title}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 14, textAlign: "left" }}>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", lineHeight: 1.5 }}>
                      <input
                        type="checkbox"
                        checked={check1}
                        onChange={(e) => setCheck1(e.target.checked)}
                        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0, accentColor: "#e95c66", cursor: "pointer" }}
                      />
                      <span>{RETURN_TEXTS[returnLang].check1}</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", lineHeight: 1.5 }}>
                      <input
                        type="checkbox"
                        checked={check2}
                        onChange={(e) => setCheck2(e.target.checked)}
                        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0, accentColor: "#e95c66", cursor: "pointer" }}
                      />
                      <span>{RETURN_TEXTS[returnLang].check2}</span>
                    </label>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", lineHeight: 1.5 }}>
                      <input
                        type="checkbox"
                        checked={check3}
                        onChange={(e) => setCheck3(e.target.checked)}
                        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0, accentColor: "#e95c66", cursor: "pointer" }}
                      />
                      <span>{RETURN_TEXTS[returnLang].check3}</span>
                    </label>
                  </div>
                  <p style={{ marginTop: 18, fontSize: 13, color: "#666", textAlign: "left" }}>
                    {RETURN_TEXTS[returnLang].footer}
                  </p>
                </div>
                <div className={styles.modalButtons}>
                  <button
                    className={styles.modalButton}
                    onClick={() => setReturnStep(3)}
                    disabled={!allChecked}
                    style={{
                      opacity: allChecked ? 1 : 0.4,
                      cursor: allChecked ? "pointer" : "not-allowed",
                    }}
                  >
                    {RETURN_TEXTS[returnLang].next}
                  </button>
                  <button
                    className={styles.modalButton}
                    onClick={() => {
                      setReturnStep(1)
                      setCheck1(false)
                      setCheck2(false)
                      setCheck3(false)
                    }}
                    style={{ backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                  >
                    {RETURN_TEXTS[returnLang].back}
                  </button>
                </div>
              </div>
            ) : returnStep === 3 ? (
              <div key="step-3" className={styles.returnStepBody}>
                <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", paddingTop: "10px" }}>
                  <p style={{ fontSize: 14, color: "#555", marginBottom: 10, textAlign: "center", fontWeight: 500 }}>
                    {RETURN_TEXTS[returnLang].signPrompt}
                  </p>
                  <div className={styles.signatureWrapper}>
                    <SignaturePad
                      padRef={padRef}
                      canvasProps={{
                        className: styles.signatureCanvas,
                        style: { width: "100%", height: "180px" },
                        title: "署名をここに描いてください",
                      }}
                    />
                  </div>

                  <div className={styles.modalButtons} style={{ marginTop: 10 }}>
                    <button
                      className={styles.modalButton}
                      onClick={clearSignature}
                      style={{ backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                    >
                      Clear
                    </button>
                    <button className={styles.modalButton} onClick={saveSignature}>
                      署名保存
                    </button>
                  </div>

                  {signatureDataURL && (
                    <img
                      src={signatureDataURL}
                      alt="signature preview"
                      style={{ marginTop: 10, border: "1px solid #ccc", width: 200 }}
                    />
                  )}

                  <div className={styles.modalButtons} style={{ marginTop: 10 }}>
                    <button
                      className={styles.modalButton}
                      onClick={completeReturn}
                      disabled={!signatureSaveConfirmed}
                      style={{
                        opacity: signatureSaveConfirmed ? 1 : 0.5,
                        cursor: signatureSaveConfirmed ? "pointer" : "not-allowed",
                      }}
                    >
                      返却完了
                    </button>
                    <button
                      className={styles.modalButton}
                      onClick={onClose}
                      style={{ backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                    >
                      閉じる
                    </button>
                  </div>

                  {isReturnCompleted && (
                    <p className={styles.returnCompletedLabel}>
                      返却が完了しました。
                    </p>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* 郵送返却の最終確認。返却モーダルより後に描画して前面に重ねる。 */}
      {showPostalConfirm && (
        <div
          className={`${styles.modalOverlay} ${styles.confirmOverlay}`}
          onClick={() => !postalSubmitting && setShowPostalConfirm(false)}
        >
          <div
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "420px", padding: "52px 28px 26px" }}
          >
            <button className={styles.closeButton} onClick={() => setShowPostalConfirm(false)}>×</button>
            <h3 style={{ margin: "0 0 8px", textAlign: "center", fontSize: "15px", fontWeight: 600, lineHeight: 1.5 }}>
              郵送返却として登録してもよろしいですか？
            </h3>
            <p style={{ margin: "0 0 22px", textAlign: "center", fontSize: "13px", color: "#777", lineHeight: 1.6 }}>
              同意確認と署名は省略され、このまま返却完了として登録されます。
            </p>
            <div className={styles.modalButtons} style={{ gap: "10px" }}>
              <button
                className={styles.modalButton}
                style={{ flex: 1 }}
                disabled={postalSubmitting}
                onClick={async () => {
                  if (postalSubmitting) return
                  setPostalSubmitting(true)
                  try {
                    await submitReturn()
                  } finally {
                    setPostalSubmitting(false)
                    setShowPostalConfirm(false)
                  }
                }}
              >
                {postalSubmitting ? "登録中..." : "はい"}
              </button>
              <button
                className={styles.modalButton}
                style={{ flex: 1, backgroundColor: "#fff", color: "#e95c66", border: "1px solid #e95c66" }}
                onClick={() => setShowPostalConfirm(false)}
                disabled={postalSubmitting}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
