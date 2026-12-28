import {
  $,
  $$,
  icon,
  esc,
  badge,
  pct,
  hours,
  table,
  val,
  input,
  notice,
  dateTime,
} from "./utils.js";
import { adjust } from "../domain/project.js";
import { bp, seconds, labels } from "../import/normalize.js";
import { dimensions } from "../import/normalize.js";
import { dimension } from "../domain/analysis.js";
import { ticketURL } from "../io/api.js";
const text = (v) =>
  v == null
    ? "未取得"
    : Array.isArray(v)
      ? v.length
        ? v.join("\n\n")
        : "該当なし"
      : v;
/** ガントではモーダルとして開き、背後を薄いグレーで覆って操作を止める。 */
function setModal(on) {
  const box = $("#detail");
  $("#scrim").hidden = !on;
  // .workspace の inert は、狭い画面でメニューを開いた状態を表すため使わない。
  for (const el of $$("#app > header,#navigation,#controls,#main,#ask"))
    el.inert = on;
  box.setAttribute("role", on ? "dialog" : "region");
  box.setAttribute("aria-modal", String(on));
}
export function hideDetail() {
  const box = $("#detail");
  box.hidden = true;
  box.onkeydown = document.onkeydown = null;
  box.innerHTML = "";
  delete box.dataset.task;
  setModal(false);
}
export function detail(app, t, opener) {
  const { p, a } = app,
    box = $("#detail"),
    ad = t.adjustment || {};
  const d = p.details.find((x) => x.taskId === t.taskId);
  const previous = document.activeElement;
  const rows = app.rows.filter((r) => r.task).map((r) => r.task),
    idx = rows.indexOf(t);
  const link = ticketURL(p.project.source, t);
  const enabled =
    a.snap.snapshotId === p.active.snapshotId &&
    a.c.settingsId === p.active.settingsId;
  const adjacent = (delta) => {
    if (idx >= 0 && rows[idx + delta]) detail(app, rows[idx + delta], opener);
  };
  const get = (id) => a.index.get(id)?.key || "範囲外";
  const related = [
    t.parentId ? "親 " + get(t.parentId) : "",
    ...a.all.filter((x) => x.parentId === t.taskId).map((x) => "子 " + x.key),
    ...(t.dependsOn || []).map((x) => "先行 " + get(x)),
    ...a.all
      .filter((x) => x.dependsOn?.includes(t.taskId))
      .map((x) => "後続 " + x.key),
  ].filter(Boolean);
  const dates = t.start && t.due ? t.start + " ～ " + t.due : "日程未設定";
  function highlight(taskId) {
    if (taskId) box.dataset.task = taskId;
    else delete box.dataset.task;
    $$(".gridRow,.riskRow").forEach((row) => {
      const id = row.dataset.task || app.rows[row.dataset.index]?.task?.taskId;
      if (taskId && taskId === id) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    });
  }
  const modal = app.v.page === "gantt";
  highlight(t.taskId);
  setModal(modal);
  box.hidden = false;
  box.innerHTML = `<div id="handle"></div><div class="head row"><strong>${esc(t.key)}</strong>${badge(t)}<span class="spacer"></span><button class="plain iconButton" id="prev" aria-label="前の課題" title="前の課題" ${idx <= 0 ? "disabled" : ""}>${icon("up")}</button><button class="plain iconButton" id="next" aria-label="次の課題" title="次の課題" ${idx < 0 || idx >= rows.length - 1 ? "disabled" : ""}>${icon("down")}</button><button class="plain iconButton" id="full"></button><button class="plain iconButton" id="closeDetail" aria-label="詳細を閉じる" title="詳細を閉じる">${icon("dismiss")}</button></div>
 <div class="detailBody"><h2>${esc(t.title)}</h2><p>${esc(t.rawStatus)} ・ ${labels[t.status]}　優先度 ${esc(dimension(t, "priority").join("・") || "未設定")}</p>
 <div class="row"><button id="copyKey">${icon("copy")}番号コピー</button><button id="copyUrl" ${link ? "" : "disabled"}>${icon("link")}URL コピー</button>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">元チケット ${icon("external")}</a>` : ""}</div>
 <h3>説明</h3><pre>${esc(text(d?.description))}</pre>
 <details><summary>基本属性・分類</summary>${table(["属性", "値"], [...Object.entries(dimensions).map(([k, v]) => [v, dimension(t, k).join("・") || "未設定"]), ["登録者", t.author], ["登録", t.createdRaw || t.created], ["更新", t.updatedRaw || t.updated], ["実着手", t.started], ["実完了", t.closed], ["完了理由", t.resolution], ...Object.entries(t.rawHours || {}).map(([k, h]) => [k, h.value + (h.rounded ? "（秒に丸め）" : "")])])}</details>
 <h3>日程と工数</h3>${table(
   ["項目", "採用値・根拠"],
   [
     [
       "最新計画",
       dates +
         (t.late
           ? "　期限超過 " + t.lag + "営業日"
           : t.today
             ? "　本日期限"
             : ""),
     ],
     [
       "当初期限",
       t.original
         ? t.original.due +
           (t.original.due && t.original.due < a.date && t.status !== "done"
             ? "　当初比遅延"
             : "")
         : "当初計画なし",
     ],
     ["比較期限", t.plan?.due],
     ["予定進捗", pct(t.line.planned)],
     ["進捗率", pct(t.r) + " ・ " + t.source],
     ["イナズマ線", t.line.reason || "営業日均等"],
     ["予定 / 実績", hours(t.estimateSec) + " / " + hours(t.actualSec)],
     [
       "実績 − 予定",
       hours(
         t.actualSec != null && t.estimateSec != null
           ? t.actualSec - t.estimateSec
           : null,
       ),
     ],
     [
       "残工数",
       hours(t.remaining) +
         (t.estimated ? " 推定" : t.adj?.remainingSec != null ? " 補正" : ""),
     ],
     ["単独作業時の完了予測", t.finish],
     ["判定", t.risk || t.level],
     ["要確認", t.issues.join("、")],
     [
       "確定延期",
       t.events.length
         ? t.extensions.length + " 回 / " + t.extensionDays + " 日"
         : "履歴不明",
     ],
   ],
 )}
 <details open><summary>個人補正・メモ</summary>${t.pending ? '<p class="warning">取込値が変化したため補正を保留しています。再確認して適用してください。</p>' : ""}
 <p>登録進捗 ${pct(t.progressBp == null ? null : t.progressBp / 10000)}　登録残工数 ${hours(t.remainingSec)}　${ad.effectiveAt ? "補正日 " + dateTime(ad.effectiveAt) : ""}</p>
 <fieldset ${enabled ? "" : "disabled"}><div class="form two">${input("adjustP", "補正進捗 %", ad.progressBp == null ? "" : ad.progressBp / 100, "number", 'min="0" max="100" step=".01"')}${input("adjustR", "補正残工数 h", ad.remainingSec == null ? "" : ad.remainingSec / 3600, "number", 'min="0" step="any"')}${input("why", "補正根拠（私用）", ad.reason)}${input("cause", "起因", ad.cause)}${input("delayReason", "遅延理由（報告用）", ad.delayReason)}${input("block", "ブロック状況", ad.block ?? t.block)}</div>
 <label>個人メモ<textarea id="memo" rows="3">${esc(ad.memo)}</textarea></label>
 <div class="row"><button id="saveAdj" class="primary">補正を適用</button><button id="resetAdj">補正・メモを解除</button></div></fieldset>
 ${enabled ? "" : "最新の観測・設定で編集できます"}</details>
 <h3>関連情報</h3><p>${esc(related.join(" / "))}　${d ? "最新詳細 " + dateTime(d.observedAt, a.c.timeZone) : ""}</p>
 ${Object.entries({
   relations: "関連チケット",
   comments: "コメント",
   history: "変更履歴",
   attachments: "添付一覧",
 })
   .map(
     ([k, name]) =>
       `<details><summary>${name}</summary><pre>${esc(text(d?.[k]))}</pre></details>`,
   )
   .join("")}
 <details><summary>補正の記録</summary>${table(
   ["適用", "進捗", "残工数", "根拠"],
   p.adjustments
     .filter((x) => x.taskId === t.taskId)
     .map((x) => [
       dateTime(x.effectiveAt),
       x.progressBp == null ? "—" : x.progressBp / 100 + "%",
       hours(x.remainingSec),
       x.reason,
     ]),
 )}</details></div>`;
  box.scrollTop = 0;
  $("#closeDetail").onclick = () => {
    highlight(null);
    hideDetail();
    (opener || previous)?.focus({ preventScroll: true });
  };
  $("#scrim").onclick = (e) => {
    // 行をダブルクリックして開いたとき、2回目のクリックで閉じない。
    if (e.detail > 1) return;
    const edited = $$("input,textarea", box).some(
      (x) => x.value !== x.defaultValue,
    );
    if (!edited || confirm("適用していない補正・メモを破棄して閉じますか？"))
      $("#closeDetail").click();
  };
  // 詳細の文字を押した後など、フォーカスがどこにもない間も Esc で閉じる。
  if (modal)
    document.onkeydown = (e) => {
      if (e.key === "Escape" && e.target === document.body)
        $("#closeDetail").click();
    };
  $("#prev").onclick = () => adjacent(-1);
  $("#next").onclick = () => adjacent(1);
  const updateSizeButton = () => {
    const full = box.classList.contains("full");
    const button = $("#full");
    button.title = full ? "元の幅に戻す" : "全幅で表示";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = icon(full ? "minimize" : "maximize");
  };
  updateSizeButton();
  $("#full").onclick = () => {
    box.classList.toggle("full");
    updateSizeButton();
  };
  $("#handle").onpointerdown = (e) => {
    const h = e.target;
    h.setPointerCapture(e.pointerId);
    h.onpointermove = (ev) => {
      box.style.width = Math.max(360, innerWidth - ev.clientX) + "px";
    };
    h.onpointerup = () => {
      h.onpointermove = null;
      app.resizeDetail(parseFloat(box.style.width));
    };
  };
  box.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") $("#closeDetail").click();
    if (
      !e.target.matches("input,textarea,select") &&
      ["ArrowUp", "ArrowDown"].includes(e.key)
    ) {
      e.preventDefault();
      adjacent(e.key === "ArrowUp" ? -1 : 1);
    }
  };
  for (const [id, value] of [
    ["copyKey", t.key],
    ["copyUrl", link],
  ])
    $("#" + id).onclick = async () => {
      try {
        await navigator.clipboard.writeText(value);
        notice("コピーしました");
      } catch {
        notice("コピーできません。ブラウザの権限を確認してください", true);
      }
    };
  function save(reset) {
    const progressBp = bp(val("adjustP")),
      remainingSec = seconds(val("adjustR"));
    if (
      !reset &&
      ((val("adjustP") && progressBp == null) ||
        (val("adjustR") && remainingSec == null) ||
        !$("fieldset", box).checkValidity())
    )
      return notice("進捗率または工数の入力を確認してください", true);
    const values = reset
      ? { reason: "解除" }
      : {
          progressBp,
          remainingSec,
          reason: val("why"),
          delayReason: val("delayReason"),
          cause: val("cause"),
          block: val("block"),
          memo: val("memo"),
        };
    app.change(adjust(p, t, values, new Date().toISOString()));
    detail(app, app.a.index.get(t.taskId), null);
  }
  $("#saveAdj").onclick = () => save(false);
  $("#resetAdj").onclick = () => save(true);
  $("#closeDetail").focus({ preventScroll: true });
}
