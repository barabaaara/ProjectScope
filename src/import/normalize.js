import { parseDate } from "../domain/schedule.js";
export const labels = {
  new: "未着手",
  active: "作業中",
  review: "確認待ち",
  done: "完了",
  excluded: "対象外",
  unknown: "未分類",
};
export const statusDefault = {
  未着手: "new",
  未対応: "new",
  新規: "new",
  open: "new",
  new: "new",
  進行中: "active",
  処理中: "active",
  作業中: "active",
  "in progress": "active",
  確認待ち: "review",
  レビュー待ち: "review",
  処理済み: "review",
  解決: "review",
  resolved: "review",
  完了: "done",
  終了: "done",
  closed: "done",
  done: "done",
  中止: "excluded",
  却下: "excluded",
  重複: "excluded",
  対応不要: "excluded",
  対象外: "excluded",
};
const percent = /\(?\s*(\d+(?:\.\d+)?)\s*%\s*\)?/;
/** 状態名を共通の判定に対応付ける。運用で追加した状態も、集計から外さない。 */
export function statusOf(s, map = {}) {
  // 以前の版は、対応の分からない状態に「未分類」を書き込んでいた。割り当てなしとみなす。
  if (Object.hasOwn(map, s) && map[s] !== "unknown") return map[s];
  // 「処理中 (20%)」は「処理中」と同じに扱う。
  const name = s.normalize("NFKC").replace(percent, " ").trim().toLowerCase();
  if (Object.hasOwn(statusDefault, name)) return statusDefault[name];
  // 完了・対象外と分からない状態は、終わっていない作業とする。空欄と番号だけの値は判断しない。
  return /^\d*$/.test(s.trim()) ? "unknown" : "active";
}
/** 状態名のある課題は必ず判定できるため、選択肢に「未分類」を出さない。 */
export const statusChoices = (s) =>
  Object.fromEntries(
    Object.entries(labels).filter(
      ([k]) => k !== "unknown" || statusOf(s) === "unknown",
    ),
  );
/** 状態別の換算率（1万分率）。指定がなければ、状態名に書かれた進捗率を使う。 */
export const rateOf = (s, rates = {}) =>
  (Object.hasOwn(rates, s) ? rates[s] : null) ??
  bp(s.normalize("NFKC").match(percent)?.[1]);
