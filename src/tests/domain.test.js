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
  settingsVersion,
} from "../domain/project.js";
import { daily, forecast } from "../domain/capacity.js";
import { comparison, scopeChange, trend } from "../domain/history.js";
import { decodeCsv } from "../io/files.js";
import { previewImport } from "../import/reconcile.js";
import {
  readRows,
  normalize,
  guess,
  seconds,
  bp,
} from "../import/normalize.js";
import { serializeProject } from "../output/project.js";
import { ordered, detailMatch } from "../domain/rows.js";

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
  assert.equal(v.items[1].status, "unknown");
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
