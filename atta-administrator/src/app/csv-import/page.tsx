"use client";

import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./index.module.css";
import { ITEM_CATEGORIES } from "@/constants/itemCategories";
import {
  CSV_COLUMNS,
  CSV_MAX_ROWS,
  MAX_REMARKS_LEN,
  MAX_TEXT_LEN,
  findColumnKey,
  foundDateErrorMessage,
  matchCategory,
  normalizeCell,
  nowJstIso,
  parseFoundDate,
  parseRights,
  todayJstStr,
  type CsvColumnKey,
} from "@/utils/csvImport";
import { decodeCsvFile, parseCsv } from "@/utils/csvParse";
import { isXlsxFile, parseXlsxFile } from "@/utils/xlsxParse";

// ───────── プレビュー行の状態 ─────────
// dateText / rights / category は「未確定」を空文字で表す。
// 未確定のうち dateText の空欄だけはエラーではなく「自動入力（登録時刻）」。
interface PreviewRow {
  id: number; // データ行の通し番号（0始まり）。CSV上の行番号は id + 2。
  name: string;
  category: string; // "" = 未確定（エラー）
  categoryRaw: string; // 判別できなかった/変換された元の値（ヒント表示用）
  dateText: string; // "" = 自動（登録時の日時）
  place: string;
  brand: string;
  color: string;
  feature: string;
  rights: "棄権" | "有権" | ""; // "" = 未確定（エラー）
  rightsRaw: string;
  remarks: string;
}

function rowErrors(row: PreviewRow, todayJst: string): string[] {
  const errs: string[] = [];
  const name = normalizeCell(row.name);
  if (!name) {
    errs.push("名称が未入力です");
  } else if (name.length > MAX_TEXT_LEN) {
    errs.push(`名称が長すぎます（最大${MAX_TEXT_LEN}文字）`);
  }
  if (!row.category) {
    errs.push(
      row.categoryRaw
        ? `カテゴリー「${row.categoryRaw}」を判別できません。選択してください`
        : "カテゴリーを選択してください"
    );
  }
  if (row.dateText.trim()) {
    const parsed = parseFoundDate(row.dateText, todayJst);
    if (!parsed.ok) errs.push(foundDateErrorMessage(parsed.reason));
  }
  if (!row.rights) {
    errs.push(`権利「${row.rightsRaw}」を判別できません。選択してください`);
  }
  const lengthChecks: [string, string, number][] = [
    ["場所", row.place, MAX_TEXT_LEN],
    ["ブランド名", row.brand, MAX_TEXT_LEN],
    ["色", row.color, MAX_TEXT_LEN],
    ["特徴", row.feature, MAX_TEXT_LEN],
    ["備考", row.remarks, MAX_REMARKS_LEN],
  ];
  for (const [label, v, max] of lengthChecks) {
    if (normalizeCell(v).length > max) {
      errs.push(`${label}が長すぎます（最大${max}文字）`);
    }
  }
  return errs;
}

// 検証結果のキャッシュ（行オブジェクト単位）。updateRow は編集された行だけ
// 新しいオブジェクトに差し替えるので、未編集行はここでヒットする。これで
// 1セル編集のコストが「全行再検証」→「編集行1行分」になる。
// todayJst も併せて記録し、日付が変わったら（日跨ぎ編集）再検証する。
const rowErrsCache = new WeakMap<
  PreviewRow,
  { todayJst: string; errs: string[] }
>();

function rowErrorsCached(row: PreviewRow, todayJst: string): string[] {
  const hit = rowErrsCache.get(row);
  if (hit && hit.todayJst === todayJst) return hit.errs;
  const errs = rowErrors(row, todayJst);
  rowErrsCache.set(row, { todayJst, errs });
  return errs;
}

