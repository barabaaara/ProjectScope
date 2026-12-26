import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdirSync, copyFileSync, existsSync, readdirSync } from "node:fs";
export const folder = resolve("artifacts", "動作 確認");
export async function launch(channel = "msedge") {
  const dir = resolve("artifacts/browsers");
  const local =
    existsSync(dir) && readdirSync(dir).find((x) => x.startsWith("chromium-"));
  const browser = await chromium.launch({
    headless: true,
    ...(channel === "msedge"
      ? { channel }
      : local
        ? { executablePath: resolve(dir, local, "chrome-win64/chrome.exe") }
        : { channel: "chromium" }),
  });
  console.log(channel, browser.version());
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 940 },
    locale: "ja-JP",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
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
  mkdirSync(folder, { recursive: true });
  const html = resolve(folder, "ProjectScope.html");
  copyFileSync("../dist/ProjectScope.html", html);
  await page.goto(pathToFileURL(html).href);
  return { page, browser, errors };
}
