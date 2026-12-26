import {
  $,
  $$,
  esc,
  icon,
  select,
  input,
  modal,
  notice,
  planOptions,
  dateTime,
  val,
  pct,
} from "../ui/utils.js";
import { acquire } from "../ui/acquire.js";
import { dashboard, dispose } from "../ui/dashboard.js";
import { detail } from "../ui/detail.js";
import { settings, filters } from "../ui/settings.js";
import { grid, columnDefaults } from "../ui/grid.js";
import { exportDialog } from "../ui/export.js";
import { analyze } from "../domain/analysis.js";
import { ordered, detailMatch } from "../domain/rows.js";
import { addDays, day, iso, axis } from "../domain/schedule.js";
import { labels } from "../import/normalize.js";
import { serializeProject } from "../output/project.js";
import { download } from "../io/files.js";
import { validate } from "../domain/project.js";

const pages = {
  home: "ダッシュボード",
  gantt: "ガントチャート",
  list: "チケット一覧",
  graph: "分析",
  users: "要員試算",
};
const app = {
  p: null,
  a: null,
  v: null,
  rows: [],
  dirty: false,
  replace,
  render,
  change,
  erase,
  selectSnapshot,
  detail: (t, opener) => detail(app, t, opener),
  drill,
};
const button = (id, k, label, cls = "") =>
  `<button id="${id}" class="${cls}" title="${label}">${icon(k)}<span>${label}</span></button>`;
$("#app").innerHTML =
  `<aside><div class="brand"><svg width="34" height="34" viewBox="0 0 34 34"><rect width="34" height="34" rx="9" fill="#417df5"/><path d="M8 9h13m-9 7h14M8 23h8" stroke="white" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="23" r="3" fill="#80f1db"/></svg><b>ProjectScope</b></div>
 <div class="navlabel">ワークスペース</div>${Object.entries(pages)
   .map(([k, l]) => button(k, k, l))
   .join("")}
 <div class="navlabel">プロジェクト</div>${button("open", "open", "案件を開く")}${button("settings", "settings", "計画・設定")}
 <div class="spacer"></div><div class="sideFoot">${icon("shield")}<span>ローカル保存</span></div><button id="license"><span>ライセンス　v1.0.0</span></button></aside>
 <div class="workspace"><header><button id="menu" class="plain" aria-label="メニュー">${icon("menu")}</button><div id="project"></div><div class="spacer"></div>${button("refresh", "refresh", "更新")}${button("import", "import", "取込")}${button("save", "save", "保存")}${button("excel", "excel", "Excel 出力", "primary")}</header>
 <div id="controls"></div><main id="main"></main></div><div id="detail" hidden></div><dialog id="dialog"></dialog><div id="toast" role="status"></div>`;
