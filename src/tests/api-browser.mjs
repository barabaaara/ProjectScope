import { acquire, launch, folder } from "./launch.mjs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { browser, page, errors } = await launch();
const token = "unit-key-not-for-storage";
let stage = "ok",
  requests = 0;
page.on("dialog", (d) => d.accept());
await page.route("https://example.invalid/**", async (r) => {
  const req = r.request(),
    url = new URL(req.url()),
    bl = url.pathname.includes("/api/v2/");
  if (
    req.method() !== "GET" ||
    req.headers()[bl ? "backlog-api-key" : "x-redmine-api-key"] !== token ||
    url.href.includes(token)
  )
    errors.push("credential");
  const json = (obj) =>
    r.fulfill({ json: obj, headers: { "access-control-allow-origin": "*" } });
  requests++;
  if (stage === "auth") return r.fulfill({ status: 401 });
  if (url.pathname.includes("users/"))
    return json(bl ? { id: 1 } : { user: { id: 1 } });
  if (
    url.pathname.endsWith("projects") ||
    url.pathname.endsWith("projects.json")
  ) {
    const projects = [
      { id: 1, name: "別案件", identifier: "OTHER" },
      { id: 2, name: "架空", projectKey: "PJ", identifier: "PJ" },
    ];
    return json(bl ? projects : { projects, total_count: 2 });
  }
  if (url.pathname.endsWith("/comments"))
    return json([
      { id: 31, content: "架空コメント", created: "2026-10-01T03:00:00Z" },
    ]);
  if (url.pathname.endsWith("issue_statuses.json"))
    return json({ issue_statuses: [] });
  if (url.pathname.match(/issues\/\d+\.json$/))
    return json({
      issue: {
        id: +url.pathname.match(/(\d+)\.json$/)[1],
        journals: [
          { id: 3, notes: "架空コメント", created_on: "2026-10-01T03:00:00Z" },
        ],
      },
    });
  if (url.searchParams.get(bl ? "projectId[]" : "project_id") !== "2")
    errors.push("wrong project");
  const count = stage === "zero" ? 0 : 205;
  if (url.pathname.endsWith("/count")) return json({ count });
  const offset = Number(url.searchParams.get("offset"));
  if (stage === "fail" && offset === 100) return r.fulfill({ status: 403 });
  if (stage === "stop" && offset === 100) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return r.abort();
  }
  const data = Array.from(
    { length: Math.min(100, count - offset) },
    (_, i) => ({
      id: offset + i + 1,
      projectId: 2,
      subject: "架空",
      summary: "架空",
      issueKey: bl ? "PJ-" + (i + 1 + offset) : undefined,
      status: { name: i % 2 ? "完了" : "処理中" },
      start_date: "2026-12-01",
      due_date: "2026-12-14",
      done_ratio: 30,
    }),
  );
  return json(bl ? data : { issues: data, total_count: count, offset });
});
try {
  for (const service of ["backlog", "redmine"]) {
    const connect = async () => {
      await page.selectOption("#service", service);
      await page.fill("#instance", "https://example.invalid/proj/");
      await page.fill("#secret", token);
      await page.click("#connect");
    };
    await acquire(page, "api");
    await connect();
    await page.selectOption("#apiProject", "1");
    await page.check("#apiDetails");
    await page.click("#fetch");
    await page.waitForSelector("#apply:enabled");
    assert.match(await page.innerText("#preview"), /採用 205/);
    await page.click("#apply");
    await page.waitForSelector("#breakdown");
    const baseline = await page.innerText("#controls");
    assert.match(baseline, /205 件/);
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#save"),
    ]);
    const path = resolve(folder, service + ".json");
    await dl.saveAs(path);
    const content = readFileSync(path, "utf8");
    assert.ok(!content.includes(token));
    assert.match(JSON.parse(content).details[0].comments[0], /架空コメント/);
    assert.equal(
      JSON.parse(content).snapshots[0].observations.filter(
        (x) => x.status === "done",
      ).length,
      102,
    );
    // API で取得した案件は、API のタブから更新を始める。
    await page.click("#acquire");
    await page.fill("#secret", token);
    await page.fill("#instance", "https://example.invalid/next");
    assert.equal(await page.inputValue("#secret"), "");
    stage = "auth";
    await connect();
    await page.waitForSelector("#error:not(:empty)");
    stage = "ok";
    await connect();
    await page.selectOption("#apiProject", "1");
    for (stage of ["fail", "zero", "stop"]) {
      await page.click("#fetch");
      if (stage === "stop") {
        await page.waitForFunction(() =>
          document.querySelector("#job").textContent.includes("100 / 205"),
        );
        await page.click("#cancelJob");
      } else await page.waitForSelector("#error:not(:empty)");
      assert.equal(await page.isDisabled("#apply"), true);
      assert.equal(await page.innerText("#controls"), baseline);
    }
    stage = "ok";
    await page.click(".foot .close");
    await page.waitForTimeout(550);
  }
  assert.deepEqual(
    errors.filter(
      (x) =>
        !x.startsWith("https://example.invalid/proj/") || x.includes(token),
    ),
    [],
  );
  console.log("API browser mocks passed", requests);
} catch (e) {
  console.error(await page.innerText("#error"));
  await page.screenshot({ path: "artifacts/api-error.png" });
  throw e;
} finally {
  await browser.close();
}
