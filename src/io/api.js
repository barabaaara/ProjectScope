import { parseDate } from "../domain/schedule.js";
import { seconds } from "../import/normalize.js";
export function baseURL(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !/[?#\\]/.test(value) &&
      !/%2f|%5c/i.test(value)
    )
      return url.href.replace(/\/+$/, "") + "/";
  } catch {}
  throw Error(
    "認証情報・クエリ・断片を含まない HTTPS の接続先を指定してください",
  );
}
export function ticketURL(source, t) {
  try {
    const base = baseURL(source.instance);
    if (!/^[\p{L}\p{N}_-]+$/u.test(t.key)) return null;
    return (
      base +
      (source.service === "backlog" ? "view/" : "issues/") +
      encodeURIComponent(t.key)
    );
  } catch {
    return null;
  }
}
const incomplete = () =>
  Error(
    "E205 件数変動・重複・欠落または0件です。条件を確認して再取得してください",
  );
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve(null);
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
const numeric = (id) => {
  if (!/^\d+$/.test(String(id))) throw incomplete();
  return String(id);
};
/** Keys exist only inside this connection closure, never in a project. */
export function connection(service, instance, key, send = fetch) {
  const base = baseURL(instance),
    bl = service === "backlog";
  if (!key.trim() || !["backlog", "redmine"].includes(service))
    throw Error("接続先とキーを確認してください");
  const header = bl ? "Backlog-API-Key" : "X-Redmine-API-Key";
  function session(signal, progress) {
    async function get(path, params = {}, retry = 0) {
      signal.throwIfAborted();
      const url = new URL(base + (bl ? "api/v2/" : "") + path);
      if (!url.href.startsWith(base)) throw incomplete();
      for (const [k, v] of Object.entries(params))
        if (v !== "" && v != null) url.searchParams.set(k, String(v));
      const timeout = AbortSignal.timeout(30000);
      let res;
      try {
        res = await send(url, {
          method: "GET",
          headers: { [header]: key, Accept: "application/json" },
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([signal, timeout]),
        });
      } catch {
        signal.throwIfAborted();
        throw Error(
          timeout.aborted
            ? "E203 タイムアウト"
            : "E203 通信失敗。接続先・ネットワーク・CORS 許可を確認してください",
        );
      }
      if ([429, 500, 502, 503, 504].includes(res.status)) {
        const h = res.headers.get("retry-after"),
          delay = h
            ? /^\d+$/.test(h)
              ? +h * 1000
              : Date.parse(h) - Date.now()
            : 1000 * (retry + 1);
        if (retry >= 2 || !Number.isFinite(delay) || delay > 10000)
          throw Error(
            "E204 取得制限または一時障害。時間をおいて再取得してください",
          );
        progress("再試行待ち " + Math.ceil(Math.max(delay, 0) / 1000) + "秒");
        await wait(Math.max(0, delay), signal);
        return get(path, params, retry + 1);
      }
      if (res.status === 401)
        throw Error("E201 認証失敗。キーを確認してください");
      if (res.status === 403) throw Error("E201 閲覧権限を確認してください");
      if (res.ok)
        try {
          const obj = await res.json();
          signal.throwIfAborted();
          return obj;
        } catch {
          signal.throwIfAborted();
          if (timeout.aborted) throw Error("E203 タイムアウト");
        }
      throw Error("E202 URL・配置パス・API 設定を確認してください");
    }
    async function pages(path, params, property, label) {
      const result = [],
        seen = new Set();
      let size = bl ? (await get(path + "/count", params)).count : null;
      if (bl && !Number.isSafeInteger(size)) throw incomplete();
      do {
        const offset = result.length;
        const data = await get(path, {
          ...params,
          ...(bl ? { count: 100 } : { limit: 100 }),
          offset,
        });
        const list = bl ? data : data[property];
        if (!bl) {
          if (
            (size != null && data.total_count !== size) ||
            (data.offset != null && data.offset !== offset)
          )
            throw incomplete();
          size = data.total_count;
        }
        if (
          !Array.isArray(list) ||
          (size != null &&
            (!Number.isSafeInteger(size) ||
              offset + list.length > size ||
              (!list.length && offset < size)))
        )
          throw incomplete();
        for (const item of list) {
          const id = numeric(item.id);
          if (seen.has(id)) throw incomplete();
          seen.add(id);
          result.push(item);
        }
        progress(
          label + " " + result.length + " / " + (size ?? "不明") + " 件",
        );
        if (size == null && !list.length) break;
      } while (size == null || result.length < size);
      if (bl && (await get(path + "/count", params)).count !== size)
        throw incomplete();
      return result;
    }
    async function comments(id) {
      const out = [];
      let minId;
      while (true) {
        const batch = await get("issues/" + numeric(id) + "/comments", {
          order: "asc",
          count: 100,
          minId,
        });
        if (!Array.isArray(batch)) throw incomplete();
        for (const v of batch) {
          if (+numeric(v.id) <= minId) throw incomplete();
          minId = +v.id;
          out.push(v);
        }
        if (batch.length < 100) return out;
      }
    }
    async function projects() {
      const user = await get(bl ? "users/myself" : "users/current.json");
      if (!(bl ? user?.id : user?.user?.id))
        throw Error("E202 接続応答の形式が不正です");
      const list = bl
        ? await get("projects")
        : await pages("projects.json", {}, "projects", "案件");
      if (!Array.isArray(list) || !list.length)
        throw Error("E201 閲覧可能な案件がありません");
      return list.map((p) => ({
        projectId: numeric(p.id),
        name: String(p.name),
        projectKey: String(p.projectKey || p.identifier || p.id),
        service,
        instance: base,
      }));
    }
    async function fetchPages(scope, zone = "Asia/Tokyo") {
      const { version, type, detail, work } = scope,
        id = numeric(scope.projectId);
      const params = bl
        ? {
            "projectId[]": id,
            "milestoneId[]": version,
            "issueTypeId[]": type,
            sort: "created",
            order: "asc",
          }
        : {
            project_id: id,
            status_id: "*",
            subproject_id: "!*",
            fixed_version_id: version,
            tracker_id: type,
            sort: "id:asc",
          };
      const issues = await pages(
        bl ? "issues" : "issues.json",
        params,
        "issues",
        "課題",
      );
      if (!issues.length) throw incomplete();
      const raw = [],
        warnings = [],
        entries = [];
      let statuses = new Map();
      if (detail && !bl)
        try {
          statuses = new Map(
            (await get("issue_statuses.json")).issue_statuses.map((s) => [
              String(s.id),
              s.name,
            ]),
          );
        } catch {
          signal.throwIfAborted();
          warnings.push("状態履歴の名称未取得");
        }
      for (let x of issues) {
        if (
          (bl ? x.projectId : x.project?.id) != null &&
          String(bl ? x.projectId : x.project.id) !== id
        )
          throw incomplete();
        let history = null,
          missing = null;
        if (detail) {
          progress("関連情報 " + (raw.length + 1) + " / " + issues.length);
          try {
            if (bl) history = await comments(x.id);
            else {
              const d = (
                await get("issues/" + numeric(x.id) + ".json", {
                  include: "journals,relations,attachments",
                })
              ).issue;
              if (d?.id !== x.id) throw incomplete();
              x = { ...x, ...d };
              history = d.journals ?? null;
            }
          } catch (e) {
            signal.throwIfAborted();
            missing = e.message.startsWith("E201") ? "閲覧不可" : "取得失敗";
            warnings.push("#" + x.id + " " + missing);
          }
        }
        raw.push(convert(x, bl, history, missing, statuses, zone));
      }
      if (work && !bl)
        try {
          const times = await pages(
            "time_entries.json",
            { project_id: id, from: scope.workFrom, to: scope.workTo },
            "time_entries",
            "作業時間",
          );
          for (const e of times)
            entries.push({
              id: numeric(e.id),
              issue: e.issue ? numeric(e.issue.id) : null,
              date: e.spent_on,
              name: e.user?.name,
              seconds: seconds(e.hours),
            });
          if (!scope.workFrom && !scope.workTo) {
            const totals = new Map();
            for (const e of entries)
              if (e.seconds != null)
                totals.set(e.issue, (totals.get(e.issue) || 0) + e.seconds);
            for (const r of raw)
              if (r.actualSec == null && totals.has(r.remoteId))
                r.actualSec = totals.get(r.remoteId) / 3600;
          }
        } catch {
          signal.throwIfAborted();
          warnings.push("作業時間明細未取得");
        }
      signal.throwIfAborted();
      return { raw, work: entries, warning: warnings.join(" / ") };
    }
    return { projects, fetchPages };
  }
  return { session, base, service };
}
const names = (v) =>
  Array.isArray(v) ? v.map((x) => x?.name ?? x).join(",") : (v?.name ?? v);
