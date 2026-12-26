import { launch, folder } from "./launch.mjs";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import ExcelJS from "exceljs";
import iconv from "iconv-lite";
import JSZip from "jszip";
const csv = readFileSync("tests/fixtures/backlog.csv", "utf8");
for (const channel of ["msedge", "chrome"]) {
  const { page, browser, errors } = await launch(channel);
  const click = (s) => page.click(s);
  page.on("dialog", async (d) => {
    if (d.type() === "alert") errors.push(d.message());
    await d.accept();
  });
  try {
    await page.screenshot({ path: "artifacts/start.png" });
    await click("#import");
    await page.fill("#dataDate", "2026-12-08");
    await page.setInputFiles("#file", "tests/fixtures/backlog.csv");
    await page.waitForSelector("#apply:enabled");
    await click("#apply");
    await page.waitForSelector("#breakdown");
    const baseline = await page.locator(".kpis").first().innerText();
    await click("#gantt");
    assert.equal(await page.locator("#body circle").count(), 5);
    const points = await page
      .locator("#body circle")
      .evaluateAll((ns) => ns.map((n) => +n.getAttribute("cx")));
    assert.deepEqual(points.slice(0, 3), [210, 385, 455]);
    await page.screenshot({ path: "artifacts/gantt.png" });
    await page.selectOption("#unit", "week");
    await page.selectOption("#zoom", "125");
    await click("[data-sort=key]");
    assert.equal(await page.locator("#body circle").count(), 5);
    await click("[data-sort=key]");
    await page.selectOption("#unit", "day");
    await click(".gridRow .bar");
    assert.equal(await page.locator("#detail img").count(), 0);
    await page.keyboard.press("ArrowDown");
    assert.match(await page.innerText("#detail"), /PJ-002/);
    await page.keyboard.press("Escape");
    await click("#settings");
    await page.fill("#planReason", "架空の当初計画");
    await page.fill("#deadline", "2026-12-14");
    await click("#register");
    await click("#list");
    await click(".gridRow");
    await page.fill("#adjustP", "45");
    await page.fill("#memo", "秘密メモ");
    await click("#saveAdj");
    await click("#closeDetail");
    await click("#home");
    await page
      .locator("[data-drill]")
      .filter({ hasText: "期限超過" })
      .first()
      .click();
    assert.equal(await page.locator(".gridRow").count(), 1);
    assert.match(await page.innerText(".counts"), /分析 6 件/);
    await click("#back");
    for (const tab of ["graph", "users", "home"]) {
      await click("#" + tab);
      if (tab === "graph")
        for (const key of [
          "evm",
          "people",
          "quality",
          "risks",
          "history",
          "progress",
        ])
          await click("[data-tab=" + key + "]");
    }
    await click("#settings");
    await page.locator("summary").filter({ hasText: "要員・稼働" }).click();
    await click("#populate");
    await click("#use");
    await click("#users");
    await page.fill("#remain", "360");
    await page.fill("#count", "1");
    await click("#simulate");
    await click("#undo");
    await click("#gantt");
    const dump = async (sel, name) => {
      const [dl] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        click(sel),
      ]);
      const target = resolve(folder, name);
      await dl.saveAs(target);
      return target;
    };
    const project = await dump("#save", "test.json");
    assert.match(readFileSync(project, "utf8"), /秘密メモ/);
    await click("#excel");
    const xlsx = await dump("#generate", "test.xlsx");
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(xlsx);
    assert.equal(book.worksheets.length, 4);
    const [summary, gantt, list, late] = book.worksheets;
    assert.equal(gantt.getImages().length, 1);
    assert.equal(gantt.getCell("I6").value, 0.45);
    assert.equal(list.getCell("B9").value, "=1+1");
    assert.equal(list.getCell("E5").type, ExcelJS.ValueType.Date);
    assert.equal(list.rowCount, 10);
    assert.equal(late.rowCount, 5);
    const zip = await JSZip.loadAsync(readFileSync(xlsx));
    for (const name of Object.keys(zip.files).filter((x) => x.endsWith(".xml")))
      assert.doesNotMatch(
        await zip.file(name).async("text"),
        /秘密メモ|非公開の説明|<f>/,
      );
    await click("#open");
    await page.setInputFiles("#file", project);
    await click("#apply");
    await click("#list");
    await click(".gridRow");
    assert.equal(await page.inputValue("#memo"), "秘密メモ");
    await click("#closeDetail");
    await click("#import");
    await page.selectOption("#service", "redmine");
    await page.fill("#dataDate", "2026-12-08");
    await page.fill("#key", "other");
    await page.setInputFiles("#file", {
      name: "redmine.csv",
      mimeType: "text/csv",
      buffer: iconv.encode(
        csv
          .replace("キー,件名,状態", "#,題名,ステータス")
          .replace("期限日", "期日")
          .replace("実績時間", "作業時間"),
        "cp932",
      ),
    });
    await click("#apply");
    await click("#home");
    assert.equal(await page.locator(".kpis").first().innerText(), baseline);
    await click("#open");
    await page.setInputFiles("#file", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.waitForSelector("#error:not(:empty)");
    await click(".foot .close");
    assert.equal(await page.locator(".kpis").first().innerText(), baseline);
    assert.deepEqual(errors, []);
    console.log("Offline flow passed", channel);
  } catch (e) {
    console.error(
      await page.innerText("#error").catch(() => ""),
      await page.innerText("#toast").catch(() => ""),
    );
    await page.screenshot({ path: "artifacts/error.png" });
    throw e;
  } finally {
    await browser.close();
  }
}
