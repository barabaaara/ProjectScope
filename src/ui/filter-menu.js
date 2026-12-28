import { $, $$, esc, icon } from "./utils.js";
import {
  filterFields,
  filterName,
  filterOptions,
  notDone,
} from "../domain/rows.js";

const menu = () => $("#filterMenu");
let field = "";

export const filterButtons = (v) =>
  Object.entries(filterFields)
    .map(([k, name]) => {
      const selected = v.filters[k] || [];
      const text = selected.length ? filterName(selected[0]) : "すべて";
      return `<label class="filter">${name}<button data-filter="${k}" class="${selected.length ? "active" : ""}" aria-haspopup="dialog" aria-expanded="${field === k}" title="${esc(name + "　" + (selected.map(filterName).join("・") || "すべて"))}"><span>${esc(text)}</span>${selected.length > 1 ? `<small>他${selected.length - 1}</small>` : ""}${icon("down")}</button></label>`;
    })
    .join("");

const opener = () => $(`[data-filter="${field}"]`);
// 選択のたびに画面を再描画するため、メニューは操作欄の外に置いて開いたままにする。
function place() {
  const button = opener();
  if (!button) return closeFilterMenu();
  const el = menu(),
    r = button.getBoundingClientRect();
  el.style.left =
    Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + "px";
  el.style.top = r.bottom + 4 + "px";
  el.style.maxHeight = Math.max(160, innerHeight - r.bottom - 16) + "px";
}
function outside(e) {
  if (!menu().contains(e.target) && !e.target.closest?.(".filter"))
    closeFilterMenu();
}
export function closeFilterMenu(focus = false) {
  if (!field) return;
  const button = opener();
  field = "";
  menu().hidden = true;
  menu().innerHTML = "";
  document.removeEventListener("pointerdown", outside, true);
  removeEventListener("resize", place);
  removeEventListener("scroll", place, true);
  button?.setAttribute("aria-expanded", "false");
  if (focus) button?.focus();
}
function open(app, k) {
  closeFilterMenu();
  field = k;
  const { v } = app,
    name = filterFields[k],
    el = menu(),
    options = filterOptions(app.a.tasks, v, k),
    selected = v.filters[k] || [];
  el.setAttribute("aria-label", name + "で絞り込む");
  el.innerHTML = `${options.length > 10 ? `<div class="search">${icon("search")}<input type="search" aria-label="${name}の候補を検索" placeholder="${name}を検索"></div>` : ""}
 <div class="choices"><label class="check"><input type="checkbox" data-all ${selected.length ? "" : "checked"}><span>すべて</span></label>${options
   .map(
     ({ value, count }, i) =>
       `<label class="check"><input type="checkbox" data-choice="${i}" ${selected.includes(value) ? "checked" : ""}><span>${esc(filterName(value))}</span><small>${count}</small></label>`,
   )
   .join("")}</div>`;
  el.hidden = false;
  opener().setAttribute("aria-expanded", "true");
  place();
  document.addEventListener("pointerdown", outside, true);
  addEventListener("resize", place);
  addEventListener("scroll", place, true);
  const all = $("[data-all]", el),
    choices = $$("[data-choice]", el),
    search = $("[type=search]", el),
    isNotDone = (c) => options[c.dataset.choice].value === notDone;
  (search || all).focus();
  if (search)
    search.oninput = () => {
      const word = search.value.trim().toLowerCase();
      all.parentElement.hidden = !!word;
      for (const c of choices)
        c.parentElement.hidden = !filterName(options[c.dataset.choice].value)
          .toLowerCase()
          .includes(word);
    };
  el.onchange = (e) => {
    if (e.target === search) return;
    if (e.target === all) choices.forEach((c) => (c.checked = false));
    // 「完了以外」と個別の状態は、後から選んだ方だけを残す。
    else if (e.target.checked)
      for (const c of choices)
        if (isNotDone(c) !== isNotDone(e.target)) c.checked = false;
    const values = choices
      .filter((c) => c.checked)
      .map((c) => options[c.dataset.choice].value);
    all.checked = !values.length;
    v.filters = { ...v.filters, [k]: values };
    app.render();
    place();
  };
  el.onfocusout = (e) => {
    const to = e.relatedTarget;
    if (to && !el.contains(to) && !to.closest(".filter")) closeFilterMenu();
  };
  el.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return closeFilterMenu(true);
    }
    const items = $$("input", el).filter((x) => x.offsetParent),
      i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[i + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (e.key === "Tab" && i === (e.shiftKey ? 0 : items.length - 1)) {
      // 前へ戻る場合は開いたボタン、先へ進む場合はその次の項目へ移る。
      if (e.shiftKey) e.preventDefault();
      closeFilterMenu(true);
    }
  };
}
export function bindFilters(app) {
  $$("[data-filter]").forEach(
    (button) =>
      (button.onclick = () => {
        const k = button.dataset.filter;
        if (field === k) closeFilterMenu(true);
        else open(app, k);
      }),
  );
}
