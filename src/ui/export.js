import { buildWorkbook, sheets } from "../output/excel.js";
import { download } from "../io/files.js";
import { ticketURL } from "../io/api.js";
import { labels } from "../import/normalize.js";
import { axis, buildTimeline, day } from "../domain/schedule.js";
import { analyze, dimension, metrics } from "../domain/analysis.js";
import {
  ordered,
  detailMatch,
  orderFields,
  filterText,
} from "../domain/rows.js";
import {
  modal,
  $,
  $$,
  input,
  select,
  icon,
  check,
  yes,
  val,
  planOptions,
  units,
  groups,
  message,
  progressModes,
  dateTime,
  notice,
} from "./utils.js";
const h = (s) => (s == null ? null : s / 3600);
function projectTask(t, a, p) {
  const names = (k) => dimension(t, k).join("・");
  return {
    key: t.key,
    title: t.title,
    rawStatus: t.rawStatus,
    who: t.assigneeId,
    start: t.start,
    due: t.due,
    estimate: h(t.estimateSec),
    actual: h(t.actualSec),
    r: t.r,
    lag: t.lag,
    parent: a.index.get(t.parentId)?.key,
    system: names("system"),
    phase: names("phase"),
    status: labels[t.status],
    started: t.started,
    closed: t.closed,
    remaining: h(t.remaining),
    source: t.source,
    remainSource: t.estimated
      ? "推定"
      : t.adj?.remainingSec != null
        ? "補正"
        : t.remaining == null
          ? "不明"
          : t.status === "done"
            ? "完了"
            : "登録",
    level: t.level,
    risk: [t.risk, ...t.issues].filter(Boolean).join("、"),
    origin: p.project.source.service + " / " + a.snap.origin,
    lineReason: t.line.reason,
    adjusted: t.pending
      ? "保留"
      : t.adj?.progressBp != null || t.adj?.remainingSec != null
        ? "あり"
        : "なし",
    finish: t.finish,
    planStart: t.plan?.start,
    planDue: t.plan?.due,
    planHours: h(t.plan?.estimateSec),
    startLate: t.startLate ? "遅延" : "",
    late: t.late ? "超過" : "",
    cause: names("cause"),
    delayReason: t.adjustment?.delayReason,
    milestone: !!names("milestone"),
    url: ticketURL(p.project.source, t),
  };
}
export function exportModel(p, a, rows, opt) {
  const { m, c, load } = a,
    scale = axis(opt.from, opt.to, opt.unit);
  const details = rows.filter((r) => r.task).map((r) => r.task);
  const plan = planOptions(p)[a.plan?.planId || ""],
    origin = p.project.source.service + " " + a.snap.origin;
  const metadata = [
    p.project.name,
    origin,
    dateTime(a.snap.observedAt, c.timeZone),
    "基準日 " + a.date,
    plan,
    a.snap.scope.label,
  ].join("　");
  const note =
    "EVM " +
    m.ready.length +
    "/" +
    a.population +
    "件" +
    (m.partial ? " 部分集計" : "") +
    "　実績あり " +
    m.ready.filter((t) => t.actualSec != null).length +
    "件";
  const conditions = [
    opt.scope,
    "分析 " + a.population + "件 / 明細 " + details.length + "件",
    note,
    c.modes.planned === "due" ? "期限一括" : "営業日均等",
    progressModes[c.modes.progress],
    "残推定 " + details.filter((t) => t.estimated).length + "件",
    "補正 " +
      details.filter(
        (t) => t.adj?.progressBp != null || t.adj?.remainingSec != null,
      ).length +
      "件",
    "不足・要確認 " +
      details.filter((t) => t.issues.length || t.unknown.length).length +
      "件",
    "空欄＝不明・対象外・分母0",
    a.snap.completeness === "complete" ? "" : "一部未取得",
  ].join("　");
  const summary = [
    ["分析対象", a.population, "件"],
    ["出力明細", details.length, "件"],
    ["件数進捗", m.completion, "%", "0.0%"],
    ["予定", m.planned, "%", "0.0%", note],
    ["実績", m.actual, "%", "0.0%", note],
    ["乖離", m.gap == null ? null : 100 * m.gap, "pt", "0.0"],
    ...["bac", "pv", "ev", "ac", "sv", "cv", "eac", "etc", "vac", "bottom"].map(
      (k) => [
        k === "bottom" ? "積上げ EAC" : k.toUpperCase(),
        h(m[k]),
        "h",
        "0.0",
        note,
      ],
    ),
    ["SPI", m.spi, "倍", "0.00", "EV / PV"],
    ["CPI", m.cpi, "倍", "0.00", "EV / AC"],
    ["期限超過", m.late.length, "件"],
    ["着手遅延", m.startLate.length, "件"],
    ["残工数", h(load.remaining), "h", "0.0"],
    ["不足", h(load.shortage), "h", "0.0", load.reason],
    [
      "完了予測",
      load.finish,
      "日",
      "yyyy-mm-dd",
      load.reason || "均等分担による概算",
    ],
    ["予測遅延", load.delay, "営業日"],
  ];
  const systems = [
    ...new Set(
      m.set.flatMap((t) =>
        dimension(t.plan, "system").length ? dimension(t.plan, "system") : [""],
      ),
    ),
  ].map((k) => {
    const r = metrics(
      m.set.filter((t) =>
        k
          ? dimension(t.plan, "system").includes(k)
          : !dimension(t.plan, "system").length,
      ),
    );
    return [
      k || "未設定",
      r.set.length,
      r.planned,
      r.actual,
      r.late.length,
      r.ready.length,
    ];
  });
  const output = buildTimeline(rows, scale, a.date).map(
    ({ task, label, point, prev, parent, bar, base, forecast, end }) => ({
      task: task ? projectTask(task, a, p) : null,
      label,
      point,
      prev,
      parent,
      bar,
      base,
      forecast,
      end,
    }),
  );
  return {
    ...opt,
    rows: output,
    cols: scale.cols.map((c) => ({
      ...c,
      off: opt.unit === "day" && !a.cal.work(c.a),
    })),
    asOf: scale.x(day(a.date) + 1),
    metadata,
    conditions,
    summary,
    systems,
    risks: m.risk.map((t) => ({
      title: t.title,
      key: t.key,
      level: t.level,
      risk: t.risk,
    })),
  };
}
export function exportDialog(app) {
  const { v, p } = app;
  const d = modal(
    "Excel 出力",
    `<div class="form">
 ${select("target", "出力対象", { view: "現在の絞り込み", all: "案件全件" })}
 ${select("outDate", "基準日", Object.fromEntries(p.snapshots.map((s, i) => [s.snapshotId, s.dataDate + " ・ " + (i + 1)])), app.a.snap.snapshotId)}
 ${select("outPlan", "計画版", planOptions(p), app.a.plan?.planId)}
 ${input("outFrom", "期間開始", v.from, "date")}${input("outTo", "期間終了", v.to, "date")}${select("outUnit", "単位", units, v.unit)}
 ${select("outSort", "並び順", orderFields, v.sort)}${select("outGroup", "分類", groups, v.group)}${select("paper", "横向き", { A4: "A4", A3: "A3" })}</div>
 <h4>表示オプション</h4><div class="row">${check("outDesc", "降順", v.desc)}${check("completed", "完了含む", true)}${check("hiddenRows", "折りたたみ含む", true)}${check("outLight", "イナズマ線", v.light)}${check("outBase", "当初計画", v.base)}${check("outForecast", "予測", v.predict)}${check("links", "チケットリンク")}</div>
 <h4>出力シート</h4><div class="row">${sheets.map((k, i) => check("sheet" + i, k, true)).join("")}</div>
 <details><summary>一覧の追加列</summary><div class="row">${check("parentField", "親・分類", true)}${check("planField", "比較計画", true)}${check("datesField", "実着手・完了・予測", true)}</div></details>
 ${input("outName", "ファイル名", "ProjectScope_" + p.project.name + "_" + app.a.date)}
 <p>説明・コメント・私的メモ・試算は含みません。遅延理由（報告用）と起因は遅延一覧に含みます。</p><div class="info" id="outInfo"></div>`,
    `<button class="primary" id="generate">${icon("download")}生成して保存</button>`,
  );
  let selection;
  function update() {
    try {
      message("");
      const all = val("target") === "all",
        snapshotId = val("outDate"),
        planId = val("outPlan");
      const a = analyze(p, {
        snapshotId,
        scope: all ? {} : v.scope,
        planId,
        settingsId:
          snapshotId === app.a.snap.snapshotId ? app.a.c.settingsId : undefined,
      });
      const list = a.tasks.filter(
        (t) =>
          (all || detailMatch(t, v)) &&
          (yes("completed") || t.status !== "done"),
      );
      const rows = ordered(list, {
        tree: v.tree,
        sort: val("outSort"),
        desc: yes("outDesc"),
        group: val("outGroup"),
        collapsed: yes("hiddenRows") ? new Set() : v.collapsed,
      });
      const opt = {
        selected: sheets.map((_, i) => yes("sheet" + i)),
        unit: val("outUnit"),
        from: val("outFrom"),
        to: val("outTo"),
        paper: val("paper"),
        base: yes("outBase"),
        light: yes("outLight"),
        predict: yes("outForecast"),
        links: yes("links"),
        scope: all
          ? "案件全件"
          : "絞込 " +
            Object.values(v.scope.values || {})
              .flat()
              .join("・") +
            " " +
            filterText(v.filters) +
            " " +
            (v.status || "") +
            (v.keyword ? " 検索あり" : "") +
            (v.ids ? " 指標内訳" : ""),
        hide: [
          ...(yes("parentField") ? [] : ["parent", "system", "phase"]),
          ...(yes("planField") ? [] : ["planStart", "planDue", "planHours"]),
          ...(yes("datesField") ? [] : ["started", "closed", "finish"]),
        ],
      };
      const size = axis(opt.from, opt.to, opt.unit).cols.length;
      const count = rows.filter((r) => r.task).length;
      if (!opt.selected.some(Boolean) || !count)
        throw Error("シートと対象条件を確認してください");
      $("#outInfo").textContent =
        "分析 " +
        a.population +
        " 件 / 画面 " +
        app.rows.filter((r) => r.task).length +
        " 件 / 出力 " +
        count +
        " 件 ・ " +
        size +
        " 列　" +
        (size > 45 ? "印刷時は週・月表示を推奨" : "");
      selection = { a, rows, opt, size };
      $("#generate").disabled = false;
    } catch (e) {
      message(e.message);
      $("#generate").disabled = true;
    }
  }
  $(".body", d).onchange = update;
  $("#outDate").onchange = () => {
    const s = p.snapshots.find((x) => x.snapshotId === val("outDate"));
    $("#outPlan").value = s.planId || "";
    $("#outName").value = "ProjectScope_" + p.project.name + "_" + s.dataDate;
  };
  update();
  $("#generate").onclick = async () => {
    update();
    if ($("#generate").disabled) return;
    const { a, rows, opt, size } = selection;
    if (
      opt.selected[1] &&
      size > 45 &&
      !confirm(
        "印刷時に文字が小さくなる場合があります。週・月表示や短い期間に変更せず続けますか？",
      )
    )
      return;
    const info = $("#outInfo");
    try {
      d.oncancel = (e) => e.preventDefault();
      $$("input,button,select", d).forEach((b) => (b.disabled = true));
      const buffer = await buildWorkbook(
        exportModel(p, a, rows, opt),
        (s) => (info.textContent = s),
      );
      download(
        buffer,
        (val("outName") || "ProjectScope").replace(/\.xlsx$/i, "") + ".xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      d.close();
      notice("Excel のダウンロードを開始しました");
    } catch {
      message(
        "E501 " +
          info.textContent +
          " で失敗しました。件数・期間・単位を変更して再試行してください",
      );
    } finally {
      d.oncancel = null;
      $$("input,button,select", d).forEach((b) => (b.disabled = false));
    }
  };
}