function welcome() {
  $("#main").innerHTML =
    `<div class="welcome"><div class="welcomeTitle"><div class="eyebrow">PROJECTSCOPE</div><h1>プロジェクトをはじめる</h1><p>Backlog・Redmine の課題を取り込み、進捗と納期の見通しを確認します。</p></div>
 <div class="startGrid"><button id="startCsv" class="startDrop"><svg width="200" height="117" viewBox="0 0 200 117" fill="none" aria-hidden="true">
 <rect x="27" y="13" width="146" height="93" rx="9" fill="#d9e6ff"/><rect x="23" y="8" width="146" height="93" rx="9" fill="white" stroke="#95b5f7" stroke-width="2"/>
 <path d="M24 27h144M57 28v72M88 28v72M119 28v72M150 28v72M24 51h144M24 75h144" stroke="#dbe6fa"/>
 <path d="M37 39h39M64 63h43M111 87h29" stroke="#5489ee" stroke-width="9" stroke-linecap="round"/>
 <path d="M38 39h28M65 63h15" stroke="#2452b1" stroke-width="9" stroke-linecap="round"/>
 <path d="M80 27V18m0 9v73" stroke="#fa905a" stroke-width="2" stroke-dasharray="3 4"/><path d="M80 27l-14 12 14 24 31 24" stroke="#ed7c43" stroke-width="2.5"/>
 <g fill="white" stroke="#ed7c43" stroke-width="2"><circle cx="66" cy="39" r="3"/><circle cx="80" cy="63" r="3"/><circle cx="111" cy="87" r="3"/></g>
 <circle cx="163" cy="82" r="21" fill="#118e83" stroke="white" stroke-width="3"/><path d="M163 92V73m-7 7 7-7 7 7" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
 <strong>CSV をドラッグ＆ドロップ</strong><span>またはクリックしてファイルを選択</span><span class="cta">${icon("import")} CSV 取込</span>
 <small>UTF-8・CP932 に対応</small></button>
 <div class="alternatives"><button id="startJson">${icon("open")}<strong>案件を開く</strong><span>保存した JSON から作業を再開</span><b>›</b></button>
 <button id="startApi">${icon("api")}<strong>API 接続</strong><span>課題をサービスから直接取得</span><b>›</b></button></div></div>
 <p class="quiet">${icon("shield")} CSV・JSON の処理と Excel 出力は、この PC 内で完結します。</p><input id="quickCsv" hidden type="file" accept=".csv"></div>`;
  $("#startCsv").onclick = () => $("#quickCsv").click();
  $("#quickCsv").onchange = (e) => {
    const f = e.target.files[0];
    if (f) acquire(app, "csv", f);
    e.target.value = "";
  };
  $("#startApi").onclick = () => acquire(app, "api");
  $("#startJson").onclick = () => acquire(app, "json");
}
function save() {
  const { p } = app;
  if (
    !p ||
    !confirm(
      "平文 JSON にチケット本文・コメント・履歴・個人メモを含めて保存します。許可された場所に保存してください。",
    )
  )
    return false;
  const stamp = new Date().toISOString();
  try {
    download(
      serializeProject(p, stamp),
      "ProjectScope_" +
        p.project.name +
        "_" +
        stamp.slice(0, 16).replace(/[-:]/g, "").replace("T", "_") +
        ".json",
      "application/json",
    );
    app.dirty = !confirm(
      "ダウンロードを開始しました。保存先でファイルを確認できましたか？",
    );
    header();
    return !app.dirty;
  } catch (e) {
    notice(e.message, true);
    return false;
  }
}
function proceed() {
  if (!app.dirty) return true;
  if (
    confirm(
      "未保存の変更があります。先に保存しますか？\nキャンセルで破棄するか選べます。",
    )
  )
    return save();
  return confirm("未保存の変更を破棄しますか？ キャンセルで元に戻ります。");
}
function erase() {
  if (
    confirm(
      app.p.project.name +
        " の案件・履歴・補正をメモリから消去しますか？ 保存済みの外部ファイルは残ります。",
    ) &&
    proceed()
  ) {
    $("#dialog").close();
    app.p = app.a = app.v = null;
    app.rows = [];
    app.dirty = false;
    cache = null;
    render();
  }
}
function initial(p, a) {
  const dates = a.all
    .flatMap((t) => [t.start, t.due])
    .filter(Boolean)
    .sort();
  const first = dates[0] || a.date,
    last = dates.at(-1) || a.date;
  const from = addDays(first < a.date ? first : a.date, -3),
    to = addDays(last > a.date ? last : a.date, 5);
  const span = day(to) - day(from);
  return {
    page: "home",
    tab: "progress",
    snapshotId: p.active.snapshotId,
    settingsId: p.active.settingsId,
    planId: p.active.planId || "",
    scope: {},
    status: "",
    keyword: "",
    ids: null,
    group: "",
    collapsed: new Set(),
    sort: "key",
    desc: false,
    tree: true,
    columns: { gantt: columnDefaults(true), list: columnDefaults(false) },
    widths: {},
    positions: {},
    from: span > 450000 ? addDays(a.date, -30) : from,
    to: span > 450000 ? addDays(a.date, 60) : to,
    unit: span > 730 ? "month" : span > 120 ? "week" : "day",
    zoom: 100,
    light: true,
    base: true,
    predict: true,
    dep: true,
    compare: "previous",
    series: "progress",
    interval: "day",
  };
}
function replace(next, dirty, switching) {
  try {
    validate({ ...next, savedAt: new Date().toISOString() });
    const a = analyze(next);
    if (switching && !proceed()) return;
    const v = initial(next, a);
    if (
      !switching &&
      app.p &&
      app.p.project.projectId === next.project.projectId
    )
      Object.assign(v, {
        scope: app.v.scope,
        page: app.v.page,
        tab: app.v.tab,
        columns: app.v.columns,
        widths: app.v.widths,
      });
    app.p = next;
    app.dirty = dirty;
    app.v = v;
    cache = null;
    $("#dialog").close();
    render();
  } catch (e) {
    $("#error").textContent = e.message;
  }
}
function change(next) {
  app.p = next;
  app.dirty = true;
  Object.assign(app.v, { ...next.active, trial: null, ids: null });
  render();
}
function selectSnapshot(id) {
  const { v, p } = app,
    snap = p.snapshots.find((x) => x.snapshotId === id);
  if (!snap) return;
  const x = id === p.active.snapshotId ? p.active : snap;
  Object.assign(v, {
    snapshotId: id,
    settingsId: x.settingsId,
    planId: x.planId || "",
    ids: null,
    trial: null,
  });
}
function drill(tasks, label) {
  const v = app.v;
  v.returnTo = {
    page: v.page,
    tab: v.tab,
    status: v.status,
    keyword: v.keyword,
    scroll: $("#main").scrollTop,
  };
  const visible = tasks.filter((t) => app.a.index.has(t.taskId));
  if (!visible.length && tasks.length) {
    alert("今回未観測　" + tasks.map((t) => t.key).join("、"));
    return;
  }
  Object.assign(v, {
    ids: new Set(visible.map((t) => t.taskId)),
    focusLabel: label,
    page: "list",
    status: "",
    keyword: "",
    collapsed: new Set(),
  });
  render();
}
function header() {
  const { p, a } = app;
  $("#project").innerHTML = p
    ? `<b>${esc(p.project.name)} ${app.dirty ? '<small class="dirty">● 未保存</small>' : ""}</b><small>${esc(p.project.source.service + " ・ " + a.snap.origin.toUpperCase() + "　取得 " + dateTime(a.snap.observedAt, a.c.timeZone))}</small>`
    : "<b>新規プロジェクト</b>";
  for (const id of [
    ...Object.keys(pages),
    "refresh",
    "save",
    "excel",
    "settings",
  ])
    $("#" + id).disabled = !p;
}
function controls() {
  const { p, v, a } = app;
  const detail = ["list", "gantt"].includes(v.page);
  const active =
    Object.values(v.scope.values || {}).flat().length ||
    v.scope.from ||
    v.scope.to ||
    v.scope.excludeUndated;
  $("#controls").innerHTML =
    `<div class="row barTop"><h2>${pages[v.page]}</h2><span class="counts">分析 ${a.population} 件　完了 ${pct(a.m.completion)} ${a.m.partial ? "・部分集計" : ""}</span><span class="spacer"></span>
 ${input("asOf", "基準日", a.date, "date")}${select("plan", "比較計画", planOptions(p), v.planId)}
 <button id="versions">観測・設定版</button><button id="filters" class="${active ? "active" : ""}">${icon("filter")}分析条件${active ? " ●" : ""}</button></div>
 ${detail ? `<div class="row sub">${v.ids ? '<button id="back">← ' + esc(v.focusLabel) + " を解除</button>" : ""}<b>表示 ${app.rows.filter((r) => r.task).length} 件</b>${select("stateFilter", "明細のみ", { "": "全状態", open: "未完了", ...labels, alert: "警告", late: "期限超過", none: "未割当", undated: "日程なし", check: "要確認" }, v.status)}<input id="search" aria-label="検索" placeholder="番号・件名・担当者を検索" value="${esc(v.keyword)}"><button id="clearDetail">解除</button></div>` : ""}`;
  $("#filters").onclick = () => filters(app);
  $("#asOf").onchange = () => {
    const id = p.dailySelection[val("asOf")];
    if (!id) {
      $("#asOf").value = a.date;
      notice(
        "欠測日です。観測日　" +
          Object.keys(p.dailySelection).sort().join(" / "),
        true,
      );
      return;
    }
    selectSnapshot(id);
    render();
  };
  $("#plan").onchange = () => {
    v.planId = val("plan");
    v.trial = null;
    render();
  };
  $("#versions").onclick = () => {
    const d = modal(
      "観測・設定版を指定",
      `${select("snap", "観測", Object.fromEntries(p.snapshots.map((s, i) => [s.snapshotId, i + 1 + " ・ " + s.dataDate + " " + dateTime(s.derivedAt || s.observedAt) + (s.derivedAt ? " 補正後" : " 取込") + (p.dailySelection[s.dataDate] === s.snapshotId ? " ★ 代表" : "")])), v.snapshotId)}
  ${select("conf", "設定", Object.fromEntries(p.settings.map((s, i) => [s.settingsId, i + 1 + " ・ " + s.effectiveOn])), v.settingsId)}`,
      '<button class="primary" id="use">適用</button>',
    );
    $("#snap").onchange = () =>
      ($("#conf").value = (
        val("snap") === p.active.snapshotId
          ? p.active
          : p.snapshots.find((s) => s.snapshotId === val("snap"))
      ).settingsId);
    $("#use").onclick = () => {
      selectSnapshot(val("snap"));
      v.settingsId = val("conf");
      d.close();
      render();
    };
  };
  if (!detail) return;
  $("#stateFilter").onchange = () => {
    v.status = val("stateFilter");
    render();
  };
  $("#search").oninput = (e) => {
    if (e.isComposing) return;
    const pos = e.target.selectionStart;
    v.keyword = e.target.value;
    render();
    $("#search").focus();
    $("#search").setSelectionRange(pos, pos);
  };
  $("#clearDetail").onclick = () => {
    Object.assign(v, { ids: null, status: "", keyword: "" });
    render();
  };
  if ($("#back"))
    $("#back").onclick = () => {
      const r = v.returnTo;
      Object.assign(v, { ...r, ids: null });
      render();
      $("#main").scrollTop = r.scroll;
    };
}
let cache;
function render() {
  const { p, v } = app;
  const el = $(".grid");
  if (el && v && el.dataset.page)
    v.positions[el.dataset.page] = { top: el.scrollTop, left: el.scrollLeft };
  dispose();
  $("#detail").hidden = true;
  $("#detail").innerHTML = "";
  $("#detail").onkeydown = null;
  $("#main").className =
    v && ["list", "gantt"].includes(v.page) ? "tabular" : "";
  for (const k of Object.keys(pages))
    $("#" + k).classList.toggle("active", k === v?.page);
  if (!p) {
    header();
    $("#controls").innerHTML = "";
    welcome();
    return;
  }
  const key = JSON.stringify([
    p.project.revision,
    v.snapshotId,
    v.planId,
    v.settingsId,
    v.scope,
  ]);
  if (cache !== key) {
    app.a = analyze(p, v);
    cache = key;
  }
  app.rows = ordered(
    app.a.tasks.filter((t) => detailMatch(t, v)),
    v,
  );
  header();
  controls();
  if ($("#main").className === "tabular") {
    grid(app, v.page === "gantt");
    $(".grid").dataset.page = v.page;
  } else dashboard(app);
}
function dispatch(k) {
  const { p, v } = app;
  if (k === "open" || k === "import" || k === "refresh")
    return acquire(
      app,
      k === "open"
        ? "json"
        : k === "refresh"
          ? p.snapshots.at(-1).origin
          : "csv",
    );
  if (k === "menu") {
    document.body.classList.toggle("compact");
    render();
    return;
  }
  if (k === "save") return save();
  if (k === "settings") return settings(app);
  if (k === "excel") return exportDialog(app);
  if (k === "license")
    return modal(
      "ライセンス",
      "<pre>" + esc($("#licenses").textContent) + "</pre>",
    );
  if (k in pages) {
    v.page = k;
    if (k === "users") v.tab = "people";
    if (k === "graph" && v.tab === "people") v.tab = "progress";
    render();
    $("#main").scrollTop = 0;
  }
}
for (const id of [
  ...Object.keys(pages),
  "open",
  "import",
  "refresh",
  "menu",
  "save",
  "settings",
  "excel",
  "license",
])
  $("#" + id).onclick = () => dispatch(id);
window.addEventListener("beforeunload", (e) => {
  if (app.dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f || $("#dialog").open) return;
  acquire(app, /\.json$/i.test(f.name) ? "json" : "csv", f);
};
render();
