import { analyze, dimension, matches } from "./analysis.js";
import { total, ratio, sum } from "./capacity.js";
import { sameScope } from "./project.js";
import { addDays, day, iso } from "./schedule.js";
export function comparison(p, a, choice) {
  const before = p.snapshots.slice(0, p.snapshots.indexOf(a.snap));
  let prev;
  if (choice === "previous")
    prev = before.findLast((x) => sameScope(x, a.snap));
  else {
    let date = choice;
    if (date === "week") date = addDays(a.date, -7);
    if (date === "work") {
      let n = day(a.date) - 1;
      while (!a.cal.work(n) && n > day(a.date) - 3660) n--;
      date = iso(n);
    }
    prev = p.snapshots.find((x) => x.snapshotId === p.dailySelection[date]);
  }
  if (!prev) return { message: "比較日の記録なし" };
  const b = analyze(p, {
    snapshotId: prev.snapshotId,
    scope: a.scope,
    planId: a.plan?.planId || "",
  });
  const changes = {
    新規超過: [],
    完了解消: [],
    延期解除: [],
    対象外化: [],
    未観測: [],
    延期観測: [],
    再開観測: [],
  };
  for (const t of a.current) {
    const x = b.index.get(t.taskId);
    if (t.late && !x?.late) changes.新規超過.push(t);
    if (x?.due && t.due > x.due) changes.延期観測.push(t);
    if (x?.status === "done" && t.status !== "done") changes.再開観測.push(t);
  }
  for (const x of b.current) {
    const t = a.index.get(x.taskId);
    if (!t) changes.未観測.push(x);
    else if (t.status === "excluded") changes.対象外化.push(t);
    else if (x.late && !t.late) {
      if (t.status === "done") changes.完了解消.push(t);
      else if (t.due > x.due) changes.延期解除.push(t);
    }
  }
  const compatible =
    sameScope(a.snap, prev) &&
    !a.m.partial &&
    !b.m.partial &&
    a.m.actual != null &&
    b.m.actual != null;
  return {
    b,
    changes,
    message: !sameScope(a.snap, prev)
      ? "取得範囲が異なります"
      : !compatible
        ? "欠損・部分集計のため比率比較を保留"
        : "",
    delta: compatible ? a.m.actual - b.m.actual : null,
  };
}
export function scopeChange(p, a) {
  const base = p.plans[0]?.items.filter((t) => matches(t, a.scope));
  if (!base) return null;
  const fixed = new Map(base.map((t) => [t.taskId, t])),
    now = new Map(a.current.map((t) => [t.taskId, t]));
  const added = a.current.filter((t) => !fixed.has(t.taskId)),
    removed = base.filter(
      (t) =>
        a.index.get(t.taskId)?.status === "excluded" ||
        Object.hasOwn(a.snap.removed || {}, t.taskId),
    );
  const missing = base.filter(
    (t) =>
      !a.index.has(t.taskId) && !Object.hasOwn(a.snap.removed || {}, t.taskId),
  );
  const changed = a.current.filter(
    (t) =>
      fixed.has(t.taskId) &&
      t.estimateSec != null &&
      fixed.get(t.taskId).estimateSec != null &&
      t.estimateSec !== fixed.get(t.taskId).estimateSec,
  );
  const initial = total(base, (t) => t.estimateSec),
    latest = total(a.current, (t) => t.estimateSec);
  const change = (t) => t.estimateSec - fixed.get(t.taskId).estimateSec;
  const causes = new Map();
  for (const t of [...added, ...changed]) {
    const name = dimension(t, "cause").join("・") || "未設定";
    if (!causes.has(name)) causes.set(name, []);
    causes.get(name).push(t);
  }
  return {
    added,
    removed,
    missing,
    changed,
    initial,
    latest,
    rate:
      latest == null || missing.length
        ? null
        : ratio(latest - initial, initial),
    diff: sum(changed, change),
    causes: [...causes].map(([k, v]) => [
      k,
      v.length,
      total(v, (t) => (fixed.has(t.taskId) ? change(t) : t.estimateSec)),
      total(v, (t) => t.waiting),
    ]),
  };
}
export function trend(p, a, unit) {
  const group = (d) =>
    unit === "month"
      ? d.slice(0, 7) + "-01"
      : unit === "week"
        ? iso(day(d) - ((day(d) + 3) % 7))
        : d;
  const dates = Object.keys(p.dailySelection)
    .filter((d) => d <= a.date)
    .sort();
  const groups = new Map(dates.map((d) => [group(d), d]));
  const results = [];
  let last;
  for (const [period, d] of groups) {
    const b = analyze(p, { snapshotId: p.dailySelection[d], scope: a.scope });
    const next =
      last &&
      (unit === "month"
        ? iso(
            Date.UTC(+last.period.slice(0, 4), +last.period.slice(5, 7), 1) /
              86400000,
          )
        : addDays(last.period, unit === "week" ? 7 : 1));
    const different =
      last &&
      (!sameScope(last.b.snap, b.snap) ||
        last.b.plan?.planId !== b.plan?.planId);
    if (last && (next !== period || different))
      results.push({ b: null, date: different ? "条件変更" : "欠測" });
    const bugs = b.current.filter((t) => t.bug);
    const within = (x) => x && x >= period && x <= d;
    const point = {
      period,
      date: d,
      b,
      planned: b.m.planned,
      actual: b.m.actual,
      pv: b.m.pv,
      ev: b.m.ev,
      ac: b.m.ac,
      remaining: b.load.remaining,
      bac: b.m.weighted,
      late: b.m.late.length,
      finish: b.load.finish ? day(b.load.finish) : null,
      created: bugs.every((t) => t.created)
        ? bugs.filter((t) => within(t.created)).length
        : null,
      closed: bugs.every((t) => t.status !== "done" || t.closed)
        ? bugs.filter((t) => within(t.closed)).length
        : null,
    };
    results.push(point);
    last = point;
  }
  return results;
}
