import { dimension } from "./analysis.js";
import { labels } from "../import/normalize.js";
const compare = new Intl.Collator("ja", { numeric: true });
export const orderFields = {
  key: "課題番号",
  title: "件名",
  rawStatus: "状態",
  status: "判定",
  assigneeId: "担当者",
  start: "開始日",
  due: "期限日",
  estimateSec: "予定",
  actualSec: "実績",
  r: "進捗",
  remaining: "残工数",
  lag: "遅延",
  level: "リスク",
  system: "システム",
  phase: "工程",
  milestone: "マイルストーン",
  finish: "予測",
};
/** 表示中の列の並びを保ち、残りの列を標準の並びで直前に当たる列の後ろへ挟む。 */
export function arrangeColumns(shown) {
  const list = [...shown];
  Object.keys(orderFields).forEach((k, i, all) => {
    if (!list.includes(k)) list.splice(list.indexOf(all[i - 1]) + 1, 0, k);
  });
  return list;
}
export const groups = {
  "": "グループなし",
  system: "システム",
  phase: "工程",
  assigneeId: "担当者",
};
export const extracts = {
  "": "指定なし",
  open: "未完了",
  late: "期限超過",
  alert: "警告あり",
  undated: "日程なし",
  check: "要確認",
  unknown: labels.unknown,
};
export function displayValue(t, k) {
  return t[k] ?? dimension(t, k).join("・");
}
// 状態は共通判定ではなく、取得元に登録された名称で絞り込む。
export const filterFields = {
  type: "種別",
  rawStatus: "状態",
  category: "カテゴリー",
  assigneeId: "担当者",
};
/** 状態の選択肢「完了以外」。あとから増えた状態も含むよう、名称を並べず条件として持つ。 */
export const notDone = "!done";
export const filterName = (v) => (v === notDone ? "完了以外" : v || "未設定");
const filterValues = (t, k) =>
  k === "rawStatus" ? (t.rawStatus ? [t.rawStatus] : []) : dimension(t, k);
/** 選択肢と、ほかの条件を適用した後の件数。空文字は未設定を表す。 */
export function filterOptions(tasks, f, k) {
  const counts = new Map((f.filters?.[k] || []).map((v) => [v, 0])),
    order = new Map(),
    others = { ...f, filters: { ...f.filters, [k]: [] } };
  if (k === "rawStatus") counts.set(notDone, 0);
  for (const t of tasks) {
    const values = filterValues(t, k),
      hit = detailMatch(t, others) ? 1 : 0;
    for (const v of values.length ? values : [""])
      counts.set(v, (counts.get(v) || 0) + hit);
    if (k === "rawStatus") {
      order.set(t.rawStatus, Object.keys(labels).indexOf(t.status));
      if (t.status !== "done") counts.set(notDone, counts.get(notDone) + hit);
    }
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort(
      (a, b) =>
        Number(b.value === notDone) - Number(a.value === notDone) ||
        Number(!!a.value) - Number(!!b.value) ||
        (order.get(a.value) ?? 0) - (order.get(b.value) ?? 0) ||
        compare.compare(a.value, b.value),
    );
}
export const filterText = (filters) =>
  Object.entries(filterFields)
    .filter(([k]) => filters?.[k]?.length)
    .map(([k, name]) => name + "=" + filters[k].map(filterName).join("・"))
    .join(" ");
export function detailMatch(t, f) {
  if (f.ids && !f.ids.has(t.taskId)) return false;
  for (const [k, selected] of Object.entries(f.filters || {})) {
    if (!selected.length) continue;
    if (k === "rawStatus" && t.status !== "done" && selected.includes(notDone))
      continue;
    const values = filterValues(t, k);
    if (!selected.some((v) => (v ? values.includes(v) : !values.length)))
      return false;
  }
  if (
    f.keyword &&
    ![
      t.key,
      t.title,
      t.assigneeId,
      t.rawStatus,
      ...Object.values(t.dimensions).flat(),
    ]
      .join(" ")
      .toLowerCase()
      .includes(f.keyword.toLowerCase())
  )
    return false;
  switch (f.status) {
    case "open":
      return t.status !== "done" && t.status !== "excluded";
    case "none":
      return !t.assigneeId;
    case "undated":
      return !t.start || !t.due || t.start > t.due;
    case "alert":
      return t.flags.length > 0;
    case "late":
      return t.late;
    case "check":
      return t.issues.length || t.pending || t.unknown.length;
    default:
      return !f.status || t.status === f.status;
  }
}
export function ordered(tasks, options) {
  const {
    sort = "key",
    desc = false,
    group = "",
    collapsed = new Set(),
    tree = true,
  } = options;
  const groups = new Map(),
    rows = [];
  const cmp = (a, b) => {
    const x = displayValue(a, sort),
      y = displayValue(b, sort);
    const v =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : compare.compare(x, y);
    return (desc ? -v : v) || a.taskId.localeCompare(b.taskId);
  };
  for (const t of tasks) {
    const key = group ? dimension(t, group).join("・") || "未設定" : "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  for (const key of [...groups.keys()].sort(compare.compare)) {
    const list = groups.get(key).sort(cmp);
    if (key) {
      rows.push({
        rowId: "g:" + key,
        label: key + "（" + list.length + "）",
        branch: true,
      });
      if (collapsed.has("g:" + key)) continue;
    }
    const ids = new Set(list.map((t) => t.taskId)),
      children = new Map(),
      roots = [];
    for (const t of list) {
      if (tree && ids.has(t.parentId)) {
        if (!children.has(t.parentId)) children.set(t.parentId, []);
        children.get(t.parentId).push(t);
      } else roots.push({ task: t, depth: 0 });
    }
    const stack = roots.reverse();
    while (stack.length) {
      const { task, depth } = stack.pop(),
        rowId = task.taskId,
        kids = children.get(rowId);
      rows.push({
        task,
        depth,
        rowId,
        branch: !!kids,
        reference: tree && task.parentId && !ids.has(task.parentId),
      });
      if (kids && !collapsed.has(rowId))
        for (let i = kids.length - 1; i >= 0; i--)
          stack.push({ task: kids[i], depth: depth + 1 });
    }
  }
  return rows;
}
