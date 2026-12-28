// 案件の控え。ブラウザを終了して起動し直し、前回の案件の自動表示と切り替えを確かめる。
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { readFileSync, rmSync } from "node:fs";
import {
  acquire,
  context,
  deploy,
  folder,
  observe,
  target,
} from "./launch.mjs";
const csv = readFileSync("tests/fixtures/backlog.csv", "utf8");
const profile = resolve("artifacts/profile");

for (const channel of ["msedge", "chrome"]) {
  rmSync(profile, { recursive: true, force: true });
  const url = deploy(),
    errors = [],
    dialogs = [];
  let browser, page;
  const click = (s) => page.click(s);
  const title = () => page.innerText("#project b");
  const label = () => page.innerText("#project .dirty");
  // 起動後の読み込みと、控えへの書き込みが終わるのを待つ。
  const settled = () =>
    page.waitForFunction(() => !document.querySelector("#app").inert);
  const kept = () =>
    page.waitForFunction(() => {
      const e = new Event("beforeunload", { cancelable: true });
      return window.dispatchEvent(e);
    });
  async function tab() {
    const opened = await browser.newPage();
    observe(opened, errors);
    opened.on("dialog", async (d) => {
      dialogs.push(d.message());
      if (answers.length && !answers.shift()) await d.dismiss();
      else await d.accept();
    });
    await opened.goto(url);
    return opened;
  }
  let answers = [];
  async function start() {
    browser = await chromium.launchPersistentContext(profile, {
      ...target(channel),
      ...context,
    });
    page = await tab();
    await settled();
  }
  async function restart() {
    await kept();
    await browser.close();
    await start();
  }
  async function choose(name, key, date = "2026-12-08") {
    await acquire(page, "csv");
    await page.fill("#name", name);
    await page.fill("#key", key);
    await page.fill("#dataDate", date);
    await page.setInputFiles("#file", {
      name: key + ".csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv.replaceAll("PJ-", key + "-")),
    });
    await page.waitForSelector("#apply:enabled");
  }
  const apply = async () => {
    await click("#apply");
    await page.waitForSelector("#dialog", { state: "hidden" });
  };
  const recent = async () => {
    await acquire(page, "json");
    await page.waitForSelector("#recent :is(li, p)");
    return page.locator("#recent strong").allInnerTexts();
  };
  const pick = async (name) => {
    await page.locator("[data-open]").filter({ hasText: name }).click();
    await page.waitForSelector("#dialog", { state: "hidden" });
  };
  const memo = async (text) => {
    await click("#list");
    await click(".gridRow");
    if (text == null) {
      const value = await page.inputValue("#memo");
      await click("#closeDetail");
      return value;
    }
    await page.fill("#memo", text);
    await click("#saveAdj");
    // 詳細パネルを開いている間は、ヘッダーの操作がその下に隠れる。
    await click("#closeDetail");
  };
  const save = async (name) => {
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      click("#save"),
    ]);
    const path = resolve(folder, name);
    await dl.saveAs(path);
    return path;
  };
  try {
    await start();
    console.log(channel, browser.browser()?.version() ?? "");
    await page.waitForSelector("#startCsv");
    assert.deepEqual(await recent(), []);
    await click(".foot .close");

    // CSV から開いた案件と補正を、JSON に保存しないまま次回の起動時に表示する。
    await choose("架空A", "AA");
    await apply();
    assert.equal(await label(), "JSON 未保存");
    await memo("控えのメモ");
    await restart();
    assert.equal(await title(), "架空A");
    assert.equal(await label(), "JSON 未保存");
    assert.equal(await memo(), "控えのメモ");
    assert.deepEqual(dialogs, []);

    // 案件を切り替えても保存を求めず、最後に開いた案件を次回に表示する。
    await choose("架空B", "BB");
    await apply();
    await kept();
    assert.deepEqual(await recent(), ["架空B", "架空A"]);
    assert.equal(await page.isDisabled("[data-open='0']"), true);
    assert.equal(await page.locator("[data-remove]").count(), 1);
    await pick("架空A");
    assert.equal(await title(), "架空A");
    assert.deepEqual(dialogs, []);
    await restart();
    assert.equal(await title(), "架空A");

    // JSON に保存すると、次回の起動後も保存済みとして扱う。
    const old = await save("copy.json");
    await page.waitForSelector("#project .dirty", { state: "detached" });
    await restart();
    assert.equal(await page.locator("#project .dirty").count(), 0);
    // 同じ内容の JSON では何も尋ねず、控えの方が新しいときだけ知らせる。
    const file = async (path) => {
      await acquire(page, "json");
      await page.setInputFiles("#file", path);
      await page.waitForSelector("#apply:enabled");
      return page.locator("#step .warning").count();
    };
    assert.equal(await file(old), 0);
    await click(".foot .close");
    await memo("JSON より新しいメモ");
    assert.equal(await file(old), 1);
    await click(".foot .close");
    await restart();
    assert.equal(await memo(), "JSON より新しいメモ");
    await file(old);
    await apply();
    // 開いた直後は未保存の変更がなく、書き込みの完了が画面に出ない。
    await page.waitForTimeout(300);
    await restart();
    assert.equal(await memo(), "控えのメモ");

    // 開いていない案件の CSV は、その案件を開いてから取り込める。
    dialogs.length = 0;
    await choose("別名", "BB", "2026-12-09");
    await click("#openSame");
    await page.waitForSelector("#apply:enabled");
    assert.equal(await page.inputValue("#name"), "架空B");
    assert.equal(await page.inputValue("#dataDate"), "2026-12-09");
    assert.equal(await page.locator("#separate").count(), 0);
    await apply();
    await click("#versions");
    assert.equal(await page.locator("#snap option").count(), 2);
    await click(".foot .close");
    await kept();
    assert.deepEqual(await recent(), ["架空B", "架空A"]);
    await click(".foot .close");
    assert.deepEqual(dialogs, []);

    // 別のタブの変更は、確認せずに上書きしない。
    const first = page,
      second = await tab();
    page = second;
    await settled();
    await memo("後のタブ");
    await kept();
    page = first;
    answers = [false];
    await memo("先のタブ");
    await page.waitForFunction(
      () => document.querySelector(".dirty")?.textContent === "未保存",
    );
    assert.match(dialogs.pop(), /別のタブ/);
    // 控えに残らない変更は、これまでどおり切り替え前に保存を確認する。
    answers = [false, false];
    await acquire(page, "json");
    await page.locator("[data-open]").filter({ hasText: "架空A" }).click();
    await page.waitForFunction(
      () => !document.querySelector("#cancelJob:not([hidden])"),
    );
    assert.match(dialogs.pop(), /破棄/);
    assert.equal(await title(), "架空B");
    await click(".foot .close");
    await second.close();
    await page.reload();
    await settled();
    assert.equal(await memo(), "後のタブ");

    // 壊れた控えでは初期画面に戻り、ほかの案件は開ける。
    const edit = (text) =>
      page.evaluate(
        (text) =>
          new Promise((done) => {
            const open = indexedDB.open("ProjectScope.projects");
            open.onsuccess = () => {
              const db = open.result,
                tx = db.transaction(["state", "contents"], "readwrite"),
                last = tx.objectStore("state").get("last");
              last.onsuccess = () =>
                tx.objectStore("contents").put(text, last.result);
              tx.oncomplete = () => done(db.close());
            };
          }),
        text,
      );
    await edit('{"schemaVersion":1}');
    await restart();
    await page.waitForSelector("#startCsv");
    assert.match(await page.innerText("#toast"), /開けませんでした/);
    assert.deepEqual(await recent(), ["架空B", "架空A"]);
    await page.locator("[data-open]").filter({ hasText: "架空B" }).click();
    await page.waitForSelector("#error:not(:empty)");
    // 一覧から削除しても、ほかの案件は残る。
    await page.click("[aria-label^=架空B]");
    await page.waitForFunction(
      () => document.querySelectorAll("#recent li").length === 1,
    );
    await pick("架空A");

    // 案件の消去は控えにも及び、次回は初期画面から始める。
    dialogs.length = 0;
    await click("#settings");
    await click("#erase");
    await page.waitForSelector("#startCsv");
    assert.match(dialogs[0], /控えから消去/);
    assert.deepEqual(await recent(), []);
    await restart();
    await page.waitForSelector("#startCsv");
    await browser.close();

    // 保存領域を使えないブラウザでは、これまでどおり JSON の保存を促す。
    browser = await chromium.launchPersistentContext(profile, {
      ...target(channel),
      ...context,
    });
    await browser.addInitScript(() => {
      indexedDB.open = () => {
        throw new DOMException("blocked", "SecurityError");
      };
    });
    page = await tab();
    await settled();
    await page.waitForSelector("#startCsv");
    await choose("架空C", "CC");
    await apply();
    await page.waitForFunction(() =>
      document.querySelector("#toast").textContent.includes("JSON"),
    );
    assert.equal(await label(), "未保存");
    assert.match(
      (await recent(), await page.innerText("#recent")),
      /読み込めません/,
    );
    // 保存領域から応答がないときも、しばらく待って初期画面を出す。
    await browser.addInitScript(() => {
      indexedDB.open = () => /** @type {any} */ ({});
    });
    page = await tab();
    assert.equal(await page.isVisible(".booting"), true);
    await settled();
    await page.waitForSelector("#startCsv");
    assert.deepEqual(errors, []);
    console.log("Project copies passed", channel);
  } catch (e) {
    console.error(dialogs, errors);
    await page.screenshot({ path: "artifacts/projects-error.png" });
    throw e;
  } finally {
    await browser.close();
  }
}
