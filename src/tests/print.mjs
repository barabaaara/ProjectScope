import { acquire, launch, folder } from "./launch.mjs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { page, browser, errors } = await launch();
try {
  const csv = [
    "キー,件名,状態,担当者,開始日,期限日,予定時間,実績時間,進捗率,システム,更新日",
    ...Array.from({ length: 155 }, (_, i) =>
      [
        "PJ-" + String(i + 1).padStart(4, "0"),
        "架空の検証作業 " + (i + 1),
        "処理中",
        "担当" + (i % 4),
        "2026-12-01",
        "2026-12-14",
        10,
        3,
        [30, 60, 80, 45, "", 30, 45][i % 7],
        i % 3 ? "対象" : "除外",
        "2026-12-07",
      ].join(","),
    ),
  ].join("\r\n");
  await acquire(page, "csv");
  await page.fill("#dataDate", "2026-12-08");
  await page.setInputFiles("#file", {
    name: "PJ.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.click("#apply");
  await page.click("#filters");
  await page.selectOption("#f-system", "対象");
  await page.click("#use");
  await page.click("#gantt");
  assert.ok((await page.locator(".gridRow").count()) < 103);
  await page.locator(".grid").evaluate((e) => {
    e.scrollTop = 1536;
    e.scrollLeft = 25;
  });
  await page.locator('[data-index="50"]').waitFor();
  const before = await page
    .locator(".grid")
    .evaluate((e) => [e.scrollTop, e.scrollLeft]);
  await page.click('[data-index="50"] .cells');
  const key = await page.innerText("#detail .head strong");
  await page.focus("#memo");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.innerText("#detail .head strong"), key);
  await page.keyboard.press("Escape");
  assert.deepEqual(
    await page.locator(".grid").evaluate((e) => [e.scrollTop, e.scrollLeft]),
    before,
  );
  await page.click("#list");
  await page.click("#gantt");
  assert.deepEqual(
    await page.locator(".grid").evaluate((e) => [e.scrollTop, e.scrollLeft]),
    before,
  );
  for (const paper of ["A4", "A3"]) {
    await page.click("#excel");
    await page.selectOption("#paper", paper);
    await page.fill("#outFrom", "2026-12-01");
    await page.fill("#outTo", "2026-12-14");
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#generate"),
    ]);
    await dl.saveAs(resolve(folder, paper + ".xlsx"));
  }
  // イナズマ線は親を飛ばす。続く親で上下の折れ点が描画範囲の外に出ても、線は残る。
  const task = (key, parent) =>
    [key, key, "処理中", "2026-12-01", "2026-12-14", 30, parent].join();
  await acquire(page, "csv");
  await page.fill("#dataDate", "2026-12-08");
  await page.fill("#key", "LINE");
  await page.setInputFiles("#file", {
    name: "LINE.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      [
        "キー,件名,状態,開始日,期限日,進捗率,親課題",
        task("L-000", ""),
        ...Array.from({ length: 90 }, (_, i) =>
          task(
            "L-" + String(i + 1).padStart(3, "0"),
            i ? "L-" + String(i).padStart(3, "0") : "",
          ),
        ),
      ].join("\r\n"),
    ),
  });
  await page.click("#apply");
  await page.click("#gantt");
  const lines = page.locator('#body path[stroke-width="2"]'),
    points = page.locator("#body circle");
  for (const [row, count] of [
    [0, 2],
    [40, 1],
    [90, 1],
  ]) {
    await page
      .locator(".grid")
      .evaluate((e, top) => (e.scrollTop = top), row * 32);
    await page.locator(`[data-index="${row}"]`).waitFor();
    assert.equal(await lines.count(), 1);
    assert.equal(await points.count(), count);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
