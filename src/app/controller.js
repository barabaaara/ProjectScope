import { logo, welcomeGraphic } from "../ui/brand.js";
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
import { detail, hideDetail } from "../ui/detail.js";
import { settings, filters } from "../ui/settings.js";
import {
  filterButtons,
  bindFilters,
  closeFilterMenu,
} from "../ui/filter-menu.js";
import { grid, disposeGrid } from "../ui/grid.js";
import { columnDefaults } from "../ui/columns.js";
import { exportDialog } from "../ui/export.js";
import { analyze } from "../domain/analysis.js";
import { ordered, detailMatch, extracts } from "../domain/rows.js";
import { pages, capture, restore, projectKey } from "../domain/preferences.js";
import * as preferences from "./preferences.js";
import * as projects from "./projects.js";
import { addDays, day } from "../domain/schedule.js";
import { serializeProject } from "../output/project.js";
import { download } from "../io/files.js";
import { validate } from "../domain/project.js";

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
  resizeDetail(width) {
    if (width) shell.detailWidth = width;
    remember();
  },
  preferences: {
    info: preferences.info,
    resume: preferences.resume,
    reset: resetView,
  },
  projects: {
    list: projects.list,
    read: projects.read,
    remove: projects.remove,
    newer: projects.newer,
  },
};
// 案件を切り替えても変わらない、画面の枠の設定。
const shell = { navigation: undefined, detailWidth: undefined };
const button = (id, k, label, cls = "plain") =>
  `<button id="${id}" class="${cls}" title="${label}" aria-label="${label}">${icon(k)}<span>${label}</span></button>`;
$("#app").innerHTML = `
 <header>
   <button id="menu" class="plain iconButton" aria-label="ナビゲーション" aria-controls="navigation" title="ナビゲーションの切り替え">${icon("menu")}</button>
   <div class="brand">${logo}<b>ProjectScope</b></div>
   <div id="project"></div><div class="spacer"></div>
   <div class="commands">
     ${button("acquire", "import", "データ取得")}
     ${button("save", "save", "保存")}
     ${button("excel", "excel", "Excel 出力", "primary")}
   </div>
   <button id="license" class="plain iconButton" aria-label="ライセンス" title="ライセンス　v1.0.0">${icon("info")}</button>
 </header>
 <nav id="navigation" aria-label="ナビゲーション">
   <div class="navlabel">ワークスペース</div>
   ${Object.entries(pages)
     .map(([k, l]) => button(k, k, l))
     .join("")}
   <div class="spacer"></div>
   ${button("settings", "settings", "計画・設定")}
 </nav>
 <div class="workspace"><div id="controls"></div><main id="main"></main></div>
 <div id="filterMenu" role="dialog" tabindex="-1" hidden></div>
 <div id="ask" role="region" aria-label="表示設定の保存" hidden></div>
 <div id="scrim" hidden></div>
 <div id="detail" role="region" aria-label="チケット詳細" hidden></div>
 <dialog id="dialog" aria-labelledby="dialogTitle"></dialog>
 <div id="toast" role="status"></div>`;
const narrow = matchMedia("(max-width: 1080px)");
const mobile = matchMedia("(max-width: 700px)");
function setNavigation(expanded) {
  $("#menu").setAttribute("aria-expanded", String(expanded));
  $("#app").classList.toggle("compact", !expanded);
  $(".workspace").inert = !!app.p && mobile.matches && expanded;
}
const fitNavigation = () =>
  setNavigation(!narrow.matches && shell.navigation !== false);
