const uid = () => crypto.randomUUID();
export const sameSource = (a, b) =>
  a.service === b.service &&
  a.instance === b.instance &&
  (a.projectId && b.projectId
    ? a.projectId === b.projectId
    : a.projectKey === b.projectKey);
export const signature = (t) =>
  JSON.stringify([
    t.rawStatus,
    t.progressBp,
    t.customBp,
    t.estimateSec,
    t.actualSec,
    t.remainingSec,
  ]);
export function previewImport(current, batch) {
  const tickets = current?.tickets || [],
    byId = new Map(),
    byKey = new Map(),
    identity = new Map(),
    seen = new Set();
  for (const t of tickets) {
    if (t.remoteId) byId.set(t.remoteId, t);
    for (const k of [t.key, ...t.aliases]) byKey.set(k, t);
  }
  const old = current?.snapshots.at(-1),
    previous = new Map(old?.observations.map((t) => [t.taskId, t]));
  let added = 0,
    changed = 0,
    match = 0;
  const catalog = new Map(tickets.map((t) => [t.taskId, t]));
  const items = batch.items.map((item) => {
    const t = { ...item, issues: [...item.issues] };
    if (identity.has(t.key))
      throw Error("E102 同一キーに異なるIDがあります " + t.key);
    const found = (t.remoteId && byId.get(t.remoteId)) || byKey.get(t.key);
    if (
      found &&
      ((t.remoteId && found.remoteId && t.remoteId !== found.remoteId) ||
        (byKey.has(t.key) && byKey.get(t.key) !== found))
    )
      throw Error("E102 元IDとキーの対応が競合しています " + t.key);
    if (found && t.remoteId && !found.remoteId) match++;
    const taskId = found?.taskId ?? uid();
    if (seen.has(taskId) || (t.remoteId && identity.has("id:" + t.remoteId)))
      throw Error("E102 重複ID " + t.key);
    seen.add(taskId);
    identity.set(t.key, taskId);
    const remoteId = t.remoteId || found?.remoteId || null;
    if (remoteId) identity.set("id:" + remoteId, taskId);
    if (!found) added++;
    const p = previous.get(taskId);
    if (
      p &&
      (signature(p) !== signature(t) ||
        p.due !== t.due ||
        p.start !== t.start ||
        p.assigneeId !== t.assigneeId ||
        p.title !== t.title)
    )
      changed++;
    return {
      ...t,
      taskId,
      remoteId,
      aliases: found
        ? [...new Set([...found.aliases, found.key])].filter((k) => k !== t.key)
        : [],
    };
  });
  const ref = (k) => identity.get(k) ?? identity.get("id:" + k);
  for (const t of items) {
    t.parentId = ref(t.parent) || null;
    t.dependsOn = t.depends.map(ref).filter(Boolean);
    if (t.parent && !t.parentId) t.issues.push("親が範囲外");
    if (t.depends.length !== t.dependsOn.length)
      t.issues.push("先行課題が範囲外");
  }
  // Explicit DFS stack avoids recursion overflow on deep imported hierarchies.
  for (const parent of [true, false]) {
    const edges = new Map(
      items.map((t) => [
        t.taskId,
        parent ? (t.parentId ? [t.parentId] : []) : [...t.dependsOn],
      ]),
    );
    const done = new Set(),
      path = new Set(),
      index = new Map(items.map((t) => [t.taskId, t]));
    for (const root of items) {
      if (done.has(root.taskId)) continue;
      const stack = [root.taskId];
      while (stack.length) {
        const id = stack.at(-1),
          arr = edges.get(id);
        path.add(id);
        if (!arr.length) {
          done.add(id);
          path.delete(id);
          stack.pop();
          continue;
        }
        const next = arr.pop();
        if (path.has(next)) {
          const t = index.get(id);
          t.issues.push(parent ? "親子循環" : "依存循環");
          if (parent) t.parentId = null;
          else t.dependsOn = t.dependsOn.filter((v) => v !== next);
        } else if (!done.has(next)) stack.push(next);
      }
    }
  }
  for (const t of items) {
    const {
      taskId,
      key,
      title,
      remoteId,
      aliases,
      parentId,
      dependsOn,
      dimensions,
    } = t;
    catalog.set(taskId, {
      taskId,
      key,
      title,
      remoteId,
      aliases,
      parentId,
      dependsOn,
      dimensions,
    });
  }
  return {
    ...batch,
    items,
    tickets: [...catalog.values()],
    added,
    changed,
    match,
    missing: [...previous.values()].filter((t) => !seen.has(t.taskId)),
    baseRevision: current?.project.revision,
    baseId: current?.project.projectId,
  };
}