// ───────── プレビュー1行（メモ化） ─────────
// 500行 × 全セル編集可のグリッドなので、編集された行だけ再レンダリングする。
const RowView = memo(function RowView({
  row,
  todayJst,
  onChange,
}: {
  row: PreviewRow;
  todayJst: string;
  onChange: (id: number, patch: Partial<PreviewRow>) => void;
}) {
  const errs = rowErrorsCached(row, todayJst);
  const hasError = errs.length > 0;
  const dateInvalid =
    row.dateText.trim() !== "" && !parseFoundDate(row.dateText, todayJst).ok;

  return (
    <tr className={hasError ? styles.rowError : undefined}>
      <td className={styles.cellLineNo}>{row.id + 2}</td>
      <td className={styles.cellStatus}>
        {hasError ? (
          <>
            <span className={`${styles.chip} ${styles.chipError}`}>エラー</span>
            <ul className={styles.errList}>
              {errs.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </>
        ) : (
          <span className={`${styles.chip} ${styles.chipOk}`}>OK</span>
        )}
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wName}${
            !normalizeCell(row.name) ? ` ${styles.inputError}` : ""
          }`}
          value={row.name}
          onChange={(e) => onChange(row.id, { name: e.target.value })}
        />
      </td>
      <td>
        <select
          className={`${styles.cellSelect}${
            !row.category ? ` ${styles.inputError}` : ""
          }`}
          value={row.category}
          onChange={(e) => onChange(row.id, { category: e.target.value })}
        >
          <option value="" disabled>
            選択してください
          </option>
          {ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {row.categoryRaw && row.categoryRaw !== row.category && (
          <div className={styles.cellHint}>元の値: {row.categoryRaw}</div>
        )}
      </td>
      <td>
        <div className={styles.dateCell}>
          <input
            type="text"
            className={`${styles.cellInput} ${styles.wDate}${
              dateInvalid ? ` ${styles.inputError}` : ""
            }`}
            value={row.dateText}
            placeholder="空欄 = 現在日時"
            onChange={(e) => onChange(row.id, { dateText: e.target.value })}
          />
          {row.dateText.trim() === "" && (
            <span className={styles.autoBadge} title="登録した時点の日時が入ります">
              自動
            </span>
          )}
        </div>
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wPlace}`}
          value={row.place}
          onChange={(e) => onChange(row.id, { place: e.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wBrand}`}
          value={row.brand}
          onChange={(e) => onChange(row.id, { brand: e.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wColor}`}
          value={row.color}
          onChange={(e) => onChange(row.id, { color: e.target.value })}
        />
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wFeature}`}
          value={row.feature}
          onChange={(e) => onChange(row.id, { feature: e.target.value })}
        />
      </td>
      <td>
        <select
          className={`${styles.cellSelect}${
            !row.rights ? ` ${styles.inputError}` : ""
          }`}
          value={row.rights}
          onChange={(e) =>
            onChange(row.id, { rights: e.target.value as PreviewRow["rights"] })
          }
        >
          {row.rights === "" && (
            <option value="" disabled>
              未判別: {row.rightsRaw}
            </option>
          )}
          <option value="棄権">棄権</option>
          <option value="有権">有権</option>
        </select>
      </td>
      <td>
        <input
          type="text"
          className={`${styles.cellInput} ${styles.wRemarks}`}
          value={row.remarks}
          onChange={(e) => onChange(row.id, { remarks: e.target.value })}
        />
      </td>
    </tr>
  );
});

// ───────── ページ本体 ─────────
export default function CsvImportPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<"select" | "preview" | "done">("select");
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [ignoredColumns, setIgnoredColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  const todayJst = todayJstStr();

  const errorRowCount = useMemo(
    () => rows.reduce((n, r) => n + (rowErrorsCached(r, todayJst).length > 0 ? 1 : 0), 0),
    [rows, todayJst]
  );
  const autoDateCount = useMemo(
    () => rows.reduce((n, r) => n + (r.dateText.trim() === "" ? 1 : 0), 0),
    [rows]
  );

  const resetAll = () => {
    setStage("select");
    setFileName("");
    setFileError(null);
    setIgnoredColumns([]);
    setRows([]);
    setDoneCount(0);
  };

  // ───────── ファイル読み込み → ヘッダー検査 → 行の正規化 ─────────
  // .xlsx はそのまま（内部が常に UTF-8 なので文字コード破損が起きない・推奨）、
  // .csv は UTF-8 / Shift_JIS を判別して読む。
  // どちらも string[][] に揃え、以降の検証・プレビューは共通。
  const handleFile = async (file: File) => {
    setFileError(null);
    setIgnoredColumns([]);
    if (file.size > 8 * 1024 * 1024) {
      setFileError("ファイルが大きすぎます（最大8MB）。");
      return;
    }
    try {
      const table = isXlsxFile(file)
        ? await parseXlsxFile(file)
        : parseCsv(await decodeCsvFile(file));
      const nonEmpty = table.filter((r) => r.some((c) => normalizeCell(c) !== ""));
      if (nonEmpty.length === 0) {
        setFileError("ファイルが空です。テンプレートに入力してからアップロードしてください。");
        return;
      }

      // ヘッダー検査（ファイル単位）: 必須列が無ければここで即時拒否。
      const header = nonEmpty[0].map((h) => normalizeCell(h));
      const colIndex: Partial<Record<CsvColumnKey, number>> = {};
      const unknown: string[] = [];
      header.forEach((h, idx) => {
        if (!h) return;
        const key = findColumnKey(h);
        if (key === null) {
          unknown.push(h);
          return;
        }
        if (colIndex[key] === undefined) colIndex[key] = idx;
      });
      const missing = CSV_COLUMNS.filter(
        (c) => c.required && colIndex[c.key] === undefined
      ).map((c) => c.header);
      if (missing.length > 0) {
        // 韓国語WindowsのExcelで「CSV(コンマ区切り)」保存すると CP949 になり、
        // CP949 に無い日本語文字（称・徴・権・ー など）は保存時点で「?」に
        // 置換される（復元不可能）。列名に ? が混ざっていたらそれを疑う。
        const corrupted = header.some((h) => h.includes("?"));
        setFileError(
          `必須の列が見つかりません: ${missing.join("、")}。` +
            (corrupted
              ? "文字コードの問題で内容が壊れている可能性があります。" +
                "Excelで「CSV UTF-8（コンマ区切り）」形式を選んで保存し直してください。"
              : "テンプレートの1行目（列名）を変更せずにお使いください。")
        );
        return;
      }

      const dataRows = nonEmpty.slice(1);
      if (dataRows.length === 0) {
        setFileError("データ行がありません（1行目は列名として扱われます）。");
        return;
      }
      if (dataRows.length > CSV_MAX_ROWS) {
        setFileError(
          `データが${dataRows.length}行あります。一度に登録できるのは最大${CSV_MAX_ROWS}行です。` +
            "ファイルを分割してアップロードしてください。"
        );
        return;
      }

      // 行単位の正規化。カテゴリー・権利はここで照合し、外れた値は
      // 「未確定」としてプレビューで人が確定する。
      const previewRows: PreviewRow[] = dataRows.map((raw, i) => {
        const get = (key: CsvColumnKey) => {
          const idx = colIndex[key];
          return idx === undefined ? "" : normalizeCell(raw[idx] ?? "");
        };
        const categoryRaw = get("category");
        const matched = matchCategory(categoryRaw);
        const rightsRaw = get("rights");
        const rightsParsed = parseRights(rightsRaw);
        return {
          id: i,
          name: get("name"),
          category: matched ?? "",
          categoryRaw,
          dateText: get("foundDate"),
          place: get("place"),
          brand: get("brand"),
          color: get("color"),
          feature: get("feature"),
          rights: rightsParsed === null ? "" : rightsParsed ? "有権" : "棄権",
          rightsRaw,
          remarks: get("remarks"),
        };
      });

      setFileName(file.name);
      setIgnoredColumns(unknown);
      setRows(previewRows);
      setStage("preview");
    } catch {
      setFileError(
        "ファイルを読み込めませんでした。テンプレートのExcel（.xlsx）またはCSVファイルか確認してください。"
      );
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // 同じファイルの再選択でも change が発火するように毎回リセットする。
    e.target.value = "";
    if (file) void handleFile(file);
  };

  const updateRow = useCallback((id: number, patch: Partial<PreviewRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);

  // ───────── 登録 ─────────
  const submit = async () => {
    if (submitting || rows.length === 0 || errorRowCount > 0) return;
    if (!window.confirm(`${rows.length}件を登録します。よろしいですか？`)) return;
    setSubmitting(true);
    try {
      // 拾得日空欄の自動入力は「登録した瞬間」を全行で共通に使う。
      const autoIso = nowJstIso();
      const payload = [];
      for (const r of rows) {
        const dateText = r.dateText.trim();
        let iso = autoIso;
        if (dateText) {
          const parsed = parseFoundDate(dateText, todayJst);
          if (!parsed.ok) {
            // errorRowCount === 0 のため通常起きない防御線。
            alert(`${r.id + 2}行目の拾得日を確認してください。1件も登録されていません。`);
            return;
          }
          iso = parsed.iso;
        }
        payload.push({
          name: normalizeCell(r.name),
          category: r.category,
          created_at: iso,
          place: normalizeCell(r.place),
          brand: normalizeCell(r.brand),
          color: normalizeCell(r.color),
          feature: normalizeCell(r.feature),
          rights_claim: r.rights === "有権",
          remarks: normalizeCell(r.remarks),
        });
      }

      const res = await fetch("/api/csvImport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payload }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.response === "success") {
        setDoneCount(typeof data.count === "number" ? data.count : rows.length);
        setStage("done");
        return;
      }
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const rowErrs = (data?.rowErrors ?? []) as { row: number; message: string }[];
      const detail = rowErrs
        .slice(0, 5)
        .map((e) => `${(rows[e.row - 1]?.id ?? e.row - 1) + 2}行目: ${e.message}`)
        .join("\n");
      alert(
        `${data?.error ?? "登録に失敗しました"}${detail ? `\n${detail}` : ""}`
      );
    } catch {
      alert("登録に失敗しました（通信エラー）。1件も登録されていません。");
    } finally {
      setSubmitting(false);
    }
  };

  // ───────── テンプレートダウンロード ─────────
  const downloadCsvTemplate = () => {
    const headerLine = CSV_COLUMNS.map((c) => c.header).join(",");
    // BOM 付き UTF-8 — 日本語版 Excel でそのまま文字化けせずに開ける。
    const bom = String.fromCharCode(0xfeff);
    const blob = new Blob([bom + headerLine + "\r\n"], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "拾得物一括登録テンプレート.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // ───────── 画面 ─────────
  if (stage === "done") {
    return (
      <div className={styles.page}>
        <div className={styles.doneCard}>
          <p className={styles.doneMark}>✓</p>
          <h1 className={styles.doneTitle}>{doneCount}件を登録しました</h1>
          <p className={styles.doneNote}>
            管理番号は各行の拾得日の月で採番されています。
            写真は各拾得物の編集画面から追加できます。
          </p>
          <div className={styles.actionsRow}>
            <button type="button" className={styles.primaryButton} onClick={() => router.push("/list")}>
              一覧を見る
            </button>
            <button type="button" className={styles.secondaryButton} onClick={resetAll}>
              続けて登録する
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === "preview") {
    return (
      <div className={styles.page}>
        <div className={styles.previewHead}>
          <h1 className={styles.title}>CSVで一括登録 — 内容の確認</h1>
          <p className={styles.fileMeta}>
            {fileName}（{rows.length}行）
          </p>
          {ignoredColumns.length > 0 && (
            <p className={styles.ignoredNote}>
              テンプレートにない列は無視されます: {ignoredColumns.join("、")}
            </p>
          )}
          <div className={styles.summaryRow}>
            {errorRowCount > 0 ? (
              <span className={`${styles.chip} ${styles.chipError}`}>
                エラー {errorRowCount}行
              </span>
            ) : (
              <span className={`${styles.chip} ${styles.chipOk}`}>
                すべてOK
              </span>
            )}
            {autoDateCount > 0 && (
              <span className={`${styles.chip} ${styles.chipAuto}`}>
                拾得日 自動入力 {autoDateCount}行
              </span>
            )}
            {errorRowCount > 0 && (
              <span className={styles.summaryHint}>
                エラーの行を表の中で修正すると登録できます
              </span>
            )}
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.cellLineNo}>行</th>
                <th>状態</th>
                <th>名称</th>
                <th>カテゴリー</th>
                <th>拾得日</th>
                <th>場所</th>
                <th>ブランド名</th>
                <th>色</th>
                <th>特徴</th>
                <th>権利</th>
                <th>備考</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <RowView key={row.id} row={row} todayJst={todayJst} onChange={updateRow} />
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.actionsRow}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={submit}
            disabled={submitting || errorRowCount > 0 || rows.length === 0}
          >
            {submitting ? "登録中..." : `登録する（${rows.length}件）`}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={resetAll}
            disabled={submitting}
          >
            ファイルを選び直す
          </button>
        </div>
      </div>
    );
  }

  // stage === "select"
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>CSVで一括登録</h1>
        <p className={styles.subtitle}>
          テンプレートに入力したCSVファイルから、拾得物をまとめて登録できます。
        </p>

        <div className={styles.stepList}>
          <section className={styles.step}>
            <span className={styles.stepNo}>1</span>
            <div className={styles.stepContent}>
              <h2 className={styles.stepTitle}>テンプレートをダウンロード</h2>
              <div className={styles.templateButtons}>
                <a
                  className={styles.secondaryButton}
                  href="/csv_template.xlsx"
                  download="拾得物一括登録テンプレート.xlsx"
                >
                  Excel版（推奨・入力補助つき）
                </a>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={downloadCsvTemplate}
                >
                  CSV版
                </button>
              </div>
            </div>
          </section>

          <section className={styles.step}>
            <span className={styles.stepNo}>2</span>
            <div className={styles.stepContent}>
              <h2 className={styles.stepTitle}>内容を入力して保存</h2>
              <p className={styles.stepDesc}>
                Excelファイル（.xlsx）は<b>そのままアップロードできます（推奨）</b>。
                CSVで保存する場合は「CSV UTF-8（コンマ区切り）」形式を選んでください。
              </p>
            </div>
          </section>

          <section className={styles.step}>
            <span className={styles.stepNo}>3</span>
            <div className={styles.stepContent}>
              <h2 className={styles.stepTitle}>ファイルを選択して登録</h2>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={onFileChange}
                className={styles.fileInput}
                id="csvFile"
              />
              <label htmlFor="csvFile" className={styles.dropArea}>
                <svg
                  className={styles.dropIcon}
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
                </svg>
                <span className={styles.dropMain}>Excel / CSV ファイルを選択</span>
                <span className={styles.dropSub}>.xlsx はそのまま、CSV も選択できます</span>
              </label>
              {fileError && <p className={styles.fileErrorBox}>{fileError}</p>}
            </div>
          </section>
        </div>

        <div className={styles.notesBox}>
          <p className={styles.notesTitle}>ご利用にあたって</p>
          <ul className={styles.notes}>
            <li>一度に登録できるのは最大{CSV_MAX_ROWS}行です</li>
            <li>写真は付きません（登録後、各拾得物の編集画面から追加できます）</li>
            <li>拾得日が空欄の行には、登録した時点の日時が入ります</li>
            <li>権利が空欄の行は「棄権」として登録されます</li>
            <li>登録は全行まとめて行われ、途中で失敗した場合は1件も登録されません</li>
            <li>
              Excel（.xlsx）はそのままアップロード可（文字コードの心配なし・推奨）。
              CSVの対応文字コードは UTF-8（BOM有無どちらも）/ Shift_JIS
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
