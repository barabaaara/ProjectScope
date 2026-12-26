export const $ = (sel, root = /** @type {ParentNode} */ (document)) =>
  /** @type {any} */ (root.querySelector(sel));
export const $$ = (sel, root = /** @type {ParentNode} */ (document)) =>
  /** @type {any[]} */ ([...root.querySelectorAll(sel)]);
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (s) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        s
      ],
  );
export const fmt = (v, n = 1, s = "") =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("ja-JP", {
        minimumFractionDigits: n,
        maximumFractionDigits: n,
      }) + s;
export const hours = (v) => (v == null ? "—" : fmt(v / 3600, 1, " h"));
export const pct = (v) => (v == null ? "—" : fmt(v * 100, 1, "%"));
export const dateTime = (s, zone = "Asia/Tokyo") =>
  new Date(s).toLocaleString("ja-JP", { timeZone: zone, hour12: false });
export const options = (map, selected = "") =>
  Object.entries(map)
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${String(selected) === v ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
export const select = (id, label, map, value) =>
  `<label>${esc(label)}<select id="${id}">${options(map, value)}</select></label>`;
export const input = (
  id,
  label,
  value = /** @type {any} */ (""),
  type = "text",
  attr = "",
) =>
  `<label>${esc(label)}<input id="${id}" type="${type}" value="${esc(value)}" ${attr}></label>`;
export const check = (id, label, value = false) =>
  `<label class="check"><input type="checkbox" id="${id}" ${value ? "checked" : ""}>${esc(label)}</label>`;
export const val = (id) => $("#" + id)?.value?.trim() || "";
export const yes = (id) => $("#" + id)?.checked;
export const table = (headers, rows) =>
  `<div class="tablewrap"><table><thead><tr>${headers.map((x) => "<th>" + esc(x) + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((x) => "<td>" + esc(x ?? "—") + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
export const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
let toastTimer;
export function notice(s, fail = false) {
  const n = $("#toast");
  n.textContent = s;
  n.className = fail ? "error" : "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.textContent = ""), 6000);
}
export function modal(title, content, actions = "", onclose = () => {}) {
  const d = $("#dialog");
  d.onclose = null;
  d.innerHTML = `<div class="row head"><h2>${esc(title)}</h2><button class="plain close" aria-label="閉じる">×</button></div><div class="body">${content}</div><div id="error" role="alert"></div><div class="row foot"><button class="close">閉じる</button>${actions}</div>`;
  $$(".close", d).forEach((b) => (b.onclick = () => d.close()));
  d.onclose = () => {
    if (d.open) return;
    onclose();
    d.onclose = null;
    d.innerHTML = "";
  };
  if (!d.open) d.showModal();
  return d;
}
export const message = (s) => ($("#error").textContent = s);
export const riskClass = (t) =>
  ({ 危険: "danger", 注意: "warning", 正常: "ok" })[t.level] || "muted";
export const badge = (t) =>
  `<span class="badge ${riskClass(t)}">${esc(t.level)}</span>`;
export const planOptions = (p) =>
  Object.fromEntries([
    ["", "最新登録値"],
    ...p.plans.map((x, i) => [
      x.planId,
      (i ? "改訂 " + i : "当初計画") + " ・ " + x.effectiveOn,
    ]),
  ]);
export const progressModes = {
  registered: "登録値",
  custom: "独自属性",
  children: "子課題加重（末端は登録値）",
  remaining: "残工数推定",
  status: "状態換算",
  done: "完了基準",
};
export const units = { day: "日", week: "週", month: "月" };
export const groups = {
  "": "グループなし",
  system: "システム",
  phase: "工程",
  assigneeId: "担当者",
};
const paths = {
  home: "M3 3h7v10H3zM14 3h7v6h-7zM14 13h7v8h-7zM3 17h7v4H3z",
  gantt: "M3 3v18h18M7 6h6v2H7zM10 11h8v2h-8zM15 16h6v2h-6z",
  list: "M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11",
  graph: "M3 3v18h18M6 15l5-6 4 3 6-8",
  users:
    "M15 20v-2a6 6 0 00-12 0v2M12.5 7a3.5 3.5 0 11-7 0 3.5 3.5 0 117 0M16 4a3 3 0 010 6m1 3q4 1 4 7",
  settings:
    "M4 7h6m4 0h6M4 17h11m4 0h1M14 7a2 2 0 11-4 0 2 2 0 114 0M19 17a2 2 0 11-4 0 2 2 0 114 0",
  open: "M3 19V5h7l2 3h9v11zM3 19l3-8h16l-3 8z",
  save: "M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7",
  excel: "M5 3h10l5 5v13H5zM14 3v6h6M9 12l6 6m0-6l-6 6",
  import: "M12 15V3m-5 5l5-5 5 5M4 14v6h16v-6",
  api: "M5 15l-2 2a4 4 0 005 5l5-5a4 4 0 00-1-6M19 9l2-2a4 4 0 00-5-5l-5 5a4 4 0 001 6M8 16l8-8",
  menu: "M3 5h18M3 12h18M3 19h18",
  shield: "M12 2l8 3v7q0 6-8 10-8-4-8-10V5zM8 11l3 3 5-5",
  filter: "M3 4h18l-7 9v6l-4 2v-8z",
  refresh: "M20 11a8 8 0 10-1 5m1-12v7h-7",
};
export const icon = (k) =>
  `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
