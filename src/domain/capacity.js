import { day, iso } from "./schedule.js";
export const ratio = (a, b) => (a == null || !b ? null : a / b);
export const sum = (items, get) => items.reduce((a, t) => a + get(t), 0);
export const total = (list, get) =>
  !list.length || list.some((t) => get(t) == null) ? null : sum(list, get);

export function daily(m, d, cal) {
  const slot = m.days?.[iso(d)];
  if ((m.from && day(m.from) > d) || (m.to && day(m.to) < d)) return 0;
  if (slot?.direct != null) return slot.direct;
  if (!cal.work(d)) return 0;
  return Math.max(
    0,
    ((m.seconds - (slot?.leave || 0)) * m.rate) / 10000 -
      (slot?.meeting ?? m.meeting ?? 0),
  );
}
/** Prefix sums support many queries by task deadline and remaining effort. */
export function capacity(members, asOf, cal) {
  const T = day(asOf),
    limit = day(+asOf.slice(0, 4) + 3 + asOf.slice(4)) - T;
  const prefix = [0];
  function ensure(n) {
    for (let i = prefix.length; i <= n; i++)
      prefix.push(prefix[i - 1] + sum(members, (m) => daily(m, T + i, cal)));
  }
  const amount = (date) => {
    if (!date || !members.length) return null;
    const n = Math.max(0, day(date) - T);
    if (n > 36600) return null;
    ensure(n);
    return prefix[n];
  };
  function predict(remaining) {
    if (!(remaining > 0) || !members.length) return null;
    while (prefix.length <= limit && prefix.at(-1) < remaining)
      ensure(Math.min(limit, prefix.length + 29));
    if (prefix.at(-1) < remaining) return null;
    let l = 1,
      r = prefix.length - 1;
    while (l < r) {
      const mid = (l + r) >> 1;
      if (prefix[mid] >= remaining) r = mid;
      else l = mid + 1;
    }
    return iso(T + l);
  }
  return { amount, predict };
}
export function forecast(tasks, settings, date, cal, deadline, trial = {}) {
  const members = [...settings.members];
  if (trial.count)
    for (let i = 1; i <= trial.count; i++)
      members.push({
        name: "支援 " + i,
        from: trial.from,
        seconds: trial.seconds,
        rate: trial.rate,
      });
  const people = new Map(members.map((m) => [m.name, []]));
  for (const t of tasks) {
    const k = t.assigneeId || "未割当";
    if (!people.has(k)) people.set(k, []);
    people.get(k).push(t);
  }
  deadline = trial.deadline || deadline;
  const byPerson = [...people].map(([name, items]) => {
    const pool = capacity(
      members.filter((m) => m.name === name),
      date,
      cal,
    );
    const remaining = items.length ? total(items, (t) => t.remaining) : 0;
    return { name, items, pool, remaining, cap: pool.amount(deadline) };
  });
  if (trial.move) {
    const a = byPerson.find((x) => x.name === trial.source),
      b = byPerson.find((x) => x.name === trial.target);
    if (
      !a ||
      !b ||
      a === b ||
      a.remaining == null ||
      b.remaining == null ||
      a.remaining < trial.move ||
      trial.move < 0
    )
      throw Error("移管元・移管先と移管可能な残工数を確認してください");
    a.remaining -= trial.move;
    b.remaining += trial.move;
  }
  for (const m of byPerson)
    Object.assign(m, {
      load: ratio(m.remaining, m.cap),
      balance:
        m.remaining != null && m.cap != null ? m.cap - m.remaining : null,
      finish: m.pool.predict(m.remaining),
    });
  const pool = capacity(members, date, cal),
    remaining = trial.remaining ?? total(tasks, (t) => t.remaining),
    cap = pool.amount(deadline);
  const days = deadline ? Math.max(0, cal.diff(date, deadline)) : null;
  const balance = remaining != null && cap != null ? cap - remaining : null;
  const shortage = balance == null ? null : Math.max(0, -balance);
  const done = tasks.length && tasks.every((t) => t.status === "done");
  const finish =
    done && tasks.every((t) => t.closed)
      ? tasks
          .map((t) => t.closed)
          .sort()
          .at(-1)
      : pool.predict(remaining);
  const extra = capacity(
    [
      {
        seconds: trial.seconds ?? 21600,
        rate: trial.rate ?? 10000,
        from: trial.from,
      },
    ],
    date,
    cal,
  ).amount(deadline);
  const reason = !tasks.length
    ? "対象なし"
    : remaining == null
      ? "残工数不明"
      : done && !finish
        ? "完了日不明"
        : remaining === 0 && !done
          ? "未完了で残工数ゼロ"
          : !members.length
            ? "要員未設定"
            : !deadline
              ? "納期未設定"
              : cap == null
                ? "納期が計算範囲外"
                : !cap && remaining
                  ? "稼働枠なし"
                  : !finish
                    ? "3年以内に完了不能"
                    : "";
  return {
    days,
    deadline,
    remaining,
    cap,
    balance,
    shortage,
    pace: ratio(remaining, days),
    extra: ratio(shortage, extra),
    finish,
    delay: finish && deadline ? cal.diff(deadline, finish) : null,
    byPerson,
    reason,
  };
}
