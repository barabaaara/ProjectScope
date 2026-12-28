import { $, $$, icon, message, modal } from "./utils.js";
import { arrangeColumns, orderFields } from "../domain/rows.js";
import { pages } from "../domain/preferences.js";

const widths = {
  key: 130,
  title: 246,
  rawStatus: 110,
  status: 96,
  start: 110,
  due: 110,
  assigneeId: 110,
  level: 90,
};
export const columnDefaults = (gantt) =>
  gantt
    ? ["key", "title", "rawStatus", "assigneeId", "r"]
    : Object.keys(orderFields).slice(0, 12).concat("level");
const defaultWidth = (k) => widths[k] || 90;
export const columnWidth = (v, k) => v.widths[k] || defaultWidth(k);

/** 列の表示・並び順・幅を画面ごとに変える。案件の設定版は増やさない。 */
export function columnDialog(app, gantt) {
  const v = app.v,
    id = gantt ? "gantt" : "list";
  const d = modal(
    pages[id] + "の表示列",
    `<p>表示する列にチェックを付けます。左端をドラッグするか、矢印を押すと並べ替えられます。</p>
 <table id="columnTable"><thead><tr><th></th><th>列</th><th>幅（px）</th><th>並び順</th></tr></thead><tbody></tbody></table>
 <p class="note">幅は、ガントチャートとチケット一覧で共通です。</p>`,
    `<button id="resetColumns">${icon("undo")}初期表示に戻す</button><span class="spacer"></span><button class="primary" id="applyColumns">適用</button>`,
  );
  const body = $("#columnTable tbody");
  // 課題番号は階層の開閉に使うため、先頭に固定する。
  function fill(shown, width) {
    body.innerHTML = arrangeColumns(shown)
      .map((k) => {
        const name = orderFields[k],
          fixed = k === "key";
        const move = (step, key, label) =>
          `<button class="plain iconButton" data-move="${step}" aria-label="${name}を${label}へ移動" title="${label}へ移動">${icon(key)}</button>`;
        return `<tr data-column="${k}"><td>${fixed ? "" : `<span class="handle" draggable="true" title="ドラッグして並べ替え">${icon("handle")}</span>`}</td>
 <td><label class="check"><input type="checkbox" ${shown.includes(k) ? "checked" : ""} ${fixed ? "disabled" : ""}>${name}</label></td>
 <td><input type="number" aria-label="${name}の幅" min="65" max="700" required value="${Math.round(width(k))}"></td>
 <td>${fixed ? "<small>先頭に固定</small>" : move(-1, "up", "上") + move(1, "down", "下")}</td></tr>`;
      })
      .join("");
    limit();
  }
  const rows = () => $$("tr", body);
  function limit() {
    rows().forEach((row, i, all) => {
      for (const b of $$("[data-move]", row))
        b.disabled = b.dataset.move === "1" ? i === all.length - 1 : i === 1;
    });
  }
  fill(v.columns[id], (k) => columnWidth(v, k));
  body.onclick = (e) => {
    const button = e.target.closest("[data-move]");
    if (!button) return;
    const row = button.closest("tr");
    if (button.dataset.move === "1") row.nextElementSibling.after(row);
    else row.previousElementSibling.before(row);
    limit();
    (button.disabled ? $("[data-move]:enabled", row) : button).focus();
    row.scrollIntoView({ block: "nearest" });
  };
  let dragged = null;
  body.ondragstart = (e) => {
    dragged = e.target.closest?.("tr");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setDragImage(dragged, 16, 16);
    dragged.classList.add("dragging");
  };
  body.ondragover = (e) => {
    const row = e.target.closest("tr");
    if (!dragged || row === dragged) return;
    const { top, height } = row.getBoundingClientRect();
    if (row.dataset.column === "key" || e.clientY > top + height / 2)
      row.after(dragged);
    else row.before(dragged);
  };
  body.ondragend = () => {
    dragged.classList.remove("dragging");
    dragged = null;
    limit();
  };
  $("#resetColumns").onclick = () => fill(columnDefaults(gantt), defaultWidth);
  $("#applyColumns").onclick = () => {
    const size = (row) => $("[type=number]", row);
    if (rows().some((row) => !size(row).checkValidity()))
      return message("列幅は65～700の整数で入力してください");
    v.columns[id] = rows()
      .filter((row) => $("[type=checkbox]", row).checked)
      .map((row) => row.dataset.column);
    for (const row of rows()) {
      const k = row.dataset.column,
        width = +size(row).value;
      if (width === defaultWidth(k)) delete v.widths[k];
      else v.widths[k] = width;
    }
    d.close();
    app.render();
    $("#columns").focus();
  };
}
