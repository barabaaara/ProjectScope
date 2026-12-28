import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  mkdirSync,
  copyFileSync,
  existsSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { fileName } from "../io/settings-file.js";
export const folder = resolve("artifacts", "動作 確認");
export const settingsFile = resolve(folder, fileName);
/** Edge か、Playwright 用の Chrome で起動する設定。 */
export function target(channel) {
  const dir = resolve("artifacts/browsers");
  const local =
    existsSync(dir) && readdirSync(dir).find((x) => x.startsWith("chromium-"));
  return {
    headless: true,
    ...(channel === "msedge"
      ? { channel }
      : local
        ? { executablePath: resolve(dir, local, "chrome-win64/chrome.exe") }
        : { channel: "chromium" }),
  };
}
export const context = {
  offline: true,
  acceptDownloads: true,
  viewport: { width: 1440, height: 940 },
  locale: "ja-JP",
};
/** 画面のエラーと外部通信を errors に集める。 */
export function observe(page, errors) {
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => {
    console.error(e.message, e.stack);
    errors.push(e.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error(msg.text().slice(0, 400));
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
}
/** 日本語と空白を含むフォルダーに配布物だけを置き、その URL を返す。 */
export function deploy() {
  mkdirSync(folder, { recursive: true });
  // 前回の試験の表示設定を引き継がない。
  rmSync(settingsFile, { force: true });
  const html = resolve(folder, "ProjectScope.html");
  copyFileSync("../dist/ProjectScope.html", html);
  return pathToFileURL(html).href;
}
/** 取得ダイアログを指定のタブで開く。案件を開く前は、初期画面の入口から進む。 */
export async function acquire(page, mode) {
  await page.click("#startApi:visible, #acquire:visible");
  await page.click("#method-" + mode);
}
export async function launch(channel = "msedge") {
  const browser = await chromium.launch(target(channel));
  console.log(channel, browser.version());
  const page = await browser.newPage(context),
    errors = [];
  observe(page, errors);
  await page.goto(deploy());
  return { page, browser, errors };
}
