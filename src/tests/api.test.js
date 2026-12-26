import { test } from "node:test";
import assert from "node:assert/strict";
import { connection, baseURL, ticketURL } from "../io/api.js";
import { normalize } from "../import/normalize.js";
const key = "test-only-key";
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const endpoint = "https://example.invalid/redmine/";
const scope = { projectId: "23", version: 2, type: 3 };
const session = (
  fn,
  service = "redmine",
  signal = new AbortController().signal,
  progress = () => {},
) => connection(service, endpoint, key, fn).session(signal, progress);
for (const service of ["backlog", "redmine"])
  test(service + " 、全状態205件と認証ヘッダー", async () => {
    const bl = service === "backlog",
      offsets = [],
      progress = [];
    const api = session(
      (url, options) => {
        assert.equal(options.method, "GET");
        assert.equal(options.credentials, "omit");
        assert.equal(options.redirect, "error");
        assert.equal(
          options.headers[bl ? "Backlog-API-Key" : "X-Redmine-API-Key"],
          key,
        );
        assert.ok(!url.href.includes(key));
        assert.ok(url.href.startsWith(endpoint));
        if (url.pathname.includes("/users/"))
          return json(bl ? { id: 1 } : { user: { id: 1 } });
        if (url.pathname.includes("/projects")) {
          const projects = [
            { id: 23, name: "架空", projectKey: "PJ", identifier: "PJ" },
          ];
          return json(bl ? projects : { projects, total_count: 1 });
        }
        if (url.pathname.endsWith("count")) return json({ count: 205 });
        const params = url.searchParams;
        assert.equal(params.get(bl ? "projectId[]" : "project_id"), "23");
        if (!bl) {
          assert.equal(params.get("status_id"), "*");
          assert.equal(params.get("subproject_id"), "!*");
        }
        const offset = +params.get("offset");
        offsets.push(offset);
        const rows = Array.from(
          { length: Math.min(100, 205 - offset) },
          (_, i) => ({
            id: offset + i + 1,
            status: { name: i ? "完了" : "処理中" },
            subject: "確認",
            summary: "確認",
            issueKey: bl ? "PJ-" + (offset + i + 1) : undefined,
          }),
        );
        return json(bl ? rows : { issues: rows, total_count: 205, offset });
      },
      service,
      undefined,
      (m) => progress.push(m),
    );
    assert.equal((await api.projects())[0].projectId, "23");
    const batch = await api.fetchPages(scope);
    assert.deepEqual(offsets, [0, 100, 200]);
    assert.match(progress.at(-1), /205 \/ 205/);
    const data = normalize(batch.raw, {});
    assert.equal(data.items.length, 205);
    assert.equal(data.items[1].status, "done");
    assert.ok(!JSON.stringify(batch).includes(key));
  });
test("実返却数でページングし明細・再開・延期履歴の対応を取得", async () => {
  const api = session((url) => {
    if (url.pathname.endsWith("issue_statuses.json"))
      return json({
        issue_statuses: [
          { id: 1, name: "完了" },
          { id: 2, name: "作業中" },
        ],
      });
    if (url.pathname.endsWith("time_entries.json"))
      return json({
        total_count: 1,
        time_entries: [
          {
            id: 1,
            user: { name: "担当1" },
            issue: { id: 1 },
            hours: 0.5,
            spent_on: "2026-12-01",
          },
        ],
      });
    if (url.pathname.endsWith("issues.json")) {
      const offset = +url.searchParams.get("offset");
      return json({
        offset,
        total_count: 2,
        issues: [{ id: offset + 1, subject: "例" }],
      });
    }
    const id = Number(url.pathname.match(/(\d+)\.json/)[1]);
    return json({
      issue: {
        id,
        journals: [
          {
            id: 50,
            notes: "再検証",
            created_on: "2026-12-02T02:00:00Z",
            details: [
              { name: "status_id", old_value: "1", new_value: "2" },
              {
                name: "due_date",
                old_value: "2026-12-03",
                new_value: "2026-12-05",
              },
            ],
          },
        ],
      },
    });
  });
  const data = await api.fetchPages({ ...scope, detail: true, work: true });
  assert.equal(data.raw[0].actualSec, 0.5);
  assert.equal(data.work[0].seconds, 1800);
  assert.equal(data.raw[0].events[0].before, "完了");
  assert.equal(data.raw[0].events[1].field, "due");
  assert.equal(data.raw.length, 2);
});
test("認証・権限・HTML・0件・重複・変動・途中失敗を確定させない", async () => {
  for (const [status, code] of [
    [401, /E201/],
    [403, /E201/],
    [404, /E202/],
    [200, /E202/],
    [500, /E204/],
  ]) {
    const api = session(
      () =>
        new Response("private", { status, headers: { "Retry-After": "120" } }),
    );
    await assert.rejects(api.fetchPages(scope), code);
  }
  const first = (json) => ({
    total_count: 2,
    issues: [{ id: 1, subject: "例" }],
    ...json,
  });
  for (const invalid of [
    { total_count: 0, issues: [] },
    first({}),
    first({ issues: [] }),
    first({ total_count: 3 }),
  ]) {
    const api = session((url) =>
      json(url.searchParams.get("offset") === "0" ? first({}) : invalid),
    );
    await assert.rejects(api.fetchPages(scope), /E205/);
  }
  await assert.rejects(
    session(() => json({ total_count: 0, issues: [] })).fetchPages(scope),
    /E205/,
  );
  await assert.rejects(
    session((url) => {
      if (+url.searchParams.get("offset")) throw Error(key);
      return json(first({}));
    }).fetchPages(scope),
    /E203/,
  );
});
test("中断・429の回数上限・詳細のみ権限不足", async () => {
  const ctl = new AbortController();
  await assert.rejects(
    session(
      () => {
        ctl.abort();
        return json({});
      },
      "redmine",
      ctl.signal,
    ).fetchPages(scope),
    { name: "AbortError" },
  );
  let tries = 0;
  await assert.rejects(
    session(() => {
      tries++;
      return new Response("", { status: 429, headers: { "retry-after": "0" } });
    }).fetchPages(scope),
    /E204/,
  );
  assert.equal(tries, 3);
  const data = await session((url) =>
    url.pathname.endsWith("issues.json")
      ? json({ total_count: 1, issues: [{ id: 1, subject: "例" }] })
      : json({}, 403),
  ).fetchPages({ ...scope, detail: true });
  assert.match(data.warning, /閲覧不可/);
});
test("接続先とチケットURLの境界", () => {
  for (const value of [
    "http://example.invalid",
    "https://a:b@example.invalid",
    "https://example.invalid?key=1",
    "javascript:alert(1)",
    "https://example.invalid/#h",
  ])
    assert.throws(() => baseURL(value));
  const src = { service: "redmine", instance: endpoint };
  assert.equal(ticketURL(src, { key: "001" }), endpoint + "issues/001");
  assert.equal(ticketURL(src, { key: "../../evil" }), null);
});
