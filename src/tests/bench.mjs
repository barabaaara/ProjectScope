import { acquire, launch, folder } from "./launch.mjs";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const { page, browser, errors } = await launch("msedge");
page.setDefaultTimeout(120000);
const results = [];
try {
  const client = await page.context().newCDPSession(page);
  await client.send("Performance.enable");
  page.on("dialog", (d) => d.accept());
  const frame = () =>
    page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r(0))),
        ),
    );
  const samples = async () =>
    Math.round((await client.send("Runtime.getHeapUsage")).usedSize / 1048576);
  for (const n of [1000, 1000, 10000, 10000]) {
    const csv = [
      "キー,件名,状態,担当者,開始日,期限日,予定時間,実績時間,進捗率,システム,工程,種別,更新日",
      ...Array.from({ length: n }, (_, i) =>
        [
          "PJ-" + String(i + 1).padStart(5, "0"),
          "架空課題" + i,
          i % 7 ? "処理中" : "完了",
          "担当" + (i % 8),
          "2026-10-01",
          "2026-12-31",
          10,
          i % 7 ? 3 : 10,
          i % 7 ? (i % 5) * 20 : 100,
          "分類" + (i % 3),
          "工程",
          "タスク",
          "2026-12-07",
        ].join(","),
      ),
    ].join("\r\n");
    await acquire(page, "csv");
    await page.fill("#dataDate", "2026-12-08");
    const start = performance.now();
    await page.setInputFiles("#file", {
      name: "PJ.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page.click("#apply");
    await page.waitForSelector("#breakdown");
    await frame();
    const end = performance.now();
    await page.click("#list");
    await frame();
    const search = performance.now();
    await page.fill("#search", "架空課題1");
    await frame();
    const filtered = performance.now();
    await page.fill("#search", "");
    await page.click("#excel");
    await page.fill("#outFrom", "2026-10-01");
    await page.fill("#outTo", "2026-12-31");
    await frame();
    const before = await samples();
    let high = before;
    const timer = setInterval(async () => {
      try {
        high = Math.max(high, await samples());
      } catch {}
    }, 300);
    const generate = performance.now();
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 180000 }),
      page.click("#generate"),
    ]);
    clearInterval(timer);
    const r = {
      n,
      importMs: Math.round(end - start),
      filterMs: Math.round(filtered - search),
      excelMs: Math.round(performance.now() - generate),
      beforeMiB: before,
      peakSampleMiB: Math.max(high, await samples()),
    };
    results.push(r);
    console.log(r);
    await dl.saveAs(resolve(folder, "bench" + n + ".xlsx"));
    writeFileSync("artifacts/bench.json", JSON.stringify(results, null, 2));
    // 前回の案件を自動で開かず、初回と同じ状態から測る。
    await page.evaluate(() =>
      indexedDB.deleteDatabase("ProjectScope.projects"),
    );
    await page.reload();
    await page.waitForSelector("#startCsv");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
