import { strict as assert } from "node:assert";
import { acquire, launch } from "./launch.mjs";

const { page, browser, errors } = await launch("chrome");
const click = (selector) => page.click(selector);
const viewport = (width) => page.setViewportSize({ width, height: 800 });

// Wide data belongs inside a scrollable grid or table. The surrounding view,
// forms, and commands must fit without horizontal scrolling or clipped labels.
async function checkLayout(name) {
  const overflow = await page.evaluate(async () => {
    // ResizeObserver resizes each chart after the first layout pass.
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    const selector = [
      "#app",
      "header",
      ".workspace",
      "#controls",
      "#main",
      ".card",
      ".scope button",
      ".kpi",
      ".form",
      ".row",
      ".detailBody",
      "dialog",
      ".body",
      "#filterMenu",
      "#ask",
    ].join(",");
    return [...document.querySelectorAll(selector)]
      .filter(
        (el) =>
          el.clientWidth &&
          (el.scrollWidth > el.clientWidth + 1 ||
            el.getBoundingClientRect().right > innerWidth + 1),
      )
      .map((el) => [
        el.id || el.className || el.tagName,
        el.clientWidth,
        el.scrollWidth,
      ]);
  });
  assert.deepEqual(overflow, [], name);
  assert.deepEqual(errors, [], name);
}

try {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await viewport(320);
  await checkLayout("start");
  await click("#license");
  assert.match(await page.innerText("#dialog"), /@fluentui\/svg-icons/);
  await page.keyboard.press("Escape");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    click("#startCsv"),
  ]);
  await chooser.setFiles("tests/fixtures/backlog.csv");
  await page.waitForSelector("#apply:enabled");
  await click(".head .close");
  await acquire(page, "csv");
  await page.focus("#method-csv");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#method-api:focus").count(), 1);
  await checkLayout("API");
  await page.keyboard.press("Home");
  await page.fill("#dataDate", "2026-12-08");
  await page.fill("#name", "表示幅を超える長い案件名".repeat(5));
  await page.focus("#file");
  await page.setInputFiles("#file", "tests/fixtures/backlog.csv");
  await page.waitForSelector("#apply:enabled");
  await checkLayout("preview");
  await click("#apply");
  await page.waitForSelector("#breakdown canvas");
  for (const width of [320, 390, 700, 768, 1024, 1280, 1440]) {
    await viewport(width);
    await checkLayout("progress " + width);
  }
  await click("#menu");
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#breakdown canvas");
    return (
      Math.abs(
        canvas.clientWidth - document.querySelector("#breakdown").clientWidth,
      ) < 2
    );
  });
  for (const width of [320, 768, 1440]) {
    await viewport(width);
    await checkLayout("ask " + width);
  }
  await click("#askLater");
  await page.focus("#tab-progress");
  await page.keyboard.press("End");
  await page.waitForSelector("#tab-history[aria-selected=true]:focus");
  await page.waitForSelector("#trend canvas");
  await viewport(390);
  for (const tab of ["evm", "people", "quality", "risks", "progress"]) {
    await click("#tab-" + tab);
    await checkLayout(tab);
  }
  await click("#menu");
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#menu", "aria-expanded"), "false");
  await click("#menu");
  await click("#gantt");
  await checkLayout("gantt");
  for (const width of [320, 768, 1024, 1280, 1440, 390]) {
    await viewport(width);
    for (const k of ["type", "assigneeId"]) {
      await click(`[data-filter=${k}]`);
      await checkLayout("filter " + k + " " + width);
      await page.keyboard.press("Escape");
    }
    await click("#columns");
    await checkLayout("columns " + width);
    await click("#resetColumns");
    await click("#applyColumns");
    // 本日の列は、固定した明細に隠れない位置まで移動する。
    await click("#today");
    const hidden = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const grid = document.querySelector(".grid"),
        fixed = grid.classList.contains("sticky") ? box(".cells").width : 0,
        today = box(".dates .today");
      return (
        today.left < box(".grid").left + fixed ||
        today.right > box(".grid").right
      );
    });
    assert.equal(hidden, false, "today " + width);
  }
  await click(".gridRow [data-field=key]");
  await page.keyboard.press("ArrowDown");
  assert.match(await page.innerText(".gridRow[aria-current]"), /PJ-002/);
  await checkLayout("detail");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".gridRow:focus").count(), 1);
  for (const id of ["versions", "filters", "settings", "excel"]) {
    if (id === "settings") await click("#menu");
    await click("#" + id);
    if (id === "settings") await click("#viewSettings summary");
    await checkLayout(id);
    await click(".head .close");
  }
  // 過去に開いた案件の一覧と、同じ取得元の案件の案内。
  const other = async (key) => {
    await acquire(page, "csv");
    await page.fill("#key", key);
    await page.fill("#dataDate", "2026-12-08");
    await page.setInputFiles("#file", "tests/fixtures/backlog.csv");
    await page.waitForSelector("#apply:enabled");
  };
  await other("other");
  await click("#apply");
  await page.waitForSelector("#dialog", { state: "hidden" });
  await acquire(page, "json");
  await page.waitForSelector("[data-remove]");
  for (const width of [320, 390, 768, 1440]) {
    await viewport(width);
    await checkLayout("recent " + width);
  }
  await click(".head .close");
  await other("PJ");
  await page.waitForSelector("#openSame");
  for (const width of [1440, 320]) {
    await viewport(width);
    await checkLayout("same source " + width);
  }
  await click(".head .close");
  assert.deepEqual(errors, []);
  console.log("Responsive layout and keyboard navigation passed");
} catch (error) {
  console.error(await page.locator("#error").allTextContents(), errors);
  await page.screenshot({ path: "artifacts/layout-error.png" });
  throw error;
} finally {
  await browser.close();
}
