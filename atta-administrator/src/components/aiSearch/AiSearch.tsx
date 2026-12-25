"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import useSWR from "swr";
import ProductModals, { Product } from "@/components/productModals/productModals";
import styles from "./aiSearch.module.css";

type AiResult = {
  status: "found" | "candidates" | "none";
  message: string;
  matchIds: number[];
};

type ChatMsg =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "ai"; text: string; items: Product[] };

// One session allows this many questions; after that the input is disabled and
// the user starts a fresh session (back to the initial search mode).
const MAX_QUESTIONS = 5;

const fetcher = (url: string) =>
  fetch(url, { credentials: "same-origin" }).then((r) => r.json());

// Only text fields go to the LLM. Personal info stays out: the applicant's NAME
// and 備考 are never sent. return_at (a timestamp, not personally identifying) IS
// sent so the AI can answer "already returned / still stored" queries; the server
// reformats it to JST. rights_claim / return_at are attached ONLY when present.
const trimForLlm = (p: Product) => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  color: p.color,
  feature: p.feature,
  place: p.place,
  category: p.category,
  created_at: p.created_at,
  management_no: p.management_no,
  ...(p.rights_claim ? { rights_claim: true } : {}),
  ...(p.return_at ? { return_at: p.return_at } : {}),
});

// Wait until matched items' photos are loaded so the result appears complete,
// with a hard cap so a slow image can't hang the answer forever.
function preloadImages(urls: (string | null | undefined)[]): Promise<void> {
  const valid = urls.filter((u): u is string => !!u);
  if (valid.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let done = 0;
    const timer = setTimeout(resolve, 8000);
    const finish = () => {
      done += 1;
      if (done >= valid.length) {
        clearTimeout(timer);
        resolve();
      }
    };
    valid.forEach((u) => {
      const img = new window.Image();
      img.onload = finish;
      img.onerror = finish;
      img.src = u;
    });
  });
}

// All dates are shown in Japan time (JST) — created_at is stored as UTC.
// Formatter is built once at module scope, not per result card per render.
const AI_DATE_FMT = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Tokyo",
});
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return AI_DATE_FMT.format(d);
};