function fitShell() {
  const { navigation, detailWidth } = preferences.common();
  Object.assign(shell, { navigation, detailWidth });
  $("#detail").style.width = detailWidth ? detailWidth + "px" : "";
  fitNavigation();
}
fitNavigation();
narrow.onchange = fitNavigation;
mobile.onchange = fitNavigation;
$("#app").addEventListener("keydown", (event) => {
  if (event.key === "Escape" && $(".workspace").inert && !$("#dialog").open) {
    setNavigation(false);
    $("#menu").focus();
  }
});
function welcome() {
  $("#main").innerHTML = `
   <div class="welcome">
     ${welcomeGraphic}
     <h1>プロジェクトをはじめる</h1>
     <p>Backlog または Redmine の課題を取り込み、進捗と納期の見通しを確認できます。</p>
     <button id="startCsv" class="startDrop">
       <strong>CSV ファイルをここにドロップ</strong>
       <span class="cta">${icon("import")}CSV ファイルを選択</span>
       <small>UTF-8・CP932 に対応</small>
     </button>
     <div class="alternatives">
       <button id="startJson">${icon("folderColor")}<span><strong>案件を開く</strong><small>過去の案件や JSON から作業を再開</small></span>${icon("right")}</button>
       <button id="startApi">${icon("linkColor")}<span><strong>API 接続</strong><small>サービスから課題を直接取得</small></span>${icon("right")}</button>
     </div>
     <p class="quiet">${icon("shield")}<span>CSV・JSON の処理と Excel 出力は、この PC 内で完結します。<br>開いた案件はブラウザ内に控えを残し、次回の起動時に自動で表示します。</span></p>
     <input id="quickCsv" hidden type="file" accept=".csv">
   </div>`;
  const drop = $("#startCsv");
  drop.ondragover = () => drop.classList.add("dragging");
  drop.ondragleave = drop.ondrop = () => drop.classList.remove("dragging");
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
    if (!app.dirty) projects.exported();
    header();
    return !app.dirty;
  } catch (e) {
    notice(e.message, true);
    return false;
  }
}
/** @param {boolean} discard 控えも消すとき */
function proceed(discard = false) {
  // 控えに残っていれば、案件を切り替えても変更は失われない。
  if (!app.dirty || (!discard && projects.safe())) return true;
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
        " の案件・履歴・補正を、画面とブラウザ内の控えから消去しますか？ 保存済みの JSON・Excel ファイルは残ります。",
    ) &&
    proceed(true)
  ) {
    $("#dialog").close();
    projects
      .remove(app.p.project.projectId)
      .catch(() => notice("ブラウザ内の控えを消去できませんでした", true));
    app.p = app.a = app.v = null;
    app.rows = [];
    app.dirty = false;
    cache = null;
    preferences.forget();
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
  const view = {
    page: "graph",
    tab: "progress",
    snapshotId: p.active.snapshotId,
    settingsId: p.active.settingsId,
    planId: p.active.planId || "",
    scope: {},
    status: "",
    keyword: "",
    filters: {},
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
  return restore(
    view,
    preferences.common(),
    preferences.project(projectKey(p.project)),
  );
}
function remember() {
  if (app.p)
    preferences.update(projectKey(app.p.project), capture(app.v, shell));
}
function resetView() {
  const { page, tab, snapshotId, settingsId, planId } = app.v;
  preferences.reset(projectKey(app.p.project));
  app.v = {
    ...initial(app.p, app.a),
    ...{ page, tab, snapshotId, settingsId, planId },
  };
  fitShell();
  render();
}
/** @param {any} [entry] 控えから開いたときの見出し */
function replace(next, dirty, switching, entry) {
  try {
    validate({ ...next, savedAt: new Date().toISOString() });
    const a = analyze(next);
    if (switching && !proceed()) return;
    const newProject = switching || !app.p;
    const v = initial(next, a);
    if (
      !switching &&
      app.p &&
      app.p.project.projectId === next.project.projectId
    )
      Object.assign(v, {
        scope: app.v.scope,
        filters: app.v.filters,
        page: app.v.page,
        tab: app.v.tab,
        columns: app.v.columns,
        widths: app.v.widths,
      });
    app.p = next;
    app.dirty = dirty;
    app.v = v;
    cache = null;
    preferences.forget();
    $("#dialog").close();
    render();
    if (entry) projects.opened(entry);
    else projects.keep(next, dirty, newProject);
    if (newProject) {
      $(".workspace").scrollTop = 0;
      $("#main").scrollTop = 0;
    }
  } catch (e) {
    $("#error").textContent = e.message;
  }
}
function change(next) {
  app.p = next;
  app.dirty = true;
  Object.assign(app.v, { ...next.active, trial: null, ids: null });
  render();
  projects.keep(next, true, false);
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
    filters: v.filters,
    scroll: $("#main").scrollTop,
    workspaceScroll: $(".workspace").scrollTop,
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
    filters: {},
    collapsed: new Set(),
  });
  render();
  $(".workspace").scrollTop = 0;
  $("#main").scrollTop = 0;
}
function header() {
  const { p, a } = app;
  const unsaved = !app.dirty
    ? ""
    : projects.safe()
      ? '<small class="dirty" title="変更はブラウザ内の控えに保存済みです。JSON にはまだ保存していません">JSON 未保存</small>'
      : '<small class="dirty">未保存</small>';
  $("#app").classList.toggle("start", !p);
  $("#project").innerHTML = p
    ? `<div><b title="${esc(p.project.name)}">${esc(p.project.name)}</b>${unsaved}</div><small>${esc((p.project.source.service === "backlog" ? "Backlog" : "Redmine") + " ・ " + a.snap.origin.toUpperCase() + "　取得 " + dateTime(a.snap.observedAt, a.c.timeZone))}</small>`
    : "";
  // 初期画面には取得方法ごとの入口があるため、ヘッダーの操作は出さない。
  for (const el of $$("#menu,#navigation,.commands")) el.hidden = !p;
  if (!p) $(".workspace").inert = false;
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
    `<div class="row barTop"><div class="row pageTitle"><h1>${pages[v.page]}</h1><span class="counts">分析 ${a.population} 件　完了 ${pct(a.m.completion)} ${a.m.partial ? "・部分集計" : ""}</span></div><div class="row scope">
 ${input("asOf", "基準日", a.date, "date")}${select("plan", "比較計画", planOptions(p), v.planId)}
 <button id="versions">${icon("history")}観測・設定版</button><button id="filters" class="${active ? "active" : ""}">${icon("filter")}分析条件${active ? "あり" : ""}</button></div></div>
 ${detail ? `<div class="row sub">${v.ids ? '<button id="back">' + icon("back") + esc(v.focusLabel) + " を解除</button>" : ""}${filterButtons(v)}${select("stateFilter", "抽出", extracts, v.status)}<div class="search">${icon("search")}<input id="search" type="search" aria-label="検索" placeholder="番号・件名・担当者を検索" value="${esc(v.keyword)}"></div><b>表示 ${app.rows.filter((r) => r.task).length} 件</b></div>` : ""}`;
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
  if (!detail) return closeFilterMenu();
  bindFilters(app);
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
  if ($("#back"))
    $("#back").onclick = () => {
      const r = v.returnTo;
      Object.assign(v, { ...r, ids: null });
      render();
      $("#main").scrollTop = r.scroll;
      $(".workspace").scrollTop = r.workspaceScroll;
    };
}
let cache;
function render() {
  const { p, v } = app;
  const el = $(".grid");
  if (el && v && el.dataset.page)
    v.positions[el.dataset.page] = { top: el.scrollTop, left: el.scrollLeft };
  dispose();
  disposeGrid();
  hideDetail();
  $("#main").className =
    v && ["list", "gantt"].includes(v.page) ? "tabular" : "";
  for (const k of Object.keys(pages)) {
    if (k === v?.page) $("#" + k).setAttribute("aria-current", "page");
    else $("#" + k).removeAttribute("aria-current");
  }
  if (!p) {
    header();
    $("#controls").innerHTML = "";
    closeFilterMenu();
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
  remember();
}
function dispatch(k) {
  const { p, v } = app;
  if (mobile.matches && k !== "menu") {
    if ($(".workspace").inert) $("#menu").focus();
    setNavigation(false);
  }
  // 続けて更新できるよう、前回と同じ取得方法のタブから始める。
  if (k === "acquire") return acquire(app, p.snapshots.at(-1).origin);
  if (k === "menu") {
    const expanded = $("#app").classList.contains("compact");
    setNavigation(expanded);
    if (!narrow.matches) {
      shell.navigation = expanded;
      remember();
    }
    if ($(".workspace").inert) $("#navigation [aria-current]")?.focus();
    return;
  }
  if (k === "save") return save();
  if (k === "settings") return settings(app);
  if (k === "excel") return exportDialog(app);
  if (k === "license")
    return modal(
      "ProjectScope v1.0.0　ライセンス",
      "<pre>" + esc($("#licenses").textContent) + "</pre>",
    );
  if (k in pages) {
    v.page = k;
    render();
    $("#main").scrollTop = 0;
    $(".workspace").scrollTop = 0;
    if (mobile.matches) $("#menu").focus();
  }
}
for (const id of [
  ...Object.keys(pages),
  "acquire",
  "menu",
  "save",
  "settings",
  "excel",
  "license",
])
  $("#" + id).onclick = () => dispatch(id);
projects.watch(header);
window.addEventListener("beforeunload", (e) => {
  if (app.dirty && !projects.kept()) {
    e.preventDefault();
    e.returnValue = true;
  }
});
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f || $("#dialog").open || $("#app").inert) return;
  acquire(app, /\.json$/i.test(f.name) ? "json" : "csv", f);
};
/** 表示設定を読んでから、前回の案件を開く。なければ初期画面を出す。 */
async function boot() {
  header();
  $("#main").innerHTML =
    '<p class="booting" role="status">前回の案件を読み込んでいます</p>';
  // 読み込み中に始めた操作を、後から自動表示で上書きしない。
  $("#app").inert = true;
  const failed = () =>
    notice(
      "前回の案件をブラウザ内の控えから開けませんでした。「案件を開く」から選んでください",
      true,
    );
  // 保存領域から応答がなくても、操作できない画面のままにしない。
  const limit = (reading) =>
    Promise.race([
      reading,
      new Promise((_, reject) =>
        setTimeout(() => reject(Error("timeout")), 5000),
      ),
    ]);
  const [copy] = await Promise.all([
    limit(projects.last()).catch(failed),
    limit(preferences.load()).catch(() => {}),
  ]);
  $("#app").inert = false;
  fitShell();
  if (!copy) return render();
  try {
    replace(copy.project, copy.entry.dirty, false, copy.entry);
  } catch {
    app.p = app.a = app.v = null;
    failed();
    render();
  }
}
boot();
