import * as charts from "echarts/core";
import { LineChart, BarChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  DataZoomComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  icon,
  bindTabs,
  esc,
  $,
  $$,
  fmt,
  hours,
  pct,
  badge,
  select,
  input,
  table,
  val,
  notice,
} from "./utils.js";
import { labels, seconds, bp } from "../import/normalize.js";
import { forecast, total, sum, ratio } from "../domain/capacity.js";
import { comparison, scopeChange, trend } from "../domain/history.js";
import { dimension, metrics } from "../domain/analysis.js";
import { addDays, iso } from "../domain/schedule.js";
charts.use([
  LineChart,
  BarChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  DataZoomComponent,
  CanvasRenderer,
]);
export const tabs = {
  progress: "進捗",
  evm: "工数・EVM",
  people: "要員・予測",
  quality: "品質",
  risks: "変更・リスク",
  history: "履歴",
};
const chartList = [];
const chartSize = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const chart = charts.getInstanceByDom(
      /** @type {HTMLElement} */ (entry.target),
    );
    if (
      chart &&
      (chart.getWidth() !== entry.target.clientWidth ||
        chart.getHeight() !== entry.target.clientHeight)
    )
      chart.resize();
  }
});
export function dispose() {
  chartSize.disconnect();
  chartList.splice(0).forEach((c) => c.dispose());
}
function plot(id, names, series, onClick, bar = false, date = false) {
  const element = $("#" + id);
  const chart = charts.init(element);
  chartSize.observe(element);
  const style = getComputedStyle(element);
  const token = (name) => style.getPropertyValue("--" + name).trim();
  const counts = id === "breakdown";
  if (counts) {
    element.setAttribute("role", "img");
    element.setAttribute(
      "aria-label",
      names.map((name, i) => name + " " + series[0][1][i] + " 件").join("、"),
    );
  }
  const palette = [
    "brand",
    "colorPaletteTealBorderActive",
    "colorPaletteLavenderBorderActive",
    "colorPaletteMarigoldForeground2",
  ].map(token);
  chartList.push(chart);
  const option = {
    animation: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    animationDuration: 220,
    animationDurationUpdate: 160,
    textStyle: { fontFamily: style.fontFamily, color: token("secondary") },
    color: counts
      ? [
          "colorNeutralForeground4",
          "brand",
          "colorPaletteLavenderBorderActive",
          "colorStatusSuccessBackground3",
          "colorPaletteMarigoldForeground2",
        ].map(token)
      : palette,
    grid: {
      left: date ? 96 : 44,
      right: 24,
      top: counts ? 28 : 48,
      bottom: counts ? 36 : 60,
    },
    tooltip: { trigger: "axis", renderMode: "richText", confine: true },
    legend: {
      show: !counts,
      top: 4,
      icon: "circle",
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: token("secondary") },
    },
    dataZoom: counts
      ? []
      : [
          { type: "inside" },
          {
            type: "slider",
            height: 12,
            bottom: 8,
            borderColor: token("line"),
            fillerColor: token("colorBrandBackground2Hover"),
          },
        ],
    xAxis: {
      type: "category",
      data: names,
      axisLine: { lineStyle: { color: token("line") } },
      axisTick: { show: false },
      axisLabel: { color: token("secondary"), hideOverlap: true, margin: 12 },
    },
    yAxis: {
      type: "value",
      scale: date,
      minInterval: counts ? 1 : undefined,
      splitLine: { lineStyle: { color: token("subtle-line") } },
      axisLabel: {
        color: token("muted"),
        formatter: (x) => (date ? iso(Math.round(x)) : fmt(x, counts ? 0 : 1)),
      },
    },
    series: series.map(([name, data]) => ({
      name,
      data,
      type: bar ? "bar" : "line",
      colorBy: counts ? "data" : "series",
      label: {
        show: counts,
        position: "top",
        color: token("text"),
        fontWeight: 600,
      },
      itemStyle: bar ? { borderRadius: [4, 4, 0, 0] } : {},
      barMaxWidth: 44,
      symbolSize: 8,
      connectNulls: false,
      tooltip: date
        ? { valueFormatter: (x) => (x == null ? "—" : iso(x)) }
        : undefined,
    })),
  };
  chart.setOption(option);
  chart.on("click", (e) => onClick(e.dataIndex, e.seriesIndex));
}
const metricIcons = {
  予定進捗: "target",
  実績進捗: "progress",
  進捗乖離: "graph",
  件数進捗: "success",
  SPI: "gauge",
  CPI: "gauge",
  期限超過: "late",
  着手遅延: "clock",
  不足工数: "time",
  予測遅延: "forecast",
};
const panel = (title, html) =>
  `<section class="card"><h3>${esc(title)}</h3>${html}</section>`;