export default function AiSearch({
  onExit,
  onActiveChange,
}: {
  onExit: () => void;
  // Reports whether a conversation is active so the page can switch between the
  // initial hero layout and the full-screen chat layout (without remounting us).
  onActiveChange?: (active: boolean) => void;
}) {
  // Candidate pool (last 45 days) — browser-cached under its OWN SWR key,
  // separate from the list page's cache.
  const { data, mutate } = useSWR<{ candidates: Product[]; count: number }>(
    "/api/aiCandidates",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 180000 }
  );
  const fullCandidates = data?.candidates;

  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  // null = search the full pool; otherwise narrow within this set (refine).
  const [workingSet, setWorkingSet] = useState<Product[] | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);

  const idRef = useRef(0);
  const nextId = () => (idRef.current += 1);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Conversation is "active" once the first query is sent — the layout then
  // switches from the hero (initial) to full-screen chat (input docked bottom).
  const hasChat = messages.length > 0 || thinking;

  // 5-question session cap. Once reached, the input grays out and only
  // "新しいセッションを開始" (reset to the initial mode) is offered.
  const questionCount = messages.reduce(
    (n, m) => (m.role === "user" ? n + 1 : n),
    0
  );
  const limitReached = questionCount >= MAX_QUESTIONS;

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  // Auto-grow the textarea height with its content (width stays fixed by the
  // layout). Cap the height, then it scrolls internally beyond that.
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const ensureCandidates = useCallback(async (): Promise<Product[]> => {
    if (fullCandidates) return fullCandidates;
    const res = await fetch("/api/aiCandidates", { credentials: "same-origin" });
    const json = await res.json();
    return (json.candidates ?? []) as Product[];
  }, [fullCandidates]);

  const send = useCallback(async () => {
    const q = input.trim();
    if (!q || thinking || limitReached) return;
    // Prior turns (text only — no result cards) go along so the model can
    // follow the conversation. Capped at 5 Q&A per session, so this stays tiny.
    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setInput("");
    onActiveChange?.(true); // switch to chat layout in the same batch as the message
    setMessages((m) => [...m, { id: nextId(), role: "user", text: q }]);
    setThinking(true);
    try {
      // Always search the FULL pool so a fresh query ("全部" / "7月の" / "上を無視して")
      // can reach anything. Refine ("その中で") still works: we pass the previous
      // result ids as context and let the model decide whether to narrow.
      const pool = await ensureCandidates();
      const previousIds = workingSet ? workingSet.map((p) => p.id) : [];
      const res = await fetch("/api/aiSearch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ query: q, candidates: pool.map(trimForLlm), history, previousIds }),
      });
      if (!res.ok) throw new Error();
      const result = (await res.json()) as AiResult;
      const items = (result.matchIds ?? [])
        .map((mid) => pool.find((c) => c.id === mid))
        .filter((x): x is Product => !!x);
      // Only reveal the answer once the photos are in (no broken/blank images).
      await preloadImages(items.map((i) => i.signed_img_url));
      setMessages((m) => [...m, { id: nextId(), role: "ai", text: result.message, items }]);
      // Remember the last results so the next turn can pass them as refine context
      // ("その中で…"). The pool itself is always the full set (see above).
      setWorkingSet(items.length > 0 ? items : null);
    } catch {
      setMessages((m) => [
        ...m,
        { id: nextId(), role: "ai", text: "検索に失敗しました。もう一度お試しください。", items: [] },
      ]);
    } finally {
      setThinking(false);
    }
  }, [input, thinking, limitReached, messages, workingSet, ensureCandidates, onActiveChange]);

  // Single session: "会話を終了" / "新しいセッションを開始" wipes the chat and
  // returns to the initial state (a fresh 5-question budget).
  const endConversation = () => {
    setMessages([]);
    setWorkingSet(null);
    setInput("");
    onActiveChange?.(false);
  };

  const inputBar = (
    <div className={`${styles.bar}${limitReached ? ` ${styles.barDisabled}` : ""}`}>
      <textarea
        ref={taRef}
        className={styles.input}
        value={input}
        rows={1}
        onChange={(e) => setInput(e.target.value.slice(0, 300))}
        onKeyDown={(e) => {
          // Enter = 送信 / Shift+Enter = 改行（IME変換中の Enter は無視）。
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        placeholder={
          limitReached
            ? "質問回数の上限（5回）に達しました"
            : "探している物を入力（例：黒い革の財布）"
        }
        maxLength={300}
        disabled={thinking || limitReached}
      />
      {input.length > 0 && (
        <span className={styles.counter}>{input.length}/300</span>
      )}
      <button
        type="button"
        className={styles.sendBtn}
        onClick={send}
        disabled={thinking || !input.trim() || limitReached}
        aria-label="検索"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );

  const backBtn = (
    <button
      type="button"
      className={styles.modeBtn}
      onClick={onExit}
      aria-label="条件検索に戻る"
      title="条件検索に戻る"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 9a8 8 0 0 1 13.7-3.6L20 8" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 15a8 8 0 0 1-13.7 3.6L4 16" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 4v4h-4M4 20v-4h4" />
      </svg>
      <span className={styles.modeBtnLabel}>条件検索</span>
    </button>
  );

  // Before the first search: the compact row (back pill + input) that lives
  // inside the page's hero. After a search: full-screen LLM-style chat.
  if (!hasChat) {
    return (
      <div className={styles.root}>
        <div className={styles.barRow}>
          {backBtn}
          {inputBar}
        </div>
        <ProductModals product={selected} onClose={() => setSelected(null)} onMutated={() => mutate()} />
      </div>
    );
  }

  return (
    <div className={styles.root}>
      {/* Top bar stays put. Once chatting, only "end conversation" is offered
          (the 条件検索 switch is hidden until the conversation is ended). */}
      <div className={styles.topBar}>
        <div className={styles.topBarRight}>
          <span className={styles.turnTag}>
            質問 {Math.min(questionCount, MAX_QUESTIONS)}/{MAX_QUESTIONS}
          </span>
          <button type="button" className={styles.endBtn} onClick={endConversation}>
            会話を終了
          </button>
        </div>
      </div>

      <div className={styles.thread}>
        <div className={styles.threadInner}>
          {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className={styles.userMsg}>
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className={styles.aiMsg}>
                    <div className={styles.aiText}>{m.text}</div>
                    {m.items.length > 0 && (
                      <div className={styles.cards}>
                        {m.items.map((it) => {
                          // 一覧と同じ判定: 申請者と返却日時が揃っていれば返却完了。
                          const returned = Boolean(
                            (it.applicant ?? "").trim() && (it.return_at ?? "").trim()
                          );
                          return (
                          <button
                            type="button"
                            key={it.id}
                            className={`${styles.card}${returned ? ` ${styles.cardReturned}` : ""}`}
                            onClick={() => setSelected(it)}
                          >
                            <div className={styles.cardImg}>
                              <Image
                                src={it.signed_img_url ?? "/sample.png"}
                                alt=""
                                width={120}
                                height={120}
                                unoptimized
                                className={styles.cardImgEl}
                              />
                            </div>
                            <div className={styles.cardInfo}>
                              {returned && <span className={styles.cardBadge}>返却完了</span>}
                              <div className={styles.cardMgmt}>{it.management_no || "—"}</div>
                              <div className={styles.cardName}>{it.name}</div>
                              <div className={styles.cardMeta}>{it.place}</div>
                              <div className={styles.cardMeta}>{fmtDate(it.created_at)}</div>
                            </div>
                          </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )
              )}

              {thinking && (
                <div className={styles.aiMsg}>
                  <div className={styles.thinking}>
                    <span className={styles.thinkingIcon}>🔎</span>
                    <span className={styles.dots}>
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                </div>
              )}
              <div ref={threadEndRef} />
            </div>
          </div>

      <div className={styles.inputDock}>
        {limitReached && !thinking && (
          <div className={styles.limitRow}>
            <span className={styles.limitNote}>
              質問回数の上限（{MAX_QUESTIONS}回）に達しました。
            </span>
            <button
              type="button"
              className={styles.newSessionBtn}
              onClick={endConversation}
            >
              新しいセッションを開始
            </button>
          </div>
        )}
        <div className={styles.inputInner}>{inputBar}</div>
      </div>

      <ProductModals product={selected} onClose={() => setSelected(null)} onMutated={() => mutate()} />
    </div>
  );
}
