import { dimension } from "./analysis.js";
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
export function displayValue(t, k) {
  return t[k] ?? dimension(t, k).join("・");
}
export function detailMatch(t, f) {
  if (f.ids && !f.ids.has(t.taskId)) return false;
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
