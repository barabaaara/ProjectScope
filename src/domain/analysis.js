import { calendar, schedule, parseDate } from "./schedule.js";
import { capacity, forecast, sum, total, ratio } from "./capacity.js";
import { config } from "./project.js";
import { rateOf, statusOf, unclassified } from "../import/normalize.js";
import { signature } from "../import/reconcile.js";

export const dimension = (t, k) =>
  k === "assigneeId"
    ? t.assigneeId
      ? [t.assigneeId]
      : []
    : k === "cause" && t.cause
      ? [t.cause]
      : t.dimensions?.[k] || [];
export function matches(t, scope) {
  if (t.start && t.due && t.start <= t.due) {
    if ((scope.from && t.due < scope.from) || (scope.to && t.start > scope.to))
      return false;
  } else if (scope.excludeUndated) return false;
  return Object.entries(scope.values || {}).every(([k, values]) => {
    const a = dimension(t, k);
    return (
      !values.length ||
      values.some((v) => (v === "" ? !a.length : a.includes(v)))
    );
  });
}
/** 子孫のすべての課題を通した、最初の開始日と最後の期限日。日程が逆転した課題の日付は使わない。 */
function coverage(children) {
  const dates = (k) =>
    children
      .flatMap((t) => [
        t.start && t.due && t.start > t.due ? null : t[k],
        t.below[k],
      ])
      .filter(Boolean)
      .sort();
  return { start: dates("start")[0] ?? null, due: dates("due").at(-1) ?? null };
}
function adopt(t, c, children) {
  const a = t.adj;
  let source = "状態",
    r = null;
  const remaining = a?.remainingSec ?? t.remainingSec;
  if (t.status === "done" || t.status === "new") {
    r = t.status === "done" ? 1 : 0;
    if (
      [t.progressBp, a?.progressBp].some((v) => v != null && v !== r * 10000) ||
      (r === 1 && remaining > 0)
    )
      t.issues.push("状態と値が矛盾");
  } else if (["active", "review"].includes(t.status)) {
    if (a?.progressBp != null) {
      source = "個人補正";
      r = a.progressBp / 10000;
    } else
      switch (c.modes.progress) {
        case "custom":
          source = "独自属性";
          r = ratio(t.customBp, 10000);
          break;
        case "children": {
          source = "子課題加重";
          const kids = children.filter((k) => k.status !== "excluded");
          const w = total(kids, (k) => k.estimateSec);
          if (w && kids.every((k) => k.r != null))
            r = sum(kids, (k) => k.estimateSec * k.r) / w;
          else if (!kids.length) {
            source = "登録値（末端）";
            r = ratio(t.progressBp, 10000);
          }
          break;
        }
        case "remaining":
          source = "残工数推定";
          if (remaining != null && t.actualSec != null)
            r = ratio(t.actualSec, t.actualSec + remaining);
          break;
        case "status":
          source = "状態換算";
          r = ratio(rateOf(t.rawStatus, c.rates), 10000);
          break;
        case "done":
          source = "完了基準";
          r = 0;
          break;
        default:
          source = "登録値";
          r = ratio(t.progressBp, 10000);
      }
    if (r === 1) t.issues.push("未完了で進捗100%");
  }
  t.source = r == null ? "進捗不明" : source;
  t.r = r;
  t.estimated =
    remaining == null &&
    t.status !== "done" &&
    c.modes.estimate &&
    r != null &&
    t.estimateSec != null;
  t.remaining =
    t.status === "done"
      ? 0
      : t.estimated
        ? t.estimateSec * (1 - r)
        : (remaining ?? null);
}
function history(t, c, cal, date) {
  const changes = t.events.filter((e) => e.field === "status"),
    state = (v) => statusOf(String(v ?? ""), c.statusMap);
  const first = changes.find((e) => state(e.after) === "active");
  if (first) t.started ??= first.date;
  if (t.status === "done")
    t.closed ??= changes.findLast((e) => state(e.after) === "done")?.date;
  else t.closed = null;
  t.entered ??= changes.findLast((e) => state(e.after) === t.status)?.date;
  t.stay = t.entered ? cal.diff(t.entered, date) : null;
  t.reopens = changes.filter(
    (e) =>
      state(e.before) === "done" &&
      ["new", "active", "review"].includes(state(e.after)),
  );
  t.completions = changes.filter((e) => state(e.after) === "done");
  t.reviews = changes.filter((e) => state(e.after) === "review");
  t.returns = changes.filter(
    (e) => state(e.before) === "review" && state(e.after) === "active",
  );
  t.extensions = t.events.filter(
    (e) =>
      e.field === "due" &&
      parseDate(e.after) > parseDate(e.before) &&
      parseDate(e.before),
  );
  t.extensionDays = sum(t.extensions, (e) =>
    cal.diff(parseDate(e.before), parseDate(e.after)),
  );
}
export const riskNames = {
  late: "期限超過",
  start: "着手遅延",
  capacity: "工数不足",
  soon: "期限間近",
  stale: "更新停止",
  review: "確認待ち滞留",
  repeat: "繰り返し延期",
  block: "外部待ち",
  owner: "未割当",
  date: "期限未設定",
  hours: "予定工数不明",
  dependency: "先行課題遅延",
  critical: "重大不具合",
};
function assess(t, c, date, cal, index, pool) {
  const flags = [],
    unknown = [],
    limits = c.thresholds;
  function flag(rule, value = "", level = 1) {
    if (
      !c.disabled.includes(rule) &&
      !(c.ignoreStatuses || []).includes(t.status)
    )
      flags.push({ rule, level, text: riskNames[rule] + value });
  }
  const invalid = t.start && t.due && t.start > t.due,
    active = !["done", "excluded", "unknown"].includes(t.status);
  if (t.status === "unknown") unknown.push(unclassified);
  if (invalid) unknown.push("日付逆転");
  if (active) {
    if (!t.due) {
      flag("date");
      unknown.push("期限不明");
    }
    if (!t.start) unknown.push("開始日不明");
    if (!t.assigneeId) flag("owner");
    if (t.estimateSec == null) flag("hours");
    if (t.late) flag("late", " " + t.lag + "営業日", 2);
    if (t.startLate) flag("start", " " + cal.diff(t.start, date) + "営業日", 2);
    if (t.remaining == null) unknown.push("残工数不明");
    else if (t.remaining === 0) unknown.push("未完了・残工数0");
    if (!pool) unknown.push("稼働条件不明");
    if (t.r == null) unknown.push("進捗不明");
    if (!invalid && t.due > date && cal.diff(date, t.due) <= limits.soon)
      flag("soon", " " + t.due);
    if (pool && !invalid && t.due && t.remaining > 0) {
      const cap = pool.amount(t.due);
      if (cap != null && t.remaining > cap)
        flag(
          "capacity",
          " " + ((t.remaining - cap) / 3600).toFixed(1) + "h",
          2,
        );
    }
    if (t.status === "active") {
      if (!t.updated) unknown.push("更新日不明");
      else if (cal.diff(t.updated, date) >= limits.stale)
        flag("stale", " " + cal.diff(t.updated, date) + "営業日");
    }
    if (t.status === "review") {
      if (t.stay == null) unknown.push("状態変更日不明");
      else if (t.stay >= limits.review) flag("review", " " + t.stay + "営業日");
    }
    if (t.extensions.length >= limits.repeat)
      flag("repeat", " " + t.extensions.length + "回");
    if (t.block) flag("block");
    if (t.dependsOn?.some((id) => index.get(id)?.late)) flag("dependency");
    if (t.bug && c.critical.split("|").includes(t.severity))
      flag("critical", " " + t.severity, 2);
  }
  t.flags = flags.sort((a, b) => b.level - a.level);
  t.unknown = unknown;
  t.level =
    t.status === "excluded"
      ? "対象外"
      : flags[0]?.level === 2
        ? "危険"
        : flags.length
          ? "注意"
          : unknown.length
            ? "判定不可"
            : "正常";
  t.risk = [...flags.map((f) => f.text), ...unknown].join("、");
  t.finish =
    t.status === "done" ? t.closed : (pool?.predict(t.remaining) ?? null);
}
export function metrics(tasks) {
  const set = tasks.filter((t) => t.independent && t.plan);
  const done = set.filter((t) => t.status === "done"),
    ready = set.filter(
      (t) =>
        t.plan.estimateSec != null && t.line.planned != null && t.r != null,
    );
  const w = (t) => t.plan.estimateSec;
  const bac = total(ready, w),
    pv = total(ready, (t) => w(t) * t.line.planned),
    ev = total(ready, (t) => w(t) * t.r),
    ac = total(ready, (t) => t.actualSec);
  const allDone = ready.length && ready.every((t) => t.status === "done");
  const r = total(ready, (t) => t.remaining),
    cpi = ratio(ev, ac);
  const eac = allDone ? ac : ratio(bac, cpi),
    bottom = ac != null && r != null ? ac + r : null;
  const closed = done.filter((t) => w(t) != null && t.actualSec != null),
    over = closed.filter((t) => t.actualSec > w(t));
  const past = set.filter((t) => t.past),
    late = set.filter((t) => t.late);
  const onTime = past.filter((t) => t.closed && t.closed <= t.due);
  const weighted = total(set, w);
  return {
    set,
    done,
    ready,
    partial: ready.length !== set.length,
    completion: ratio(done.length, set.length),
    weighted,
    doneShare: ratio(sum(done, w), weighted),
    bac,
    pv,
    ev,
    ac,
    planned: ratio(pv, bac),
    actual: ratio(ev, bac),
    gap: ratio(ev - pv, bac),
    sv: ev == null ? null : ev - pv,
    cv: ac == null ? null : ev - ac,
    spi: ratio(ev, pv),
    cpi,
    spent: ratio(ac, bac),
    eac,
    bottom,
    etc: eac == null ? null : eac - ac,
    vac: eac == null ? null : bac - eac,
    bottomVac: bottom == null ? null : bac - bottom,
    rem: r,
    over,
    excess: closed.length ? sum(over, (t) => t.actualSec - w(t)) : null,
    overRate: ratio(
      sum(closed, (t) => t.actualSec - w(t)),
      total(closed, w),
    ),
    past,
    late,
    onTime,
    unconfirmed: past.filter(
      (t) => (t.status === "done" && !t.closed) || t.status === "unknown",
    ),
    lateRate: ratio(late.length, past.length),
    onRate: ratio(onTime.length, past.length),
    average: ratio(
      sum(late, (t) => t.lag),
      late.length,
    ),
    max: late.length ? late.reduce((n, t) => Math.max(n, t.lag), 0) : null,
    lateRemaining: total(late, (t) => t.remaining),
    startLate: set.filter((t) => t.startLate),
    risk: set.filter((t) => t.flags.length),
    actualTotal: total(set, (t) => t.actualSec),
  };
}
/**
 * @typedef {{taskId:string,key:string,title:string,rawStatus:string,start:string|null,due:string|null,estimateSec:number|null,actualSec:number|null,progressBp:number|null}} Observation
 * @typedef {{planId:string,kind:string,items:Array<Partial<Observation>>,deadline:string|null}} Plan
 * @typedef {{scope?:object,settingsId?:string,planId?:string,snapshotId?:string}} Selection
 * @param {any} p @param {Selection} selection
 */