export const unclassified = "状態未分類";
export const dimensions = {
  system: "システム",
  team: "チーム",
  leader: "リーダー",
  assigneeId: "担当者",
  phase: "工程",
  feature: "機能",
  milestone: "マイルストーン",
  type: "種別",
  priority: "優先度",
  cause: "起因",
  category: "カテゴリー",
};
export const fields = {
  key: "キー|課題キー|#|チケット番号|課題番号|番号|Issue Key",
  remoteId: "ID|課題ID|チケットID",
  title: "件名|題名|タイトル|Subject|Summary",
  description: "説明|詳細|内容|Description",
  rawStatus: "状態|ステータス|Status",
  resolution: "完了理由|Resolution",
  author: "登録者|作成者|Author",
  ...dimensions,
  assigneeId: "担当者|Assigned to|Assignee",
  type: "種別|トラッカー|Tracker|Issue Type",
  priority: "優先度|Priority",
  category: "カテゴリー|カテゴリ|Category",
  milestone: "マイルストーン|対象バージョン|Target version|Milestone",
  start: "開始日|Start date",
  due: "期限日|期日|期限|Due date",
  created: "登録日|作成日|登録日時|作成日時|Created",
  updated: "更新日|更新日時|Updated",
  started: "実着手日|実開始日|着手日",
  closed: "終了日|実完了日|完了日|Closed",
  entered: "状態変更日|レビュー開始日",
  estimateSec: "予定時間|予定工数|見積時間|Estimated time|Estimated hours",
  actualSec: "実績時間|作業時間|実績工数|Spent time|Actual hours",
  remainingSec: "残工数|残時間|見込み残工数",
  progressBp: "進捗率|進捗|% Done|% 完了|Done ratio",
  customBp: "独自進捗率",
  parent: "親課題|親チケット|親課題キー|Parent task",
  depends: "先行課題|先行チケット|依存先",
  own: "親固有工数のみ",
  block: "ブロック理由|外部待ち",
  severity: "重大度",
  reworkSec: "手戻り工数",
  waiting: "待機日数",
  tests: "テスト対象",
  run: "テスト実施",
  passed: "テスト合格",
  proof: "エビデンス確認済",
  proofTotal: "エビデンス対象",
};
export function guess(header) {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [
      k,
      header.findIndex((h) =>
        [k, ...v.split("|")].some((x) => x.toLowerCase() === h.toLowerCase()),
      ),
    ]),
  );
}
const clean = (v) => (v == null ? "" : String(v).trim());
const split = (v) =>
  clean(v)
    .split(/[,、;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
export function seconds(input) {
  const s = clean(input);
  if (!s) return null;
  const hm = s.match(
    /^(\d+)(?::([0-5]\d)|\s*(?:時間|h)\s*(?:([0-5]?\d)(?:分|m))?)$/i,
  );
  if (hm) {
    const n = +hm[1] * 3600 + Number(hm[2] || hm[3] || 0) * 60;
    return Number.isSafeInteger(n) ? n : null;
  }
  const match = s.match(/^(\d{1,16})(?:\.(\d{1,30}))?\s*(h|時間|分|m)?$/i);
  if (!match) return null;
  const frac = match[2] || "",
    scale = 10n ** BigInt(frac.length);
  const n = BigInt(match[1] + frac) * (/分|m/i.test(match[3]) ? 60n : 3600n);
  const value = Number((n + scale / 2n) / scale);
  return Number.isSafeInteger(value) ? value : null;
}
export function bp(v) {
  const s = clean(v)
    .replace(/[%％]$/, "")
    .trim();
  return /^\d+(\.\d{1,2})?$/.test(s) && +s <= 100 ? Math.round(+s * 100) : null;
}
export function readRows(input, map) {
  const entries = Object.entries(map).filter(
    ([, i]) => Number.isInteger(i) && i >= 0 && i < input.header.length,
  );
  return input.rows.map((row) =>
    Object.fromEntries(entries.map(([k, i]) => [k, row[i]])),
  );
}
export function normalize(raw, options, choices = {}) {
  const { zone, statusMap } = options,
    errors = [],
    groups = new Map(),
    conflicts = [];
  let excluded = 0,
    duplicate = 0;
  raw.forEach((r, index) => {
    const row = index + 2,
      key = clean(r.key || r.remoteId),
      title = clean(r.title);
    if (!key || !title || r.badWidth) {
      errors.push({
        row,
        key,
        text: r.badWidth ? "列数不一致・除外" : "番号または件名なし・除外",
      });
      excluded++;
      return;
    }
    const id = clean(r.remoteId) ? "id:" + clean(r.remoteId) : "key:" + key;
    const a = groups.get(id) ?? [];
    a.push({ row, r });
    groups.set(id, a);
  });
  const items = [];
  for (const list of groups.values()) {
    const key = clean(list[0].r.key || list[0].r.remoteId);
    duplicate += list.length - 1;
    const diff =
      list.length > 1
        ? Object.keys(list[0].r).filter((k) =>
            list.some(
              (o) => JSON.stringify(o.r[k]) !== JSON.stringify(list[0].r[k]),
            ),
          )
        : [];
    const pick = list.find((x) => x.row === choices[key]);
    if (diff.length) conflicts.push({ key, list, diff, resolved: !!pick });
    const { row, r } = pick ?? list[0],
      issues = [];
    const rawStatus = clean(r.rawStatus),
      status = statusOf(rawStatus, statusMap);
    const t = {
      key: clean(r.key || r.remoteId),
      title: clean(r.title),
      rawStatus,
      status,
      remoteId: clean(r.remoteId) || null,
      assigneeId: clean(r.assigneeId) || null,
      author: clean(r.author),
      resolution: clean(r.resolution),
      parent: clean(r.parent).replace(/^#/, ""),
      depends: split(r.depends).map((x) => x.replace(/^#/, "")),
      own: /^(1|はい|true|自課題)$/i.test(clean(r.own)),
      dimensions: {},
      block: clean(r.block),
      severity: clean(r.severity),
      rawHours: {},
      issues,
      detail: {
        description: r.description == null ? null : String(r.description),
        comments: r.comments ?? null,
        attachments: r.attachments ?? null,
        relations: r.relations ?? null,
        history: r.history ?? null,
      },
      events: r.events || [],
    };
    if (status === "unknown") issues.push(unclassified);
    for (const k of Object.keys(dimensions))
      if (k !== "assigneeId") t.dimensions[k] = split(r[k]);
    for (const k of [
      "start",
      "due",
      "created",
      "updated",
      "started",
      "closed",
      "entered",
    ]) {
      t[k] = parseDate(clean(r[k]), zone);
      if (clean(r[k]) && !t[k]) issues.push(fields[k].split("|")[0] + "不正");
      if ((k === "created" || k === "updated" || k === "closed") && t[k])
        t[k + "Raw"] = clean(r[k]);
    }
    if (t.start && t.due && t.due < t.start) issues.push("日付逆転");
    for (const k of [
      "estimateSec",
      "actualSec",
      "remainingSec",
      "reworkSec",
      "progressBp",
      "customBp",
      "tests",
      "run",
      "passed",
      "proof",
      "proofTotal",
      "waiting",
    ]) {
      const v = clean(r[k]);
      if (k.endsWith("Sec")) {
        t[k] = seconds(v);
        if (v)
          t.rawHours[k] = {
            value: v,
            rounded:
              t[k] != null &&
              /^\d+\.\d+/.test(v) &&
              Math.abs(parseFloat(v) * (/[分m]$/i.test(v) ? 60 : 3600) - t[k]) >
                1e-7,
          };
      } else if (k.endsWith("Bp")) t[k] = bp(v);
      else t[k] = /^\d+$/.test(v) && Number.isSafeInteger(+v) ? +v : null;
      if (v && t[k] == null) issues.push(fields[k].split("|")[0] + "不正");
    }
    for (const k of ["start", "due", "estimateSec", "actualSec"])
      if (t[k] == null) issues.push(fields[k].split("|")[0] + "不足");
    if (issues.length) errors.push({ row, key, text: issues.join("、") });
    items.push(t);
  }
  return { items, errors, conflicts, excluded, duplicate, count: raw.length };
}
