const DAY = 86400000;
export const day = (d) => Date.parse(d + "T00:00:00Z") / DAY;
export const iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(day(d) + n);
const weekday = (n) => ((((n + 3) % 7) + 7) % 7) + 1;
export const validDate = (d) =>
  typeof d === "string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(day(d)) &&
  iso(day(d)) === d;
export function localDate(time, timeZone = "Asia/Tokyo") {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(time));
}
export function parseDate(value, zone = "Asia/Tokyo") {
  if (!value) return null;
  const match = String(value)
    .trim()
    .match(
      /^(\d{4})[-/](\d\d?)[-/](\d\d?)(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/,
    );
  if (!match) return null;
  const [, y, m, d, h, min, s, tz] = match,
    date = y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0");
  if (!validDate(date) || +h > 23 || +min > 59 || +s > 59) return null;
  if (!tz) return date;
  const t = Date.parse(
    date + "T" + h.padStart(2, "0") + ":" + min + ":" + (s || "00") + tz,
  );
  return Number.isFinite(t) ? localDate(t, zone) : null;
}
/** Inclusive business-day arithmetic. Personal leave only affects capacity. */
export function calendar({
  weekend = [6, 7],
  exceptions = [],
  holidays = [],
} = {}) {
  const off = new Set(weekend),
    overrides = new Map(holidays.map((d) => [day(d), false]));
  for (const x of exceptions) overrides.set(day(x.date), x.work);
  const work = (n) => overrides.get(n) ?? !off.has(weekday(n));
  const changes = [...overrides].map(([n, on]) => [
    n,
    Number(on) - Number(!off.has(weekday(n))),
  ]);
  function count(a, b) {
    if (a > b) return 0;
    const weeks = Math.floor((b - a + 1) / 7);
    let total = weeks * (7 - off.size);
    for (let n = a + weeks * 7; n <= b; n++) if (!off.has(weekday(n))) total++;
    for (const [n, delta] of changes) if (n >= a && n <= b) total += delta;
    return total;
  }
  function nth(a, b, k) {
    while (a < b) {
      const mid = Math.floor((a + b) / 2);
      const n = count(a, mid);
      if (n >= k) b = mid;
      else {
        a = mid + 1;
        k -= n;
      }
    }
    return a;
  }
  return {
    work,
    count,
    nth,
    between: (a, b) => count(day(a), day(b)),
    diff: (a, b) =>
      a <= b ? count(day(a) + 1, day(b)) : -count(day(b) + 1, day(a)),
  };
}
/** Positions use the UTC day index + fraction, never a local timestamp. */
export function schedule(item, today, cal, progress, status, mode = "even") {
  const { start, due } = item,
    T = day(today),
    S = day(start),
    D = day(due);
  const valid = start && due && start <= due,
    n = valid ? cal.count(S, D) : 0;
  const elapsed = n ? cal.count(S, Math.min(T, D)) : 0;
  const uniform = n ? elapsed / n : null;
  const planned =
    mode === "due" && due && !(start > due) ? Number(T >= D) : uniform;
  let reason = !valid
    ? "日程不明・逆転"
    : !n
      ? "営業日なし"
      : status === "excluded"
        ? "対象外"
        : progress == null
          ? "進捗不明"
          : "";
  if (reason) return { planned, point: null, end: null, reason };
  // Keep exact integral boundaries on the preceding workday (also before weekends).
  const units = n * progress,
    k = Math.round(units),
    integer = Math.abs(units - k) < 1e-10;
  const end = integer
    ? k
      ? cal.nth(S, D, k) + 1
      : cal.nth(S, D, 1)
    : cal.nth(S, D, Math.ceil(units)) + (units % 1);
  const onTime =
    status === "done" ||
    (T < S && status === "new") ||
    (S <= T && T <= D && Math.abs(units - elapsed) < 1e-10);
  return { planned, point: onTime ? T + 1 : end, end, reason };
}
export function axis(from, to, unit = "day") {
  if (!validDate(from) || !validDate(to) || to < from)
    throw Error("表示期間を確認してください");
  const start = day(from),
    end = day(to) + 1,
    cols = [];
  for (let a = start; a < end;) {
    const d = new Date(a * DAY);
    const next =
      unit === "month"
        ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY
        : unit === "week"
          ? a + 8 - weekday(a)
          : a + 1;
    const b = Math.min(next, end);
    cols.push({ a, b, label: iso(a), i: cols.length });
    if (cols.length > 16000)
      throw Error("期間を短くするか週・月に変更してください");
    a = b;
  }
  function x(n) {
    if (n == null) return null;
    let l = 0,
      r = cols.length - 1;
    while (l < r) {
      const m = (l + r) >> 1;
      if (cols[m].b <= n) l = m + 1;
      else r = m;
    }
    const c = cols[l];
    return c.i + (n - c.a) / (c.b - c.a);
  }
  return { cols, x, start, end };
}
export function buildTimeline(rows, scale, asOf) {
  const range = (s, d) =>
    s && d && s <= d ? [scale.x(day(s)), scale.x(day(d) + 1)] : null;
  // イナズマ線をつなぐ、上側の折れ点の行番号。親は飛ばし、見出しと折れ点のない子で切る。
  let above = null;
  return rows.map((row, i) => {
    const t = row.task,
      prev = above;
    if (!t?.isParent) above = t && t.line.point != null ? i : null;
    if (!t) return { ...row, i, point: null };
    const span = t.span || {
      start: t.start,
      due: t.due,
      end: t.currentLine.end,
    };
    return {
      ...row,
      i,
      point: scale.x(t.line.point),
      prev,
      parent: t.isParent,
      bar: range(span.start, span.due),
      base: range(t.original?.start, t.original?.due),
      planBar: range(t.plan?.start, t.plan?.due),
      end: scale.x(span.end),
      forecast: t.finish ? range(addDays(asOf, 1), t.finish) : null,
    };
  });
}
