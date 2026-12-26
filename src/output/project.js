import { validate } from "../domain/project.js";
export function serializeProject(p, savedAt) {
  const {
    project,
    settings,
    tickets,
    snapshots,
    dailySelection,
    plans,
    adjustments,
    events,
    workEntries,
    details,
    active,
  } = p;
  const data = validate({
    schemaVersion: 1,
    savedAt,
    project,
    settings,
    tickets,
    snapshots,
    dailySelection,
    plans,
    adjustments,
    events,
    workEntries,
    details,
    active,
  });
  return JSON.stringify(data, (k, v) =>
    /^(api[-_]?key|authorization|headers|token|credentials|password|__proto__|constructor|prototype)$/i.test(
      k,
    )
      ? undefined
      : v,
  );
}
