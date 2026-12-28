import { validDate } from "./schedule.js";
import { sameSource, signature } from "../import/reconcile.js";
import { labels } from "../import/normalize.js";
const uid = () => crypto.randomUUID();
export const defaults = () => ({
  timeZone: "Asia/Tokyo",
  calendar: { weekend: [6, 7], exceptions: [], holidays: [] },
  members: [],
  mappings: {},
  statusMap: {},
  rates: {},
  thresholds: { soon: 3, stale: 5, review: 2, repeat: 2 },
  modes: { progress: "registered", planned: "even", estimate: true },
  deadline: null,
  disabled: [],
  bug: "不具合|バグ|Bug",
  critical: "重大|緊急|Critical",
});
export function config(p, id = p.active.settingsId) {
  const base = defaults(),
    v = p.settings.find((s) => s.settingsId === id);
  return {
    ...base,
    ...v,
    thresholds: { ...base.thresholds, ...v.thresholds },
    modes: { ...base.modes, ...v.modes },
  };
}
export function commit(current, preview, info) {
  if (
    current?.project.revision !== preview.baseRevision ||
    current?.project.projectId !== preview.baseId ||
    !preview.items.length ||
    preview.conflicts.some((x) => !x.resolved)
  )
    throw Error("E102 取込候補を再確認してください");
  const { source, name, origin, dataDate, observedAt, scope, settings, link } =
    info;
  if (current && !sameSource(current.project.source, source) && !link)
    throw Error("E102 別案件のため統合できません");
  const p = current || {
    project: { projectId: uid(), revision: 0 },
    settings: [],
    snapshots: [],
    plans: [],
    events: [],
    details: [],
    workEntries: [],
    adjustments: [],
    dailySelection: {},
    active: { planId: null },
  };
  const settingsId = uid(),
    snapshotId = uid(),
    planId = p.active.planId;
  const details = new Map(p.details.map((d) => [d.taskId, d])),
    events = new Map(p.events.map((e) => [e.id, e])),
    entries = new Map(p.workEntries.map((e) => [e.id, e]));
  const ids = new Map(preview.items.map((t) => [t.remoteId, t.taskId]));
  for (const w of info.work || [])
    if (!w.issue || ids.has(w.issue))
      entries.set(w.id, {
        ...w,
        taskId: ids.get(w.issue) ?? null,
        snapshotId: entries.get(w.id)?.snapshotId ?? snapshotId,
      });
  const observations = preview.items.map(
    ({ detail, events: history, aliases, parent, depends, ...t }) => {
      details.set(t.taskId, { ...detail, taskId: t.taskId, observedAt });
      for (const e of history)
        if (!events.has(e.id))
          events.set(e.id, { ...e, taskId: t.taskId, snapshotId });
      return t;
    },
  );
  const removed = { ...p.snapshots.at(-1)?.removed, ...info.removed };
  for (const t of observations) delete removed[t.taskId];
  const snapshot = {
    snapshotId,
    observedAt,
    dataDate,
    scope,
    settingsId,
    planId,
    origin,
    observations,
    removed,
    extras: info.extras,
    completeness: info.warning || "complete",
    adjustmentCount: p.adjustments.length,
  };
  const selected = p.snapshots.find(
    (x) => x.snapshotId === p.dailySelection[dataDate],
  );
  const dailySelection = { ...p.dailySelection };
  if (!selected || sameScope(selected, snapshot) || info.representative)
    dailySelection[dataDate] = snapshotId;
  return {
    schemaVersion: 1,
    project: {
      ...p.project,
      name,
      source: { ...p.project.source, ...source },
      revision: p.project.revision + 1,
    },
    settings: [
      ...p.settings,
      { ...settings, settingsId, effectiveOn: dataDate },
    ],
    tickets: preview.tickets,
    snapshots: [...p.snapshots, snapshot],
    dailySelection,
    plans: p.plans,
    adjustments: p.adjustments,
    events: [...events.values()],
    workEntries: [...entries.values()],
    details: [...details.values()],
    active: { snapshotId, settingsId, planId },
  };
}
export const sameScope = (a, b) =>
  JSON.stringify(a.scope) === JSON.stringify(b.scope);
