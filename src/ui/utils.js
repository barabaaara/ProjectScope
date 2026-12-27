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
  n.className = fail ? "error" : "";
  n.innerHTML =
    icon(fail ? "error" : "success") + "<span>" + esc(s) + "</span>";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.textContent = ""), 6000);
}
export function modal(title, content, actions = "", onclose = () => {}) {
  const d = $("#dialog");
  d.onclose = null;
  d.innerHTML = `<div class="row head"><h2 id="dialogTitle">${esc(title)}</h2><button class="plain close iconButton" aria-label="閉じる">${icon("dismiss")}</button></div><div class="body">${content}</div><div id="error" role="alert"></div><div class="row foot">${actions}<button class="close">閉じる</button></div>`;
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
/** @param {keyof typeof import("./icons.js").icons} key */
export function icon(key) {
  return `<svg class="icon" aria-hidden="true" width="20" height="20" fill="currentColor"><use href="#icon-${key}"/></svg>`;
}

// Tab panels are rebuilt on change. Keep focus on the active tab, including
// when an arrow key changes the selection without a pointer click.
export function bindTabs(root, onSelect) {
  const buttons = $$("button", root);
  buttons.forEach((button, i) => {
    const selected = button.classList.contains("active");
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.onclick = () => {
      if (selected) return;
      onSelect(button);
      const tab = $(`#${root.id} .active`);
      tab.focus({ preventScroll: true });
      tab.scrollIntoView({ inline: "nearest", block: "nearest" });
    };
    button.onkeydown = (event) => {
      const index = {
        ArrowRight: i + 1,
        ArrowLeft: i - 1,
        Home: 0,
        End: buttons.length - 1,
      }[event.key];
      if (index == null) return;
      event.preventDefault();
      buttons[(index + buttons.length) % buttons.length].click();
    };
  });
}
