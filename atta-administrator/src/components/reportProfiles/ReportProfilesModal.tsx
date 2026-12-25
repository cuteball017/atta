"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./reportProfiles.module.css";

export interface ReportProfile {
  id: string;
  name: string;
  address: string;
  phone: string;
  police_station: string;
  is_default: boolean;
  created_at: string;
}

interface FormState {
  name: string;
  address: string;
  phone: string;
  police_station: string;
}

const EMPTY_FORM: FormState = { name: "", address: "", phone: "", police_station: "" };

// 出力情報（提出書 PDF に自動入力する 氏名・住所・電話・提出先警察署）の
// 一覧 / 追加 / 編集 / 削除 / 「使用中」切替を行う管理者向けモーダル。
export default function ReportProfilesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [profiles, setProfiles] = useState<ReportProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // mode: 一覧 or フォーム（追加/編集）
  const [mode, setMode] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reportProfiles", { credentials: "same-origin" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setProfiles(data.profiles ?? []);
    } catch {
      setError("情報の取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  // モーダルを開くたびに最新を読み込み、状態をリセット。
  useEffect(() => {
    if (!open) return;
    setMode("list");
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDeletingId(null);
    load();
  }, [open, load]);

  // Esc で閉じる（フォーム中は一覧へ戻す）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (mode === "form") setMode("list");
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, mode, onClose]);

  if (!open) return null;

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setMode("form");
  };

  const openEdit = (p: ReportProfile) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      address: p.address,
      phone: p.phone,
      police_station: p.police_station,
    });
    setMode("form");
  };

  const handleSave = async () => {
    if (saving) return;
    if (!form.name.trim() || !form.address.trim() || !form.phone.trim() || !form.police_station.trim()) {
      setError("すべての項目を入力してください");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = editingId ? `/api/reportProfiles/${editingId}` : "/api/reportProfiles";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: form.name,
          address: form.address,
          phone: form.phone,
          police_station: form.police_station,
        }),
      });
      if (!res.ok) throw new Error();
      await load();
      setMode("list");
    } catch {
      setError("保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/reportProfiles/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      setError("削除に失敗しました");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSetDefault = async (id: string) => {
    setError(null);
    // 楽観的更新
    setProfiles((prev) => prev.map((p) => ({ ...p, is_default: p.id === id })));
    try {
      const res = await fetch(`/api/reportProfiles/${id}/default`, {
        method: "POST",
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error();
    } catch {
      setError("設定に失敗しました");
      load();
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose} role="dialog" aria-modal="true" aria-label="出力情報の登録">
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>
            {mode === "form" ? (editingId ? "情報を編集" : "情報を追加") : "出力情報の登録"}
          </h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="閉じる">
            ×
          </button>
        </div>

        {error && <div className={styles.error}>{error}</div>}

        {mode === "list" ? (
          <>
            <p className={styles.hint}>
              提出書 PDF に自動入力される情報です。「使用中」の情報が PDF に反映されます。
            </p>

            <div className={styles.list}>
              {loading ? (
                <div className={styles.empty}>読み込み中...</div>
              ) : profiles.length === 0 ? (
                <div className={styles.empty}>登録された情報がありません</div>
              ) : (
                profiles.map((p) => (
                  <div key={p.id} className={`${styles.card}${p.is_default ? ` ${styles.cardActive}` : ""}`}>
                    <div className={styles.cardMain}>
                      <div className={styles.cardName}>
                        {p.name}
                        {p.is_default && <span className={styles.badge}>使用中</span>}
                      </div>
                      <div className={styles.cardRow}>{p.police_station}</div>
                      <div className={styles.cardRowSub}>{p.address}</div>
                      <div className={styles.cardRowSub}>{p.phone}</div>
                    </div>
                    <div className={styles.cardActions}>
                      {!p.is_default && (
                        <button
                          type="button"
                          className={styles.useBtn}
                          onClick={() => handleSetDefault(p.id)}
                        >
                          使う
                        </button>
                      )}
                      <button type="button" className={styles.editBtn} onClick={() => openEdit(p)}>
                        編集
                      </button>
                      <button
                        type="button"
                        className={styles.deleteBtn}
                        onClick={() => handleDelete(p.id)}
                        disabled={deletingId === p.id}
                      >
                        {deletingId === p.id ? "..." : "削除"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button type="button" className={styles.addBtn} onClick={openAdd}>
              ＋ 情報を追加
            </button>
          </>
        ) : (
          <div className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>氏名又は名称</span>
              <input
                className={styles.input}
                value={form.name}
                placeholder="例: 株式会社〇〇 〇〇店"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>住所又は所在地</span>
              <input
                className={styles.input}
                value={form.address}
                placeholder="例: 大阪府大阪市〇〇区〇〇町1-2-3"
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>電話番号その他の連絡先</span>
              <input
                className={styles.input}
                value={form.phone}
                placeholder="例: 06-XXXX-XXXX"
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>提出先警察署</span>
              <input
                className={styles.input}
                value={form.police_station}
                placeholder="例: 大阪府茨木"
                onChange={(e) => setForm((f) => ({ ...f, police_station: e.target.value }))}
              />
              <span className={styles.fieldHint}>末尾に「警察署長　殿」が自動で付きます</span>
            </label>

            <div className={styles.formActions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => setMode("list")}
                disabled={saving}
              >
                キャンセル
              </button>
              <button type="button" className={styles.saveBtn} onClick={handleSave} disabled={saving}>
                {saving ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