export function analyze(p, selection = {}) {
  const { snapshotId = p.active.snapshotId, scope = {} } = selection;
  const snap = p.snapshots.find((x) => x.snapshotId === snapshotId);
  if (!snap) throw Error("観測日がありません");
  const latest = snapshotId === p.active.snapshotId,
    version = latest ? p.active : snap;
  const c = config(p, selection.settingsId || version.settingsId);
  const planId =
    selection.planId === undefined ? version.planId : selection.planId;
  const plan = p.plans.find((x) => x.planId === planId);
  const fixed = new Map(plan?.items.map((t) => [t.taskId, t])),
    original = new Map(p.plans[0]?.items.map((t) => [t.taskId, t]));
  const date = snap.dataDate,
    cal = calendar(c.calendar),
    events = new Map(),
    adj = new Map();
  const snapshotIds = new Set(
    p.snapshots
      .slice(0, p.snapshots.indexOf(snap) + 1)
      .map((s) => s.snapshotId),
  );
  // Reverting a value in a later import does not re-approve a held adjustment.
  const edits = p.adjustments.slice(0, snap.adjustmentCount ?? 0);
  const priorDates = new Map(
    p.snapshots.map((s) => [s.snapshotId, s.dataDate]),
  );
  if (edits.length) {
    const pending = new Set();
    let applied = 0;
    for (const s of p.snapshots) {
      while (applied < (s.adjustmentCount || 0) && applied < edits.length) {
        const a = edits[applied++];
        if (priorDates.get(a.baseSnapshotId) <= date) {
          adj.set(a.taskId, a);
          pending.delete(a.taskId);
        }
      }
      if (adj.size && !s.derivedAt && s.dataDate <= date)
        for (const t of s.observations) {
          const a = adj.get(t.taskId);
          if (a && a.signature !== signature(t)) pending.add(t.taskId);
        }
      if (s === snap) break;
    }
    for (const id of pending) adj.set(id, { ...adj.get(id), held: true });
  }
  for (const e of p.events)
    if (e.date <= date && (!e.snapshotId || snapshotIds.has(e.snapshotId))) {
      if (!events.has(e.taskId)) events.set(e.taskId, []);
      events.get(e.taskId).push(e);
    }
  const children = new Map(),
    index = new Map(),
    pools = new Map(c.members.map((m) => [m.name, capacity([m], date, cal)]));
  const all = snap.observations.map((o) => {
    const a = adj.get(o.taskId),
      pending =
        a &&
        (a.held || a.signature !== signature(o)) &&
        (a.progressBp != null || a.remainingSec != null);
    const status = /^(中止|重複|対応不要|duplicate|wontfix)$/i.test(
      o.resolution,
    )
      ? "excluded"
      : Object.hasOwn(c.statusMap, o.rawStatus) || o.status === "unknown"
        ? statusOf(o.rawStatus, c.statusMap)
        : o.status;
    const t = {
      ...o,
      status,
      issues: (o.issues || []).filter(
        (x) => x !== unclassified || status === "unknown",
      ),
      pending,
      adjustment: a,
      adj: pending ? null : a,
      block: a?.block ?? o.block,
      cause: a?.cause,
      events: (events.get(o.taskId) || []).sort((a, b) =>
        a.at.localeCompare(b.at),
      ),
      original: original.get(o.taskId),
      plan: plan ? fixed.get(o.taskId) : o,
    };
    if (t.parentId) {
      if (!children.has(t.parentId)) children.set(t.parentId, []);
      children.get(t.parentId).push(t);
    }
    history(t, c, cal, date);
    t.bug = dimension(t, "type").some((v) => c.bug.split("|").includes(v));
    const valid = !(t.start && t.due && t.start > t.due);
    t.past = !!(valid && t.due && t.due < date);
    t.late = t.past && !["done", "excluded", "unknown"].includes(status);
    t.lag = t.late ? cal.diff(t.due, date) : null;
    t.startLate = !!(valid && status === "new" && t.start && t.start < date);
    t.today = valid && t.due === date && status !== "done";
    index.set(t.taskId, t);
    return t;
  });
  const waiting = new Map(
    all.map((t) => [t.taskId, children.get(t.taskId)?.length || 0]),
  );
  const queue = all.filter((t) => !waiting.get(t.taskId));
  for (const t of queue) {
    const kids = children.get(t.taskId) || [];
    t.independent = (!kids.length || t.own) && t.status !== "excluded";
    adopt(t, c, kids);
    t.currentLine = schedule(t, date, cal, t.r, t.status, c.modes.planned);
    // 期限のない親は、ガントのバーだけを子孫の期間で描く。判定・集計は登録値のまま。
    t.isParent = kids.length > 0;
    t.below = coverage(kids);
    t.span =
      t.isParent && !t.due
        ? { ...t.below, end: schedule(t.below, date, cal, t.r, t.status).end }
        : null;
    t.line = plan
      ? t.plan
        ? schedule(t.plan, date, cal, t.r, t.status, c.modes.planned)
        : { point: null, planned: null, reason: "計画外" }
      : t.currentLine;
    // 親は子の進捗と重複するため、日程があってもイナズマ線の対象にしない。
    if (t.isParent) t.line = { ...t.line, point: null, reason: "親チケット" };
    assess(t, c, date, cal, index, pools.get(t.assigneeId));
    if (index.has(t.parentId)) {
      waiting.set(t.parentId, waiting.get(t.parentId) - 1);
      if (!waiting.get(t.parentId)) queue.push(index.get(t.parentId));
    }
  }
  if (queue.length !== all.length) throw Error("E301 親子関係が循環しています");
  const tasks = all.filter((t) => matches(plan && t.plan ? t.plan : t, scope));
  const current = all.filter((t) => t.independent && matches(t, scope));
  const m = metrics(tasks);
  const present = new Set(m.set.map((t) => t.taskId));
  const absent = plan
    ? plan.items.filter((t) => matches(t, scope) && !present.has(t.taskId))
    : [];
  const population = m.set.length + absent.length;
  m.partial ||= !!absent.length;
  if (absent.length) {
    m.completion = ratio(m.done.length, population);
    m.weighted = total(
      plan.items.filter((t) => matches(t, scope)),
      (t) => t.estimateSec,
    );
    m.doneShare = m.done.every((t) => t.plan.estimateSec != null)
      ? ratio(
          sum(m.done, (t) => t.plan.estimateSec),
          m.weighted,
        )
      : null;
  }
  const deadline = plan?.deadline || c.deadline;
  const load = forecast(current, c, date, cal, deadline);
  return {
    date,
    snap,
    plan,
    c,
    cal,
    all,
    index,
    tasks,
    current,
    m,
    absent,
    population,
    load,
    scope,
    snapshotIds,
  };
}
