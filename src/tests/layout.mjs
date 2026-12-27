import { strict as assert } from "node:assert";
import { launch } from "./launch.mjs";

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
  await click("#import");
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
    await checkLayout("dashboard " + width);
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
  await click("#graph");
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
  await click(".gridRow");
  await page.keyboard.press("ArrowDown");
  assert.match(await page.innerText(".gridRow[aria-current]"), /PJ-002/);
  await checkLayout("detail");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".gridRow:focus").count(), 1);
  for (const id of ["columns", "versions", "filters", "settings", "excel"]) {
    if (id === "settings") await click("#menu");
    await click("#" + id);
    await checkLayout(id);
    await click(".head .close");
  }
  assert.deepEqual(errors, []);
  console.log("Responsive layout and keyboard navigation passed");
} catch (error) {
  console.error(await page.locator("#error").allTextContents(), errors);
  await page.screenshot({ path: "artifacts/layout-error.png" });
  throw error;
} finally {
  await browser.close();
}
