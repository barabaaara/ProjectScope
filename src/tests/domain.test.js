import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import iconv from "iconv-lite";
import {
  day,
  iso,
  axis,
  calendar,
  schedule,
  parseDate,
  localDate,
  buildTimeline,
} from "../domain/schedule.js";
import { analyze } from "../domain/analysis.js";
import {
  config,
  defaults,
  validate,
  adjust,
  register,
  commit,
  heading,
  settingsVersion,
} from "../domain/project.js";
import { daily, forecast } from "../domain/capacity.js";
import { comparison, scopeChange, trend } from "../domain/history.js";
import { decodeCsv, parseProject } from "../io/files.js";
import { previewImport } from "../import/reconcile.js";
import {
  readRows,
  normalize,
  guess,
  seconds,
  bp,
  statusOf,
  statusChoices,
  rateOf,
} from "../import/normalize.js";
import { serializeProject } from "../output/project.js";
import {
  arrangeColumns,
  orderFields,
  ordered,
  detailMatch,
  filterName,
  filterOptions,
  filterText,
} from "../domain/rows.js";

const date = "2026-12-08",
  stamp = date + "T10:00:00Z",
  cal = calendar();
const src = { service: "backlog", instance: "local:X", projectKey: "X" };
const base = {
  key: "001",
  title: "開発",
  rawStatus: "処理中",
  start: "2026-12-01",
  due: "2026-12-14",
  estimateSec: "1000",
  actualSec: "640",
  progressBp: "48",
  assigneeId: "担当",
};
function project(
  rows = [base],
  current = null,
  d = date,
  settings = current ? config(current) : defaults(),
  scope = "all",
) {
  return commit(current, previewImport(current, normalize(rows, {})), {
    source: src,
    origin: "csv",
    dataDate: d,
    scope: { label: scope },
    settings,
    observedAt: d + "T10:00:00Z",
    name: "確認",
  });
}
test("両文字コード、引用符内の改行・カンマ、先頭ゼロ、BOM", () => {
  const input = readFileSync("tests/fixtures/backlog.csv", "utf8");
  for (const bytes of [
    Buffer.from(input),
    Buffer.from("\ufeff" + input),
    iconv.encode(input, "cp932"),
  ]) {
    const data = decodeCsv(bytes);
    const v = normalize(readRows(data, guess(data.header)), {});
    assert.equal(v.count, 6);
    assert.equal(v.items[0].key, "PJ-001");
    assert.match(v.items[0].title, /帳票,設計\r?\n確認/);
    assert.equal(v.items[3].status, "review");
  }
  assert.throws(() => decodeCsv(Buffer.from('a,b\n"oops,1')), /E101/);
});
test("時間・パーセント・年月日の厳格変換", () => {
  assert.equal(seconds("0"), 0);
  assert.equal(seconds("1:30"), 5400);
  assert.equal(seconds("0.0005"), 2);
  assert.equal(seconds("1時間5分"), 3900);
  assert.equal(seconds("90分"), 5400);
  for (const x of ["", "-1", "Infinity", "1:99", "9".repeat(30)])
    assert.equal(seconds(x), null);
  assert.equal(bp("1"), 100);
  assert.equal(bp(100.1), null);
  assert.equal(bp("0%"), 0);
  assert.equal(parseDate("2026/2/29"), null);
  assert.equal(parseDate("2026/2/1 09:00"), "2026-02-01");
  assert.equal(localDate("2026-01-01T15:00:00Z"), "2026-01-02");
});
test("採否と重複、競合選択、部分的な欠損", () => {
  const raw = [
    base,
    base,
    { ...base, key: "" },
    {
      ...base,
      key: "2",
      rawStatus: "保留中",
      due: "2026-10-01",
      actualSec: -1,
    },
  ];
  const v = normalize(raw, {});
  assert.equal(v.count, v.items.length + v.excluded + v.duplicate);
  assert.equal(v.duplicate, 1);
  assert.equal(v.items[1].actualSec, null);
  assert.equal(v.items[1].status, "active");
  assert.equal(v.conflicts.length, 0);
  const conflict = [base, { ...base, title: "別" }];
  assert.equal(normalize(conflict, {}).conflicts[0].resolved, false);
  assert.equal(normalize(conflict, {}, { "001": 3 }).items[0].title, "別");
  assert.throws(() => project([]), /E102/);
});
test("イナズマ線の営業日境界・端数・日週月補間", () => {
  assert.equal(cal.between(base.start, base.due), 10);
  for (const [rate, pos] of [
    [0, 1],
    [0.3, 4],
    [0.45, 7.5],
    [0.6, 9],
    [0.8, 11],
    [1, 15],
  ]) {
    const line = schedule(base, date, cal, rate, "active");
    assert.equal(line.point, day("2026-12-01") + pos - 1);
    assert.equal(line.planned, 0.6);
  }
  assert.equal(schedule(base, date, cal, null, "active").point, null);
  assert.equal(schedule(base, date, cal, 0.3, "done").point, day(date) + 1);
  assert.equal(
    schedule(base, "2026-12-15", cal, 1, "active").point,
    day("2026-12-15"),
  );
  assert.equal(
    schedule(base, "2026-12-05", cal, 0.4, "active").point,
    day("2026-12-06"),
  );
  assert.equal(
    schedule(
      { ...base, start: "2026-12-05", due: "2026-12-06" },
      date,
      cal,
      1,
      "done",
    ).point,
    null,
  );
  const n = day("2026-12-07") + 0.5;
  assert.equal(axis(base.start, base.due, "week").x(n), 1 + 0.5 / 7);
  assert.equal(axis(base.start, base.due, "month").x(n), 6.5 / 14);
});
test("期限と休日、曜日より個別日優先", () => {
  const item = { ...base, due: "2026-12-04" };
  for (const [d, lag] of [
    ["04", null],
    ["05", 0],
    ["07", 1],
  ]) {
    const t = analyze(project([item], null, "2026-12-" + d)).tasks[0];
    assert.equal(t.lag, lag);
    assert.equal(t.today, d === "04");
  }
  const c = calendar({
    weekend: [6, 7],
    holidays: ["2026-12-04"],
    exceptions: [
      { date: "2026-12-04", work: true },
      { date: "2026-12-07", work: false },
    ],
  });
  assert.equal(c.diff("2026-12-04", date), 1);
  assert.equal(c.work(day("2026-12-04")), true);
});
test("親合計と絞り込みで分母が変わらない", () => {
  const p = project([
    base,
    ...[2, 2, 4, 2, 40].map((n, i) => ({
      ...base,
      key: String(i + 2),
      parent: "001",
      estimateSec: n,
      rawStatus: i === 4 ? "未着手" : "完了",
    })),
  ]);
  const a = analyze(p);
  assert.equal(a.m.completion, 0.8);
  assert.equal(a.m.doneShare, 0.2);
  assert.equal(a.m.bac, 50 * 3600);
  assert.equal(
    a.tasks.filter((t) => detailMatch(t, { status: "new" })).length,
    1,
  );
  assert.equal(
    ordered(a.tasks, { collapsed: new Set([a.tasks[0].taskId]) }).length,
    1,
  );
  assert.equal(a.m.completion, 0.8);
});
test("期限のない親のバーは、子孫の最初の開始日から最後の期限日まで", () => {
  const row = (key, parent, start, due, rest = {}) => ({
    ...base,
    key,
    parent,
    start,
    due,
    ...rest,
  });
  const rows = [
    row("P", "", "", "", { rawStatus: "完了", progressBp: "" }),
    row("P1", "P", "2026-12-03", "2026-12-04"),
    // 孫の期間も含める。開始日・期限日の片方だけの登録も、その日付を使う。
    row("P2", "P", "2026-12-07", ""),
    row("P21", "P2", "2026-12-02", "2026-12-09", { rawStatus: "完了" }),
    row("P22", "P2", "", "2026-12-11"),
    // 日程が逆転した子は除く。
    row("P3", "P", "2026-12-31", "2026-11-01"),
    // 親に期限があれば、子がはみ出しても登録した日程で描く。
    row("Q", "", "2026-12-01", "2026-12-04"),
    row("Q1", "Q", "2026-12-01", "2026-12-14"),
    // 期間が決まらない親と、子のない課題には描かない。
    row("R", "", "2026-12-01", ""),
    row("R1", "R", "2026-12-01", ""),
  ];
  const a = analyze(project(rows)),
    find = (key) => a.all.find((t) => t.key === key),
    scale = axis("2026-12-01", "2026-12-31"),
    line = (tasks) =>
      Object.fromEntries(
        buildTimeline(ordered(tasks, {}), scale, date).map((r) => [
          r.task.key,
          r,
        ]),
      );
  const all = line(a.tasks);
  assert.deepEqual(all.P.bar, [1, 11]);
  assert.deepEqual(all.P2.bar, [1, 11]);
  assert.deepEqual(all.Q.bar, [0, 4]);
  for (const k of ["P22", "P3", "R", "R1"]) assert.equal(all[k].bar, null, k);
  // 子を持つ課題だけを親の形で描く。登録した期限や階層の深さは問わない。
  assert.deepEqual(
    Object.keys(all).filter((k) => all[k].parent),
    ["P", "P2", "Q", "R"],
  );
  // 完了した親は期間の終わりまで進捗済み。
  assert.equal(all.P.end, 11);
  // 子を絞り込みで隠しても期間は変わらない。
  assert.deepEqual(line([find("P")]).P.bar, [1, 11]);
  assert.equal(line([find("P")]).P.parent, true);
  // 登録値による判定には影響しない。
  assert.equal(find("P").due, null);
  assert.ok(detailMatch(find("P"), { status: "undated" }));
  assert.ok(find("P2").unknown.includes("期限不明"));
});
test("イナズマ線は親を飛ばしてつなぎ、折れ点のない子と見出しで切る", () => {
  const row = (key, parent, rest = {}) => ({ ...base, key, parent, ...rest });
  const a = analyze(
    project([
      row("A", ""),
      row("A1", "A"),
      // 日程のある親、ない親、入れ子の親が続いても、上下の子をつなぐ。
      row("B", "", { start: "", due: "" }),
      row("B1", "B"),
      row("B11", "B1"),
      row("C", "", { progressBp: "" }),
      row("C1", "C", { progressBp: "", assigneeId: "別" }),
      row("D", ""),
      row("D1", "D", { assigneeId: "別" }),
      row("D2", "D", { assigneeId: "別" }),
    ]),
  );
  const scale = axis("2026-12-01", "2026-12-31"),
    links = (options) => {
      const rows = buildTimeline(ordered(a.tasks, options), scale, date);
      return rows
        .filter((r) => r.point != null)
        .map((r) => (rows[r.prev]?.task.key || "") + ">" + r.task.key)
        .join();
    };
  // 進捗不明の C1 では切る。親の D を挟んでも C1 より上とはつながない。
  assert.equal(links({}), ">A1,A1>B11,>D1,D1>D2");
  // 折りたたんだ親も飛ばす。
  const id = (key) => a.all.find((t) => t.key === key).taskId;
  assert.equal(
    links({ collapsed: new Set([id("B"), id("C")]) }),
    ">A1,A1>D1,D1>D2",
  );
  assert.equal(
    links({ group: "assigneeId", desc: true }),
    ">B11,B11>A1,>D2,D2>D1",
  );
  const parent = a.all.find((t) => t.key === "A").line;
  assert.equal(parent.reason, "親チケット");
  assert.equal(parent.planned, 0.6);
});
test("明細フィルターは項目内がいずれか、項目間がすべて", () => {
  const a = analyze(
    project(
      [
        ["1", "タスク", "処理中", "帳票、共通", "佐藤"],
        ["2", "バグ", "未対応", "共通", "田中"],
        ["3", "タスク", "完了", "", ""],
        ["4", "バグ", "処理中", "帳票", "田中"],
      ].map(([key, type, rawStatus, category, assigneeId]) => ({
        ...base,
        key,
        type,
        rawStatus,
        category,
        assigneeId,
      })),
    ),
  );
  const keys = (filters, rest = {}) =>
    a.tasks
      .filter((t) => detailMatch(t, { ...rest, filters }))
      .map((t) => t.key)
      .join();
  assert.equal(keys({}), "1,2,3,4");
  assert.equal(keys({ type: [] }), "1,2,3,4");
  assert.equal(keys({ rawStatus: ["未対応", "完了"] }), "2,3");
  assert.equal(keys({ category: ["帳票"] }), "1,4");
  assert.equal(keys({ category: ["帳票"], assigneeId: ["田中"] }), "4");
  assert.equal(keys({ assigneeId: [""] }), "3");
  assert.equal(keys({ assigneeId: ["", "佐藤"] }), "1,3");
  assert.equal(keys({ type: ["バグ"] }, { status: "open" }), "2,4");
  assert.equal(keys({ rawStatus: ["!done"] }), "1,2,4");
  assert.equal(keys({ rawStatus: ["!done"], type: ["バグ"] }), "2,4");
  const options = (k, filters) =>
    filterOptions(a.tasks, { filters }, k)
      .map((x) => filterName(x.value) + x.count)
      .join();
  // 状態は未着手・作業中・完了の順。件数はほかの項目の選択だけを反映する。
  assert.equal(options("rawStatus", {}), "完了以外3,未対応1,処理中2,完了1");
  assert.equal(
    options("rawStatus", { rawStatus: ["完了"], type: ["バグ"] }),
    "完了以外2,未対応1,処理中1,完了0",
  );
  // 再取込で候補から消えた値も、選択中は外せるように残す。
  assert.match(options("assigneeId", { assigneeId: ["退任者"] }), /退任者0/);
  assert.equal(
    filterText({ type: ["バグ"], rawStatus: [], assigneeId: ["", "田中"] }),
    "種別=バグ 担当者=未設定・田中",
  );
  assert.equal(filterText({ rawStatus: ["!done"] }), "状態=完了以外");
  assert.equal(a.population, 4);
});
test("運用で追加した状態も判定し、期限超過と進捗の集計に含める", () => {
  for (const [name, status] of [
    ["未対応 (0%)", "new"],
    ["処理中 (20%)", "active"],
    ["処理済み（80％）", "review"],
    ["完了 (100%)", "done"],
    ["着手 (10％)", "active"],
    ["顧客確認中", "active"],
    ["50%", "active"],
    // 完了とは限らない補足は取り除かず、終わっていない作業として残す。
    ["完了（差し戻し）", "active"],
    ["", "unknown"],
    ["3", "unknown"],
  ])
    assert.equal(statusOf(name), status, name);
  assert.equal(statusOf("顧客確認中", { 顧客確認中: "review" }), "review");
  assert.equal(statusOf("着手 (10％)", { "着手 (10％)": "unknown" }), "active");
  assert.equal("unknown" in statusChoices("着手 (10％)"), false);
  assert.equal("unknown" in statusChoices(""), true);
  assert.equal(rateOf("着手 (10％)"), 1000);
  assert.equal(rateOf("着手 (10％)", { "着手 (10％)": 1500 }), 1500);
  assert.equal(rateOf("処理中"), null);
  assert.equal(rateOf("処理中 (120%)"), null);

  // 未分類として保存された案件も、開き直すだけで集計に入る。
  const rows = ["処理中", "処理中 (20%)", "着手 (10％)"].map(
    (rawStatus, i) => ({
      ...base,
      key: "K" + i,
      rawStatus,
      due: "2026-12-04",
      progressBp: "",
    }),
  );
  const p = project(rows, null, date, {
    ...defaults(),
    statusMap: { "処理中 (20%)": "unknown", "着手 (10％)": "unknown" },
  });
  for (const t of p.snapshots[0].observations.slice(1)) {
    t.status = "unknown";
    t.issues.push("状態未分類");
  }
  const a = analyze(p);
  assert.deepEqual(
    a.tasks.map((t) => [t.status, t.late, t.issues.includes("状態未分類")]),
    Array(3).fill(["active", true, false]),
  );
  const c = config(p),
    byStatus = settingsVersion(
      p,
      { ...c, modes: { ...c.modes, progress: "status" } },
      date,
    );
  assert.deepEqual(
    analyze(byStatus).tasks.map((t) => t.r),
    [null, 0.2, 0.1],
  );
});
test("完了以外は名称ではなく判定が完了の状態を除く", () => {
  const list = (rows, map = {}) =>
    analyze(
      project(
        rows.map((rawStatus, i) => ({ ...base, key: "K" + i, rawStatus })),
        null,
        date,
        { ...defaults(), statusMap: map },
      ),
    )
      .tasks.filter((t) =>
        detailMatch(t, { filters: { rawStatus: ["!done"] } }),
      )
      .map((t) => t.rawStatus);
  // Redmine の「終了」も完了。中止や未分類の状態は残す。
  assert.deepEqual(list(["完了", "終了", "処理中", "中止", "保留", ""]), [
    "処理中",
    "中止",
    "保留",
    "",
  ]);
});
test("親子・依存の循環は検出し明細を残す", () => {
  const a = analyze(
    project([
      { ...base, parent: "002", depends: "002" },
      { ...base, key: "002", parent: "001", depends: "001" },
    ]),
  );
  assert.equal(ordered(a.tasks, {}).length, 2);
  assert.ok(a.tasks.some((t) => t.issues.includes("親子循環")));
  assert.ok(a.tasks.some((t) => t.issues.includes("依存循環")));
});
test("EVM と2種類の EAC", () => {
  const { m } = analyze(project());
  assert.equal(m.bac, 3600000);
  assert.equal(m.pv / 3600, 600);
  assert.equal(m.ev / 3600, 480);
  assert.equal(m.planned, 0.6);
  assert.equal(m.actual, 0.48);
  assert.equal(m.gap, -0.12);
  assert.equal(m.sv / 3600, -120);
  assert.equal(m.cv / 3600, -160);
  assert.equal(m.spi, 0.8);
  assert.equal(m.cpi, 0.75);
  assert.equal(m.eac / 3600, 1000 / 0.75);
  assert.equal(m.bottom / 3600, 1160);
});
test("ゼロ・欠損と進捗方式、循環推定の防止", () => {
  const p = project([{ ...base, actualSec: 0 }]);
  assert.equal(analyze(p).m.cpi, null);
  assert.equal(analyze(p).m.ac, 0);
  const a = analyze(project([{ ...base, actualSec: null }]));
  assert.equal(a.m.ac, null);
  assert.equal(a.m.eac, null);
  assert.equal(a.m.actual, 0.48);
  const c = defaults();
  c.modes.progress = "remaining";
  const t = analyze(project([base], null, date, c)).tasks[0];
  assert.equal(t.r, null);
  assert.equal(t.remaining, null);
  c.modes.progress = "done";
  assert.equal(analyze(project([base], null, date, c)).tasks[0].r, 0);
});
test("360h 残・15営業日・3人、増員と移管", () => {
  const m = { rate: 10000, seconds: 21600, meeting: 0 };
  const members = ["A", "B", "C"].map((name) => ({ ...m, name })),
    settings = { members },
    deadline = "2026-12-29";
  const tasks = [{ remaining: 360 * 3600, assigneeId: "A", status: "active" }];
  const before = forecast(tasks, settings, date, cal, deadline);
  const after = forecast(tasks, settings, date, cal, deadline, {
    count: 1,
    seconds: 21600,
    rate: 10000,
    from: "2026-12-09",
    move: 3600,
    source: "A",
    target: "B",
  });
  assert.equal(before.days, 15);
  assert.equal(before.cap / 3600, 270);
  assert.equal(before.shortage / 3600, 90);
  assert.equal(before.delay, 5);
  assert.equal(before.extra, 1);
  assert.equal(after.delay, 0);
  assert.equal(after.shortage, 0);
  assert.equal(after.cap / 3600, 360);
  assert.equal(members.length, 3);
  assert.equal(after.byPerson[1].remaining, 3600);
  assert.throws(() =>
    forecast(tasks, settings, date, cal, deadline, {
      source: "A",
      target: "B",
      move: 361 * 3600,
    }),
  );
  assert.equal(
    daily(
      { ...m, days: { [date]: { leave: 3600, direct: 500 } } },
      day(date),
      cal,
    ),
    500,
  );
  assert.equal(
    forecast(
      tasks,
      { members: [{ ...m, name: "A", rate: 0 }] },
      date,
      cal,
      deadline,
    ).reason,
    "稼働枠なし",
  );
});
test("補正・当初版・改訂版・参照ID・未観測とJSON復元", () => {
  const p = project(),
    a = analyze(p);
  const b = register(p, a, "合意", date, base.due, stamp);
  const c = adjust(
    b,
    a.tasks[0],
    { progressBp: 8000, remainingSec: 100, memo: "非公開" },
    stamp,
  );
  assert.equal(analyze(c).tasks[0].r, 0.8);
  assert.equal(
    analyze(c, { snapshotId: p.active.snapshotId }).tasks[0].r,
    0.48,
  );
  const next = project(
    [{ ...base, due: "2026-12-18", rawStatus: "完了", remoteId: "100" }],
    c,
    "2026-12-10",
  );
  const x = analyze(next);
  assert.equal(x.tasks[0].pending, true);
  assert.equal(x.tasks[0].remaining, 0);
  assert.equal(x.tasks[0].r, 1);
  assert.equal(x.tasks[0].taskId, a.tasks[0].taskId);
  assert.equal(x.tasks[0].original.due, base.due);
  const d = register(next, x, "延長", "2026-12-10", "2026-12-18", stamp);
  const e = validate(
    JSON.parse(serializeProject({ ...d, apiKey: "hidden" }, stamp)),
  );
  assert.equal(e.plans.length, 2);
  assert.equal(e.apiKey, undefined);
  assert.equal(e.adjustments[0].memo, "非公開");
  const last = project([{ ...base, key: "new" }], e, "2026-12-11");
  const z = analyze(last);
  assert.equal(z.m.partial, true);
  assert.equal(scopeChange(last, z).missing.length, 1);
  assert.equal(scopeChange(last, z).removed.length, 0);
  assert.equal(comparison(last, z, "previous").changes.未観測.length, 1);
  assert.equal(trend(last, z, "day")[1].date, "欠測");
});
test("壊れた保存形式や参照先を拒否", () => {
  const p = JSON.parse(serializeProject(project(), stamp));
  for (const mutate of [
    (x) => (x.schemaVersion = 99),
    (x) => (x.active.settingsId = "bad"),
    (x) => (x.snapshots[0].observations[0].progressBp = 10001),
    (x) => x.tickets.push(x.tickets[0]),
    (x) => (x.snapshots[0].dataDate = "2026-02-30"),
  ]) {
    const copy = structuredClone(p);
    mutate(copy);
    assert.throws(() => validate(copy), /E301/);
  }
});
test("保留した補正は値が戻っても自動で再承認しない", () => {
  const p = project(),
    corrected = adjust(p, analyze(p).tasks[0], { progressBp: 8000 }, stamp);
  const changed = project(
    [{ ...base, progressBp: 60 }],
    corrected,
    "2026-12-09",
  );
  const reverted = project([base], changed, "2026-12-10");
  assert.equal(analyze(reverted).tasks[0].r, 0.48);
  assert.equal(analyze(reverted).tasks[0].pending, true);
  const approved = adjust(
    reverted,
    analyze(reverted).tasks[0],
    { progressBp: 8000 },
    stamp,
  );
  assert.equal(analyze(approved).tasks[0].r, 0.8);
});
test("履歴再取得は二重計上しない。取得後も以前の観測を再現", () => {
  const row = {
    ...base,
    events: [
      {
        id: "a",
        at: stamp,
        date,
        field: "due",
        before: "2026-12-04",
        after: "2026-12-07",
      },
      {
        id: "b",
        at: stamp,
        date,
        field: "status",
        before: "完了",
        after: "処理中",
      },
    ],
  };
  const p = project([row]),
    updated = project([row], p, "2026-12-09");
  assert.equal(updated.events.length, 2);
  for (const snapshotId of [p.active.snapshotId, updated.active.snapshotId]) {
    const t = analyze(updated, { snapshotId }).tasks[0];
    assert.equal(t.extensionDays, 1);
    assert.equal(t.extensions.length, 1);
    assert.equal(t.reopens.length, 1);
  }
});
test("設計書の版1最小JSONと旧設定版", () => {
  const json = readFileSync("../docs/03_設計書.md", "utf8")
    .split("```json")[2]
    .split("```")[0];
  const p = validate(JSON.parse(json)),
    c = config(p);
  assert.equal(analyze(p).tasks[0].r, 0.3);
  const next = settingsVersion(
    p,
    { ...c, modes: { ...c.modes, progress: "done" } },
    date,
  );
  assert.equal(analyze(next).tasks[0].r, 0);
  assert.equal(analyze(next, { settingsId: "C1" }).tasks[0].r, 0.3);
});
test("案件の控えは JSON と同じ文字列から復元し、一覧の見出しを作る", () => {
  const p = parseProject(
    readFileSync("../docs/03_設計書.md", "utf8")
      .split("```json")[2]
      .split("```")[0],
  );
  const at = "2026-12-28T00:00:00.000Z",
    text = serializeProject(p, at);
  assert.equal(serializeProject(parseProject(text), at), text);
  assert.throws(() => parseProject("{}"), /E301/);
  assert.throws(() => parseProject("{"), /E301 JSON の形式/);
  assert.deepEqual(heading(p), {
    id: p.project.projectId,
    name: p.project.name,
    source: p.project.source,
    revision: p.project.revision,
    count: p.tickets.length,
    dataDate: p.snapshots[0].dataDate,
    observedAt: p.snapshots[0].observedAt,
  });
});
test("列の設定では、表示していない列を標準の並びの近くに示す", () => {
  const list = arrangeColumns(["key", "r", "title", "assigneeId"]);
  assert.equal(
    list.slice(0, 7).join(),
    "key,r,remaining,lag,level,system,phase",
  );
  assert.deepEqual(
    list.filter((k) => ["title", "rawStatus", "status"].includes(k)),
    ["title", "rawStatus", "status"],
  );
  assert.deepEqual([...list].sort(), Object.keys(orderFields).sort());
});