export function convert(x, bl, log, missing, statuses, zone) {
  const events = [],
    notes = [];
  for (const e of log || []) {
    const at = e.created || e.created_on,
      date = parseDate(at, zone);
    if (e.notes || e.content)
      notes.push(
        at +
          " " +
          (e.user || e.createdUser)?.name +
          "\n" +
          (e.notes || e.content),
      );
    for (const [i, f] of (e.changeLog || e.details || []).entries()) {
      const k = f.field || f.name,
        field = ["status", "status_id"].includes(k)
          ? "status"
          : ["dueDate", "due_date"].includes(k)
            ? "due"
            : k;
      const read = (v) =>
        field === "status" ? (statuses.get(String(v)) ?? names(v)) : names(v);
      if (date)
        events.push({
          id: [x.id, e.id, i].join("-"),
          at,
          date,
          field,
          before: read(f.originalValue ?? f.old_value),
          after: read(f.newValue ?? f.new_value),
        });
    }
  }
  const rel = x.relations,
    custom = Object.fromEntries(
      (x.customFields || x.custom_fields || []).map((f) => [
        f.name,
        names(f.value),
      ]),
    );
  return {
    key: String(x.issueKey || x.id),
    remoteId: String(x.id),
    title: x.summary ?? x.subject,
    description: x.description,
    rawStatus: names(x.status),
    assigneeId: names(x.assignee || x.assigned_to),
    author: names(x.createdUser || x.author),
    resolution: names(x.resolution),
    type: names(x.issueType || x.tracker),
    priority: names(x.priority),
    category: names(x.category),
    milestone: names(x.milestone || x.fixed_version),
    parent: x.parentIssueId ?? x.parent?.id,
    estimateSec: x.estimatedHours ?? x.estimated_hours,
    actualSec: x.actualHours ?? x.spent_hours,
    progressBp: x.done_ratio ?? custom["進捗率"],
    start: x.startDate ?? x.start_date,
    due: x.dueDate ?? x.due_date,
    closed: x.closed_on,
    created: x.created ?? x.created_on,
    updated: x.updated ?? x.updated_on,
    comments: log ? notes : missing,
    events,
    history: log
      ? events.map(
          (e) =>
            e.at +
            " " +
            e.field +
            " " +
            (e.before ?? "") +
            " → " +
            (e.after ?? ""),
        )
      : missing,
    attachments: x.attachments?.map((a) => a.filename ?? a.name) ?? missing,
    relations:
      rel?.map(
        (a) => a.issue_id + " " + a.relation_type + " " + a.issue_to_id,
      ) ?? missing,
    depends: rel
      ?.filter(
        (a) =>
          a.issue_to_id === x.id &&
          ["precedes", "blocks"].includes(a.relation_type),
      )
      .map((a) => a.issue_id)
      .join(","),
    ...Object.fromEntries(
      Object.entries(custom).map(([name, value]) => ["属性 " + name, value]),
    ),
  };
}