const chart = (id) => `<div class="chart" id="${id}"></div>`;
function capacityTable(list) {
  return table(
    ["指標", ...list.map(([k]) => k)],
    [
      ["納期", (x) => x.deadline],
      ["残営業日", (x) => x.days],
      ["残工数", (x) => hours(x.remaining)],
      ["必要ペース / 日", (x) => hours(x.pace)],
      ["可能工数", (x) => hours(x.cap)],
      ["余力", (x) => hours(x.balance)],
      ["不足工数", (x) => hours(x.shortage)],
      ["追加人員換算", (x) => fmt(x.extra, 2, " 人")],
      ["完了予測", (x) => x.finish],
      ["予測遅延（負は余裕）", (x) => fmt(x.delay, 0, " 日")],
      ["条件", (x) => x.reason || "算出可"],
    ].map(([name, f]) => [
      name,
      ...list.map(([, v]) => (typeof f === "function" ? f(v) : "")),
    ]),
  );
}
function peopleTable(load) {
  return table(
    [
      "担当",
      "未完了",
      "作業中",
      "超過",
      "残",
      "枠",
      "負荷",
      "余力",
      "完了予測",
    ],
    load.byPerson.map((m) => [
      m.name,
      m.items.filter((t) => t.status !== "done").length,
      m.items.filter((t) => t.status === "active").length,
      m.items.filter((t) => t.late).length,
      hours(m.remaining),
      hours(m.cap),
      m.cap === 0 && m.remaining ? "稼働枠なし" : pct(m.load),
      hours(m.balance),
      m.finish,
    ]),
  );
}
export function dashboard(app) {
  const { v, p, a } = app,
    { m, load, c, date, current } = a,
    home = v.page === "home",
    page = home ? "home" : v.tab;
  const cards = [],
    callbacks = [],
    bindings = [];
  const drill = (name, list, value, cls = "") => {
    const id = bindings.push(() => app.drill(list, name)) - 1;
    return `<button class="kpi ${cls}" data-drill="${id}"><span>${metricIcons[name] ? icon(metricIcons[name]) : ""}${esc(name)}</span><strong>${esc(value)}</strong></button>`;
  };
  const kpis = (arr) =>
    '<div class="kpis">' +
    arr.map((x) => drill(x[0], x[1], x[2], x[3])).join("") +
    "</div>";
  const prev = comparison(p, a, v.compare);
  const reasons = `<p class="hint">${icon("info")}<span>EVM ${m.ready.length} / ${a.population} 件 ${m.partial ? "（部分集計・参考値）" : ""}　実績工数あり ${m.ready.filter((t) => t.actualSec != null).length} 件　計画 ${c.modes.planned === "due" ? "期限一括" : "営業日均等"}　未分類 ${m.set.filter((t) => t.status === "unknown").length} 件　未観測・対象外等 ${a.absent.length} 件<br>— は対象なし・必要項目不足または分母ゼロ。${esc(load.reason)}　${c.calendar.holidays?.length ? "" : "祝日未登録"}　${esc(a.snap.completeness === "complete" ? "" : a.snap.completeness)}</span></p>`;
  if (home || page === "progress" || page === "evm") {
    cards.push(
      kpis([
        ["予定進捗", m.ready, pct(m.planned)],
        ["実績進捗", m.ready, pct(m.actual), "blue"],
        [
          "進捗乖離",
          m.ready,
          m.gap == null ? "—" : fmt(100 * m.gap, 1, " pt"),
          m.gap < 0 ? "red" : "",
        ],
        ["件数進捗", m.done, pct(m.completion)],
        ["SPI", m.ready, fmt(m.spi, 2)],
        ["CPI", m.ready, fmt(m.cpi, 2)],
        ["期限超過", m.late, m.late.length + " 件", m.late.length ? "red" : ""],
        [
          "着手遅延",
          m.startLate,
          m.startLate.length + " 件",
          m.startLate.length ? "warning" : "",
        ],
        [
          "不足工数",
          current,
          hours(load.shortage),
          load.shortage > 0 ? "red" : "",
        ],
        [
          "予測遅延",
          current,
          fmt(load.delay, 0, " 日"),
          load.delay > 0 ? "red" : "",
        ],
      ]),
    );
    cards.push(reasons);
    const unavailable = m.set.filter(
      (t) =>
        t.plan.estimateSec == null ||
        t.line.planned == null ||
        t.r == null ||
        t.actualSec == null,
    );
    if (unavailable.length || a.absent.length) {
      cards.push(
        `<details><summary>算出できない項目と根拠を確認（${unavailable.length + a.absent.length}件）</summary>${drill("入力不足", unavailable, unavailable.length + " 件")}${table(["課題", "未判定の理由"], [...unavailable.slice(0, 100).map((t) => [t.key, [t.plan.estimateSec == null ? "予定工数" : "", t.line.planned == null ? "日程・営業日" : "", t.r == null ? "進捗率" : "", t.actualSec == null ? "実績工数" : ""].filter(Boolean).join("、") + " 不足"]), ...a.absent.slice(0, 100).map((t) => [t.key, "計画に存在・今回未観測または独立作業外"])])}各区分先頭100件まで。入力不足の全件は明細で確認できます。</details>`,
      );
    }
    if (home || page === "progress") {
      cards.push(
        `<div class="split">${panel("進捗の内訳　" + m.done.length + " / " + a.population + " 件完了", chart("breakdown"))}${panel("確認が必要な課題", riskList(home ? 6 : 12))}</div>`,
      );
      callbacks.push(() => {
        const data = Object.entries(labels).filter(([k]) => k !== "excluded");
        const sets = data.map(([k]) => m.set.filter((t) => t.status === k));
        plot(
          "breakdown",
          data.map((x) => x[1]),
          [["件数", sets.map((x) => x.length)]],
          (i) => app.drill(sets[i], data[i][1]),
          true,
        );
      });
      cards.push(
        panel(
          "観測日の比較",
          `<div class="row">${select("compare", "比較先", { previous: "前回（同範囲）", work: "前営業日", week: "前週", ...Object.fromEntries(Object.keys(p.dailySelection).map((d) => [d, d])) }, v.compare)}
   <strong>${esc(prev.b?.date || "—")} → ${date}　実績差 ${prev.delta == null ? "—" : fmt(prev.delta * 100, 1, " pt")}</strong>${esc(prev.message)}</div>` +
            (prev.changes
              ? kpis(
                  Object.entries(prev.changes).map(([k, t]) => [
                    k,
                    t,
                    t.length + " 件",
                  ]),
                )
              : ""),
        ),
      );
      callbacks.push(
        () =>
          ($("#compare").onchange = () => {
            v.compare = val("compare");
            app.render();
          }),
      );
      cards.push(
        panel(
          "期限・遵守状況",
          kpis([
            [
              "本日期限",
              m.set.filter((t) => t.today),
              m.set.filter((t) => t.today).length + " 件",
            ],
            ["超過率", m.late, pct(m.lateRate)],
            ["遵守率", m.onTime, pct(m.onRate)],
            ["完了日等不明", m.unconfirmed, m.unconfirmed.length + " 件"],
            ["平均遅延", m.late, fmt(m.average, 1, " 日")],
            ["最大遅延", m.late, fmt(m.max, 0, " 日")],
            ["超過分の残工数", m.late, hours(m.lateRemaining)],
          ]) +
            `<p>期限到来済み ${m.past.length} 件。遵守は実完了日が期限日以前の課題です。</p>`,
        ),
      );
      const systems = [
        ...new Set(
          m.set.flatMap((t) =>
            dimension(t.plan, "system").length
              ? dimension(t.plan, "system")
              : [""],
          ),
        ),
      ];
      cards.push(
        panel(
          "システム別（複数分類は重複あり）",
          table(
            ["システム", "対象", "予定", "実績", "EVM 採用", "期限超過"],
            systems.map((k) => {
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
                pct(r.planned),
                pct(r.actual),
                r.ready.length,
                r.late.length,
              ];
            }),
          ),
        ),
      );
    } else {
      cards.push(
        panel(
          "工数・出来高",
          kpis([
            ["当初予定", current, hours(scopeChange(p, a)?.initial)],
            ["最新予定", current, hours(total(current, (t) => t.estimateSec))],
            ["実績合計", m.set, hours(m.actualTotal)],
            ["残工数", current, hours(load.remaining)],
            ["完了分の工数進捗", m.done, pct(m.doneShare)],
            ["BAC", m.ready, hours(m.bac)],
            ["PV", m.ready, hours(m.pv)],
            ["EV", m.ready, hours(m.ev)],
            ["AC", m.ready, hours(m.ac)],
            ["SV", m.ready, hours(m.sv)],
            ["CV", m.ready, hours(m.cv)],
            ["消化率", m.ready, pct(m.spent)],
            ["完了超過", m.over, m.over.length + " 件"],
            ["超過時間", m.over, hours(m.excess)],
            ["完了分超過率", m.done, pct(m.overRate)],
          ]),
        ),
      );
      cards.push(
        panel(
          "完了時工数予測",
          table(
            ["方式", "EAC", "ETC", "VAC"],
            [
              [
                "残工数積上げ",
                hours(m.bottom),
                hours(m.rem),
                hours(m.bottomVac),
              ],
              ["効率継続", hours(m.eac), hours(m.etc), hours(m.vac)],
            ],
          ),
        ),
      );
      const entries = p.workEntries.filter(
        (e) =>
          a.snapshotIds.has(e.snapshotId) &&
          e.date <= date &&
          (!e.taskId || a.index.has(e.taskId)),
      );
      cards.push(
        panel(
          "作業者別の記録",
          entries.length
            ? table(
                ["作業者", "明細数", "記録時間"],
                [
                  ...new Set(
                    entries.map((e) => (e.taskId ? e.name : "課題未指定")),
                  ),
                ].map((n) => {
                  const rows = entries.filter(
                    (e) => (e.taskId ? e.name : "課題未指定") === n,
                  );
                  return [n, rows.length, hours(total(rows, (e) => e.seconds))];
                }),
              )
            : "作業明細未取得。実績は課題単位です。",
        ),
      );
    }
  }
  function riskList(limit) {
    const flags = m.risk
      .slice()
      .sort(
        (x, y) =>
          y.flags[0].level - x.flags[0].level || (y.lag || 0) - (x.lag || 0),
      );
    return (
      `<p>${sum(flags, (t) => t.flags.length)} 警告 / ${flags.length} 件　未判定項目あり ${m.set.filter((t) => t.unknown.length).length} 件</p>` +
      flags
        .slice(0, limit)
        .map(
          (t) =>
            `<button class="riskRow" data-task="${esc(t.taskId)}">${badge(t)}<span>${esc(t.key + "　" + t.title)}<small>${esc(t.risk)}</small></span></button>`,
        )
        .join("") +
      (flags.length > limit
        ? drill("すべての警告", flags, flags.length + " 件")
        : "")
    );
  }
  if (page === "people") {
    const opts = Object.fromEntries(load.byPerson.map((x) => [x.name, x.name])),
      s = v.trial || {};
    const trial =
      s.count != null
        ? forecast(current, c, date, a.cal, load.deadline, s)
        : null;
    const list = [["現状", load]];
    if (trial) list.push(["試算", trial]);
    cards.push(
      panel(
        "要員シミュレーション",
        `<p class="info">${trial ? "試算中 ・ " : ""}最新所属 ${current.length} 件　${date} 終業後から均等分担を仮定。スキル・教育・依存・外部待ちは未反映です。追加換算は標準 6h/日。試算は JSON・Excel に保存されません。</p>
  <div class="form">${input("count", "増員数", s.count ?? 0, "number", 'min="0" max="500"')}${input("support", "支援開始", s.from || addDays(date, 1), "date")}${input("seconds", "1人あたり h/日", s.seconds == null ? 6 : s.seconds / 3600, "number", 'min="0" max="24" step="any"')}${input("rate", "稼働 %", (s.rate ?? 10000) / 100, "number", 'min="0" max="100" step=".01"')}
  ${input("remain", "全体残 h（任意）", s.remaining == null ? "" : s.remaining / 3600, "number", 'min="0" step="any"')}${input("trialDate", "納期", s.deadline || load.deadline, "date")}${select("src", "移管元", opts, s.source)}${select("dest", "移管先", { ...opts, "支援 1": "支援 1（増員時）" }, s.target)}${input("move", "移管 h", (s.move || 0) / 3600, "number", 'min="0" step="any"')}</div>
  <div class="row"><button id="simulate" class="primary">${icon("simulate")}試算する</button><button id="undo">${icon("undo")}元に戻す</button></div>`,
      ),
    );
    cards.push(
      `<div class="split">${panel("完了予測", capacityTable(list))}${panel("担当者別負荷（h）", chart("loadChart"))}</div>`,
    );
    cards.push(panel("現状の稼働枠", peopleTable(load)));
    if (trial)
      cards.push(
        panel("試算後の配分（全体残の上書きは配分外）", peopleTable(trial)),
      );
    callbacks.push(() => {
      const r = (trial || load).byPerson;
      plot(
        "loadChart",
        r.map((m) => m.name),
        ["remaining", "cap"].map((k, i) => [
          i ? "稼働枠" : "残工数",
          r.map((m) => ratio(m[k], 3600)),
        ]),
        (i) => app.drill(r[i].items, r[i].name),
        true,
      );
      $("#simulate").onclick = () => {
        try {
          if (
            $$("#main input").some((e) => !e.checkValidity()) ||
            !val("support") ||
            !val("seconds") ||
            !val("rate") ||
            !val("trialDate")
          )
            throw Error("試算条件と納期を確認してください");
          const trial = {
            count: +val("count"),
            from: val("support"),
            seconds: seconds(val("seconds")),
            rate: bp(val("rate")),
            remaining: seconds(val("remain")),
            deadline: val("trialDate"),
            source: val("src"),
            target: val("dest"),
            move: seconds(val("move")),
          };
          forecast(current, c, date, a.cal, load.deadline, trial);
          v.trial = trial;
          app.render();
        } catch (e) {
          notice(e.message, true);
        }
      };
      $("#undo").onclick = () => {
        v.trial = null;
        app.render();
      };
    });
  }
  if (page === "risks") {
    const sc = scopeChange(p, a);
    cards.push(
      panel(
        "当初計画との比較",
        sc
          ? kpis([
              ["追加", sc.added, sc.added.length + " 件"],
              [
                "追加工数",
                sc.added,
                hours(total(sc.added, (t) => t.estimateSec)),
              ],
              ["対象外化", sc.removed, sc.removed.length + " 件"],
              [
                "対象外工数",
                sc.removed,
                hours(total(sc.removed, (t) => t.estimateSec)),
              ],
              ["未観測", sc.missing, sc.missing.length + " 件"],
              ["見積変更", sc.changed, sc.changed.length + " 件"],
              ["見積差", sc.changed, hours(sc.diff)],
              ["工数増加率", current, pct(sc.rate)],
            ]) +
              table(
                ["起因", "対象", "増減", "待機日数"],
                sc.causes.map(([x, n, h, d]) => [x, n, hours(h), d]),
              )
          : "当初計画なし",
      ),
    );
    if (sc?.removed.length)
      cards.push(
        panel(
          "削減の根拠",
          table(
            ["課題", "理由"],
            sc.removed.map((t) => [
              t.key,
              a.snap.removed?.[t.taskId] ||
                a.index.get(t.taskId)?.resolution ||
                "状態が対象外",
            ]),
          ),
        ),
      );
    cards.push(
      panel(
        "計画の履歴",
        table(
          ["適用日", "理由", "納期", "工数"],
          p.plans.map((x) => [
            x.effectiveOn,
            x.reason,
            x.deadline,
            hours(total(x.items, (t) => t.estimateSec)),
          ]),
        ),
      ),
    );
    cards.push(panel("リスクと根拠", riskList(100)));
    cards.push(
      panel(
        "確定した期限延期",
        table(
          ["課題", "回数", "累計営業日", "当初期限", "最新期限"],
          current
            .filter((t) => t.extensions.length)
            .map((t) => [
              t.key,
              t.extensions.length,
              t.extensionDays,
              t.original?.due,
              t.due,
            ]),
        ),
      ),
    );
  }
  if (page === "quality") {
    const from = v.period || addDays(date, -6),
      within = (d) => d && from <= d && d <= date,
      bugs = current.filter((t) => t.bug),
      done = current.filter((t) => within(t.closed)),
      open = bugs.filter((t) => t.status !== "done");
    const days = a.cal.between(from, date);
    const mean = (k) => {
      const l = done.filter((t) => t[k]);
      return fmt(
        ratio(
          sum(l, (t) => a.cal.diff(t[k], t.closed)),
          l.length,
        ),
        1,
        " 日",
      );
    };
    const q = (k, l) =>
      pct(
        ratio(
          total(current, (t) => t[k]),
          total(current, (t) => t[l]),
        ),
      );
    const history = current.filter((t) => t.events.length),
      reopened = history.filter((t) => t.reopens.some((e) => within(e.date))),
      returned = history.filter((t) => t.returns.some((e) => within(e.date)));
    const completedHistory = history.filter((t) =>
      t.completions.some((e) => within(e.date)),
    );
    const reviews = history.filter(
      (t) => t.reviews.some((e) => within(e.date)) || returned.includes(t),
    );
    const reopenedAfter = completedHistory.filter((t) =>
      t.reopens.some(
        (e) =>
          within(e.date) &&
          t.completions.some((x) => within(x.date) && x.at < e.at),
      ),
    );
    cards.push(
      panel(
        "品質・作業効率",
        input("period", "集計開始 ～ " + date, from, "date") +
          kpis([
            [
              "不具合新規",
              bugs.filter((t) => within(t.created)),
              bugs.every((t) => t.created)
                ? bugs.filter((t) => within(t.created)).length + " 件"
                : "—",
            ],
            [
              "解消",
              bugs.filter((t) => within(t.closed)),
              bugs.every((t) => t.status !== "done" || t.closed)
                ? bugs.filter((t) => within(t.closed)).length + " 件"
                : "—",
            ],
            ["未解決", open, open.length + " 件"],
            [
              "再開回数",
              reopened,
              history.length
                ? sum(
                    reopened,
                    (t) => t.reopens.filter((e) => within(e.date)).length,
                  ) + " 回"
                : "—",
            ],
            [
              "再開率",
              reopenedAfter,
              pct(ratio(reopenedAfter.length, completedHistory.length)),
            ],
            [
              "差し戻し回数",
              returned,
              history.length
                ? sum(
                    returned,
                    (t) => t.returns.filter((e) => within(e.date)).length,
                  ) + " 回"
                : "—",
            ],
            [
              "差し戻し率",
              returned,
              pct(ratio(returned.length, reviews.length)),
            ],
            ["テスト実施率", current, q("run", "tests")],
            ["合格率", current, q("passed", "run")],
            ["エビデンス", current, q("proof", "proofTotal")],
            ["手戻り", current, hours(total(current, (t) => t.reworkSec))],
            ["手戻り率", current, q("reworkSec", "actualSec")],
            ["完了日確認済", done, done.length + " 件"],
            ["期間出来高", done, hours(total(done, (t) => t.estimateSec))],
            [
              "出来高 / 日",
              done,
              hours(
                ratio(
                  total(done, (t) => t.estimateSec),
                  days,
                ),
              ),
            ],
            ["登録から完了", done, mean("created")],
            ["実着手から完了", done, mean("started")],
          ]) +
          `<p>再開率は期間内完了後に再開した課題、差し戻し率はレビュー対象のうち差し戻された課題の割合です。確定イベントあり ${history.length} / ${current.length} 件。履歴や実完了日がない課題は期間集計に含めません。テストは対象全体の登録数です。</p>`,
      ),
    );
    cards.push(
      panel(
        "重大度別の未解決数",
        table(
          ["重大度", "件数"],
          [...new Set(open.map((t) => t.severity))].map((s) => [
            s || "未設定",
            open.filter((t) => t.severity === s).length,
          ]),
        ),
      ),
    );
    cards.push(
      panel(
        "状態滞留・確認待ち",
        table(
          ["番号", "状態", "滞留営業日"],
          current
            .filter((t) => t.status === "review" || t.stay != null)
            .map((t) => [t.key, t.rawStatus, t.stay]),
        ),
      ),
    );
    callbacks.push(
      () =>
        ($("#period").onchange = () => {
          v.period = val("period");
          app.render();
        }),
    );
  }
  if (page === "history") {
    const data = trend(p, a, v.interval);
    const sets = {
      progress: { planned: "予定 %", actual: "実績 %" },
      cost: { pv: "PV", ev: "EV", ac: "AC" },
      amount: { bac: "総量 h", ev: "出来高 h", remaining: "残工数 h" },
      late: { late: "超過件数" },
      finish: { finish: "完了予測日" },
      bug: { created: "不具合発生", closed: "解消" },
    };
    cards.push(
      panel(
        "観測履歴",
        `<div class="row">${select("interval", "期間", { day: "日次", week: "週次", month: "月次" }, v.interval)}${select("series", "系列", { progress: "進捗", cost: "EVM", amount: "総量・残量", late: "遅延", finish: "完了予測", bug: "品質" }, v.series)}</div>` +
          chart("trend") +
          table(
            [
              "観測日",
              "範囲",
              "予定",
              "実績",
              "採用 / 母数",
              "残",
              "遅延",
              "予測",
            ],
            data.map(({ date, b }) =>
              b
                ? [
                    date,
                    b.snap.scope.label,
                    pct(b.m.planned),
                    pct(b.m.actual),
                    b.m.ready.length + " / " + b.population,
                    hours(b.load.remaining),
                    b.m.late.length,
                    b.load.finish,
                  ]
                : [date],
            ),
          ),
      ),
    );
    callbacks.push(() => {
      for (const key of ["interval", "series"])
        $("#" + key).onchange = () => {
          v[key] = val(key);
          app.render();
        };
      plot(
        "trend",
        data.map((x) => x.date),
        Object.entries(sets[v.series]).map(([k, label]) => [
          label,
          data.map((x) =>
            x[k] == null
              ? null
              : x[k] *
                (v.series === "progress"
                  ? 100
                  : ["cost", "amount"].includes(v.series)
                    ? 1 / 3600
                    : 1),
          ),
        ]),
        (i) => {
          const b = data[i].b;
          if (b) {
            app.selectSnapshot(b.snap.snapshotId);
            app.drill(b.m.set, b.date);
          }
        },
        false,
        v.series === "finish",
      );
    });
  }
  $("#main").innerHTML =
    (home
      ? ""
      : `<div class="tabs" id="analysisTabs" role="tablist" aria-label="分析の種類">${Object.entries(
          tabs,
        )
          .map(
            ([k, x]) =>
              `<button id="tab-${k}" aria-controls="analysisPanel" data-tab="${k}" class="${v.tab === k ? "active" : ""}">${x}</button>`,
          )
          .join("")}</div>`) +
    (home
      ? cards.join("")
      : `<div id="analysisPanel" role="tabpanel" aria-labelledby="tab-${v.tab}">${cards.join("")}</div>`);
  if (!home)
    bindTabs($("#analysisTabs"), (b) => {
      v.tab = b.dataset.tab;
      app.render();
    });
  $$("[data-drill]").forEach((b) => (b.onclick = bindings[+b.dataset.drill]));
  $$(".riskRow[data-task]").forEach(
    (b) => (b.onclick = () => app.detail(a.index.get(b.dataset.task), b)),
  );
  callbacks.forEach((fn) => fn());
}
