import { acquire, launch, folder, settingsFile } from "./launch.mjs";
import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import ExcelJS from "exceljs";
import iconv from "iconv-lite";
import JSZip from "jszip";
import { encode } from "../io/settings-file.js";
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
    // 取得の入口は、初期画面では本文だけに置き、案件を開いた後はヘッダーの1つにまとめる。
    const commands = () =>
      page.locator(".commands button:visible").allInnerTexts();
    assert.deepEqual(await commands(), []);
    await acquire(page, "csv");
    await page.fill("#dataDate", "2026-12-08");
    await page.setInputFiles("#file", "tests/fixtures/backlog.csv");
    await page.waitForSelector("#apply:enabled");
    await click("#apply");
    await page.waitForSelector("#breakdown");
    assert.deepEqual(await commands(), ["データ取得", "保存", "Excel 出力"]);
    assert.deepEqual(await page.locator("#navigation button").allInnerTexts(), [
      "ガントチャート",
      "チケット一覧",
      "分析",
      "計画・設定",
    ]);
    await click("#acquire");
    assert.equal(
      await page.getAttribute("#method-csv", "aria-selected"),
      "true",
    );
    await click(".foot .close");
    const baseline = await page.locator(".kpis").first().innerText();
    await click("#gantt");
    assert.equal(await page.locator("#body circle").count(), 5);
    assert.equal(await page.isVisible("#ask"), false);
    const points = await page
      .locator("#body circle")
      .evaluateAll((ns) => ns.map((n) => +n.getAttribute("cx")));
    assert.deepEqual(points.slice(0, 3), [210, 385, 455]);
    // 件名は子のバーの左端から全文を出し、横に送っても見えている部分の左端に残す。
    const name = (n) => page.locator(".barName span").nth(n),
      box = (l) => l.evaluate((e) => e.getBoundingClientRect().toJSON()),
      textBox = (l) =>
        l.evaluate((e) => {
          const range = document.createRange();
          range.selectNodeContents(e);
          return range.getBoundingClientRect().toJSON();
        });
    assert.equal(await name(1).innerText(), "検索画面");
    let bar = await box(page.locator(".gridRow .bar").nth(1)),
      text = await textBox(name(1));
    assert.equal(bar.height, 16);
    assert.ok(text.top >= bar.top && text.bottom <= bar.bottom);
    assert.equal(text.left, bar.left + 6);
    await page.locator(".grid").evaluate((e) => (e.scrollLeft = 200));
    text = await textBox(name(1));
    assert.equal(
      text.left,
      (await box(page.locator(".gridRow .cells").nth(1))).right + 6,
    );
    await page.mouse.click(text.left + 20, text.top + 8);
    assert.match(await page.innerText("#detail"), /PJ-002/);
    await page.keyboard.press("Escape");
    await page.locator(".grid").evaluate((e) => (e.scrollLeft = 0));
    await page.emulateMedia({ forcedColors: "active" });
    assert.equal(await page.isVisible(".barName"), false);
    await page.emulateMedia({ forcedColors: null });
    // 短いバーの件名は右へはみ出す。はみ出した部分でも詳細を開け、期間の終わりでも切れない。
    const to = await page.inputValue("#to");
    await page.fill("#to", "2026-12-04");
    await page.selectOption("#unit", "month");
    await page.selectOption("#zoom", "60");
    bar = await box(page.locator(".gridRow .bar").nth(5));
    text = await textBox(name(5));
    assert.ok(text.right > bar.right);
    assert.ok(text.right > (await box(page.locator(".dates"))).right);
    assert.ok(text.right <= (await box(page.locator("#body"))).right);
    assert.match(await name(5).getAttribute("title"), /PJ-006 マスター設定/);
    await page.mouse.click(text.right - 4, text.top + 8);
    assert.match(await page.innerText("#detail"), /PJ-006/);
    await page.keyboard.press("Escape");
    await page.selectOption("#zoom", "100");
    await page.selectOption("#unit", "day");
    await page.fill("#to", to);
    await page.screenshot({ path: "artifacts/gantt.png" });
    // 絞り込みは複数選択でき、分析の母数とメニューの開閉状態を変えない。
    const visible = () => page.locator(".gridRow").count();
    const choice = (name) =>
      page.locator("#filterMenu label").filter({ hasText: name }).click();
    await click("[data-filter=type]");
    await choice("不具合");
    assert.equal(await visible(), 1);
    // 画面の切り替えでは案内せず、設定を変えたときに保存場所を案内する。
    assert.match(
      await page.innerText("#ask code"),
      /ProjectScope\.settings\.css$/,
    );
    assert.equal(await page.isVisible("#filterMenu"), true);
    await click("#askLater");
    await click("[data-filter=type]");
    await choice("タスク");
    assert.equal(await visible(), 6);
    await choice("不具合");
    await click("[data-filter=rawStatus]");
    await choice("処理中");
    await choice("処理済み");
    assert.equal(await visible(), 4);
    assert.match(
      await page.innerText("[data-filter=rawStatus]"),
      /処理中\s*他1/,
    );
    // 「完了以外」と個別の状態は同時に選ばない。
    const chosen = () =>
      page.locator("#filterMenu label:has(:checked)").allInnerTexts();
    await choice("完了以外");
    assert.equal(await visible(), 4);
    assert.match((await chosen()).join(), /^完了以外\s*4$/);
    assert.equal(await page.innerText("[data-filter=rawStatus]"), "完了以外");
    await choice("処理中");
    assert.match((await chosen()).join(), /^処理中\s*3$/);
    await choice("処理済み");
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("[data-filter=rawStatus]:focus").count(),
      1,
    );
    await click("[data-filter=assigneeId]");
    await choice("田中");
    assert.equal(await visible(), 2);
    assert.match(await page.innerText(".counts"), /分析 6 件/);
    await click("#list");
    assert.equal(await page.isVisible("#filterMenu"), false);
    assert.equal(await visible(), 2);
    await click("#excel");
    assert.match(await page.innerText("#outInfo"), /画面 2 件 \/ 出力 2 件/);
    await click(".foot .close");
    await click("#gantt");
    for (const k of ["type", "rawStatus", "assigneeId"]) {
      await click(`[data-filter=${k}]`);
      await choice("すべて");
    }
    assert.equal(await visible(), 6);
    await click("[data-filter=category]");
    assert.match(await page.innerText("#filterMenu"), /未設定\s*6/);
    await click("h1");
    assert.equal(await page.isVisible("#filterMenu"), false);
    // 列の表示・並び順・幅はダイアログから変更し、案件の設定版は増やさない。
    const columns = () =>
      page
        .locator("[data-sort]")
        .evaluateAll((ns) => ns.map((n) => n.dataset.sort).join());
    const column = (k, rest) => `[data-column=${k}] ${rest}`;
    assert.equal(await columns(), "key,title,rawStatus,assigneeId,r");
    assert.equal(
      await page.locator("[data-field=rawStatus] .status.active").count(),
      3,
    );
    await click("#columns");
    await page.check(column("due", "[type=checkbox]"));
    await page
      .locator(column("due", ".handle"))
      .dragTo(page.locator("[data-column=key]"));
    await page.focus(column("due", "[data-move='1']"));
    await page.keyboard.press("Enter");
    await page.fill(column("title", "[type=number]"), "20");
    await click("#applyColumns");
    assert.match(await page.innerText("#error"), /65～700/);
    await page.fill(column("title", "[type=number]"), "300");
    await click("#applyColumns");
    assert.equal(await columns(), "key,title,due,rawStatus,assigneeId,r");
    assert.equal(
      await page.locator("[data-sort=title]").evaluate((e) => e.offsetWidth),
      300,
    );
    await click("#versions");
    assert.equal(await page.locator("#conf option").count(), 1);
    await click(".foot .close");
    // 初期表示に戻しても、適用するまでは画面を変えない。
    await click("#columns");
    await click("#resetColumns");
    await click(".foot .close");
    assert.match(await columns(), /due/);
    // 凡例は図の下に置く。
    assert.ok(
      (await page.locator(".legend").boundingBox()).y >
        (await page.locator(".grid").boundingBox()).y,
    );
    await page.selectOption("#unit", "week");
    await page.selectOption("#zoom", "125");
    await click("[data-sort=key]");
    assert.equal(await page.locator("#body circle").count(), 5);
    await click("[data-sort=key]");
    await page.selectOption("#unit", "day");
    // 時間軸の余白は詳細を開かず、ドラッグで左右に動く。左の明細とバーは詳細を開く。
    const grid = page.locator(".grid"),
      area = await grid.boundingBox(),
      last = await page.locator(".gridRow").last().boundingBox();
    const scrolled = () => grid.evaluate((e) => e.scrollLeft);
    for (const y of [last.y + 16, area.y + area.height - 60]) {
      const x = area.x + area.width - 60;
      await grid.evaluate((e) => (e.scrollLeft = 200));
      await page.mouse.click(x, y);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 70, y, { steps: 5 });
      await page.mouse.up();
      assert.equal(await scrolled(), 270);
      await page.mouse.move(x, y);
      assert.equal(await scrolled(), 270);
      assert.equal(await page.isVisible("#detail"), false);
    }
    await grid.evaluate((e) => (e.scrollLeft = 0));
    await click(".gridRow [data-field=title]");
    assert.match(await page.innerText("#detail"), /PJ-001/);
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("#detail"), false);
    await page.keyboard.press("Enter");
    assert.equal(await page.isVisible("#detail"), true);
    await page.keyboard.press("Escape");
    await click(".gridRow .bar");
    assert.equal(await page.locator("#detail img").count(), 0);
    await page.keyboard.press("ArrowDown");
    assert.match(await page.innerText("#detail"), /PJ-002/);
    await page.keyboard.press("Escape");
    // ガントの詳細はモーダル。外側のクリックは閉じるだけで、背後の行は開かない。
    const outside = () => page.mouse.click(400, last.y + 16);
    assert.equal(await page.isVisible("#scrim"), false);
    await page.dblclick(".gridRow .bar");
    assert.equal(await page.isVisible("#scrim"), true);
    assert.equal(await page.getAttribute("#detail", "aria-modal"), "true");
    await outside();
    assert.equal(await page.isVisible("#detail"), false);
    assert.equal(await page.isVisible("#scrim"), false);
    await outside();
    assert.match(await page.innerText("#detail"), /PJ-006/);
    await click("#detail h2");
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("#detail"), false);
    await click("#settings");
    await page.fill("#planReason", "架空の当初計画");
    await page.fill("#deadline", "2026-12-14");
    await click("#register");
    await click("#list");
    await click(".gridRow");
    assert.equal(await page.isVisible("#scrim"), false);
    await page.fill("#adjustP", "45");
    await page.fill("#memo", "秘密メモ");
    await click("#saveAdj");
    await click("#closeDetail");
    await click("#graph");
    await page
      .locator("[data-drill]")
      .filter({ hasText: "期限超過" })
      .first()
      .click();
    assert.equal(await visible(), 1);
    assert.match(await page.innerText(".counts"), /分析 6 件/);
    await click("#back");
    for (const key of [
      "evm",
      "quality",
      "risks",
      "history",
      "progress",
      "people",
    ])
      await click("[data-tab=" + key + "]");
    await click("#settings");
    await page.locator("summary").filter({ hasText: "要員・稼働" }).click();
    await click("#populate");
    await click("#use");
    // 別の画面から戻っても、開いていたタブを表示する。
    await click("#gantt");
    await click("#graph");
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
    await acquire(page, "json");
    await page.setInputFiles("#file", project);
    await click("#apply");
    await click("#list");
    await click(".gridRow");
    assert.equal(await page.inputValue("#memo"), "秘密メモ");
    await click("#closeDetail");
    await acquire(page, "csv");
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
    await page.waitForSelector("#dialog", { state: "hidden" });
    await click("#graph");
    assert.equal(await page.locator(".kpis").first().innerText(), baseline);
    await acquire(page, "json");
    await page.setInputFiles("#file", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.waitForSelector("#error:not(:empty)");
    await click(".foot .close");
    assert.equal(await page.locator(".kpis").first().innerText(), baseline);
    // 隣の設定ファイルを起動時に読み、同じ案件を開くと復元する。
    writeFileSync(
      settingsFile,
      encode({
        version: 1,
        common: {
          navigation: false,
          detailWidth: 640,
          zoom: 125,
          columns: { gantt: ["key", "title", "assigneeId", "r"] },
        },
        projects: {
          "backlog local:PJ PJ": {
            page: "gantt",
            filters: { rawStatus: ["処理中", "処理済み"] },
          },
        },
      }),
    );
    await page.reload();
    await page.waitForSelector("#app.compact");
    assert.match(await page.innerText("#project"), /Redmine/);
    await acquire(page, "json");
    await page.locator("[data-open]").filter({ hasText: "Backlog" }).click();
    await page.waitForSelector("#gantt[aria-current]");
    assert.equal(await visible(), 4);
    assert.equal(await page.inputValue("#zoom"), "125");
    assert.equal(await columns(), "key,title,rawStatus,assigneeId,r");
    await click(".gridRow [data-field=title]");
    assert.equal(
      await page.locator("#detail").evaluate((e) => e.offsetWidth),
      640,
    );
    assert.equal(await page.isVisible("#ask"), false);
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