export function revise(p, change) {
  return {
    ...p,
    ...change,
    project: {
      ...p.project,
      revision: p.project.revision + 1,
      ...change.project,
    },
  };
}
/** 案件の一覧に出す見出し。 */
export function heading(p) {
  const { projectId, name, source, revision } = p.project,
    { dataDate, observedAt } = p.snapshots.at(-1);
  return {
    id: projectId,
    name,
    source,
    revision,
    count: p.tickets.length,
    dataDate,
    observedAt,
  };
}
export function settingsVersion(p, settings, effectiveOn) {
  const settingsId = uid();
  return revise(p, {
    settings: [...p.settings, { ...settings, settingsId, effectiveOn }],
    active: { ...p.active, settingsId },
  });
}
export function register(
  p,
  analysis,
  reason,
  effectiveOn,
  deadline,
  registeredAt,
) {
  const planId = uid(),
    base = p.plans.at(-1);
  const items = analysis.current.map(
    ({
      taskId,
      key,
      title,
      start,
      due,
      estimateSec,
      dimensions,
      assigneeId,
      parentId,
    }) => ({
      taskId,
      key,
      title,
      start,
      due,
      estimateSec,
      dimensions,
      assigneeId,
      parentId,
    }),
  );
  if (!items.length || !reason.trim() || !validDate(effectiveOn))
    throw Error("対象課題・適用日・理由を確認してください");
  const plan = {
    planId,
    kind: base ? "revision" : "initial",
    from: base?.planId ?? null,
    settingsId: p.active.settingsId,
    items,
    reason,
    effectiveOn,
    deadline,
    registeredAt,
  };
  return revise(p, {
    plans: [...p.plans, plan],
    active: { ...p.active, planId },
  });
}
export function adjust(p, t, values, effectiveAt) {
  const last = p.snapshots.at(-1),
    snapshotId = uid();
  if (!last.observations.some((x) => x.taskId === t.taskId))
    throw Error("最新の課題だけ補正できます");
  const adjustments = [
    ...p.adjustments,
    {
      ...values,
      taskId: t.taskId,
      effectiveAt,
      baseSnapshotId: last.snapshotId,
      signature: signature(t),
    },
  ];
  const derived = {
    ...last,
    snapshotId,
    derivedAt: effectiveAt,
    adjustmentCount: adjustments.length,
    planId: p.active.planId,
    settingsId: p.active.settingsId,
  };
  const dailySelection = { ...p.dailySelection };
  if (dailySelection[last.dataDate] === last.snapshotId)
    dailySelection[last.dataDate] = snapshotId;
  return revise(p, {
    snapshots: [...p.snapshots, derived],
    adjustments,
    dailySelection,
    active: { ...p.active, snapshotId },
  });
}
export function validate(p) {
  const check = (v, msg) => {
    if (!v) throw Error("E301 " + msg);
  };
  const text = (v) => v == null || typeof v === "string";
  const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const str = (v) => typeof v === "string" && v.trim().length > 0;
  const qty = (v, max = Number.MAX_SAFE_INTEGER) =>
    v == null || (Number.isSafeInteger(v) && v >= 0 && v <= max);
  const dates = (...list) => list.every((d) => d == null || validDate(d));
  const stamp = (s) => str(s) && Number.isFinite(Date.parse(s));
  const unique = (list, key) => {
    check(Array.isArray(list), "配列 " + key);
    const ids = new Set(list.map((x) => x[key]));
    check(ids.size === list.length && [...ids].every(str), "識別子 " + key);
    return ids;
  };
  check(p?.schemaVersion === 1, "対応する形式は版 1 です");
  const a = p.project,
    s = a?.source;
  check(
    str(a?.projectId) &&
      str(a.name) &&
      qty(a.revision) &&
      a.revision != null &&
      ["redmine", "backlog"].includes(s?.service) &&
      str(s.instance) &&
      str(s.projectKey) &&
      stamp(p.savedAt),
    "案件・保存日時",
  );
  check(
    !s.instance.startsWith("https:") ||
      /^https:\/\/[^?#@\\]+$/.test(s.instance),
    "接続先",
  );
  const tasks = unique(p.tickets, "taskId"),
    settings = unique(p.settings, "settingsId"),
    plans = unique(p.plans, "planId"),
    snaps = unique(p.snapshots, "snapshotId");
  check(
    snaps.has(p.active?.snapshotId) &&
      settings.has(p.active.settingsId) &&
      (!p.active.planId || plans.has(p.active.planId)),
    "選択版",
  );
  check(
    p.active.snapshotId === p.snapshots.at(-1).snapshotId,
    "最新の観測参照",
  );
  check(
    obj(p.dailySelection) &&
      [p.details, p.adjustments, p.events, p.workEntries].every(Array.isArray),
    "履歴",
  );
  unique(p.details, "taskId");
  unique(p.events, "id");
  unique(p.workEntries, "id");
  for (const x of p.settings) {
    check(
      validDate(x.effectiveOn) &&
        str(x.timeZone) &&
        obj(x.calendar) &&
        Array.isArray(x.members) &&
        obj(x.mappings) &&
        obj(x.thresholds) &&
        obj(x.modes),
      "設定",
    );
    new Intl.DateTimeFormat("ja", { timeZone: x.timeZone });
    const c = x.calendar;
    check(
      Array.isArray(c.weekend) &&
        c.weekend.every((n) => Number.isInteger(n) && n >= 1 && n <= 7) &&
        Array.isArray(c.exceptions) &&
        c.exceptions.every(
          (e) => validDate(e.date) && typeof e.work === "boolean",
        ) &&
        (c.holidays ?? []).every(validDate) &&
        dates(x.deadline),
      "営業日",
    );
    check(
      new Set(c.exceptions.map((e) => e.date)).size === c.exceptions.length,
      "稼働日重複",
    );
    check(
      Object.values(x.thresholds).every(
        (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
      ) && Object.values(x.rates || {}).every((v) => qty(v, 10000)),
      "警告・換算",
    );
    check(
      text(x.bug) &&
        text(x.critical) &&
        Array.isArray(x.disabled ?? []) &&
        Array.isArray(x.ignoreStatuses ?? []),
      "通知設定",
    );
    unique(x.members, "name");
    for (const m of x.members) {
      check(
        m.seconds != null &&
          m.rate != null &&
          qty(m.seconds, 86400) &&
          qty(m.rate, 10000) &&
          qty(m.meeting, 86400) &&
          dates(m.from, m.to) &&
          !(m.from && m.to && m.from > m.to),
        "要員設定",
      );
      for (const [d, v] of Object.entries(m.days || {}))
        check(
          validDate(d) &&
            qty(v.direct, 86400) &&
            qty(v.leave, 86400) &&
            qty(v.meeting, 86400),
          "日別稼働",
        );
    }
    check(
      Object.values(x.statusMap ?? {}).every((v) => Object.hasOwn(labels, v)),
      "状態",
    );
  }
  for (const t of p.tickets)
    check(
      str(t.key) &&
        str(t.title) &&
        Array.isArray(t.aliases) &&
        (!t.parentId || tasks.has(t.parentId)) &&
        t.dependsOn.every((id) => tasks.has(id)),
      "課題",
    );
  for (const x of [...p.snapshots, ...p.plans]) {
    check(settings.has(x.settingsId), "設定参照");
    if (x.snapshotId)
      check(
        validDate(x.dataDate) &&
          stamp(x.observedAt) &&
          obj(x.scope) &&
          (!x.planId || plans.has(x.planId)) &&
          qty(x.adjustmentCount, p.adjustments.length),
        "観測",
      );
    else
      check(
        validDate(x.effectiveOn) &&
          dates(x.deadline) &&
          stamp(x.registeredAt) &&
          (!x.from || plans.has(x.from)),
        "計画",
      );
    for (const [id, reason] of Object.entries(x.removed || {}))
      check(tasks.has(id) && str(reason), "削減根拠");
    const list = x.snapshotId ? x.observations : x.items;
    unique(list, "taskId");
    unique(list, "key");
    check(list.length, "空の観測または計画");
    for (const t of list) {
      check(
        tasks.has(t.taskId) &&
          str(t.key) &&
          str(t.title) &&
          (!t.parentId || tasks.has(t.parentId)) &&
          (t.dependsOn ?? []).every((id) => tasks.has(id)) &&
          obj(t.dimensions) &&
          Object.values(t.dimensions).every(
            (v) => Array.isArray(v) && v.every(str),
          ),
        "課題参照・分類",
      );
      check(
        dates(
          t.start,
          t.due,
          t.created,
          t.closed,
          t.entered,
          t.updated,
          t.started,
        ) &&
          qty(t.estimateSec) &&
          qty(t.actualSec) &&
          qty(t.remainingSec) &&
          qty(t.progressBp, 10000) &&
          qty(t.customBp, 10000),
        "日付・工数・率",
      );
      check(
        [
          t.assigneeId,
          t.author,
          t.block,
          t.resolution,
          t.severity,
          t.remoteId,
        ].every(text) &&
          [
            t.tests,
            t.passed,
            t.run,
            t.proof,
            t.proofTotal,
            t.waiting,
            t.reworkSec,
          ].every((v) => qty(v)) &&
          Array.isArray(t.issues ?? []) &&
          (t.issues ?? []).every(str),
        "属性・実績",
      );
      if (x.snapshotId)
        check(
          Object.hasOwn(labels, t.status) && typeof t.rawStatus === "string",
          "状態",
        );
    }
  }
  const datesById = new Map(p.snapshots.map((x) => [x.snapshotId, x.dataDate]));
  for (const [d, id] of Object.entries(p.dailySelection))
    check(datesById.get(id) === d, "日次代表");
  for (const e of p.events)
    check(
      validDate(e.date) &&
        str(e.at) &&
        (!e.snapshotId || snaps.has(e.snapshotId)),
      "イベント",
    );
  for (const a of p.adjustments)
    check(
      [a.cause, a.delayReason, a.memo, a.reason, a.block].every(text) &&
        tasks.has(a.taskId) &&
        snaps.has(a.baseSnapshotId) &&
        qty(a.progressBp, 10000) &&
        qty(a.remainingSec) &&
        stamp(a.effectiveAt),
      "補正",
    );
  for (const e of [...p.details, ...p.events])
    check(tasks.has(e.taskId), "詳細参照");
  for (const w of p.workEntries)
    check(
      (!w.taskId || tasks.has(w.taskId)) && qty(w.seconds) && validDate(w.date),
      "作業明細",
    );
  return p;
}
