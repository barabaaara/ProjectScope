import { build } from "esbuild";
import { webLightTheme } from "@fluentui/tokens";
import { icons } from "./ui/icons.js";
import {
  readFileSync,
  readdirSync,
  existsSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
const read = (f) => readFileSync(f, "utf8");
const bundle = await build({
  entryPoints: ["app/controller.js"],
  bundle: true,
  write: false,
  metafile: true,
  format: "iife",
  platform: "browser",
  target: "chrome110",
  minify: true,
  define: { global: "globalThis" },
  inject: ["./browser-compat.js"],
  legalComments: "inline",
  // Only the ExcelJS document workbook and its browser buffer writer are used.
  plugins: [
    {
      name: "browser-only",
      setup(api) {
        api.onResolve(
          { filter: /^(fs|crypto|saxes|\.\.\/csv\/csv)$/ },
          (args) => {
            if (args.importer.includes("exceljs"))
              return { path: args.path, namespace: "unused-node" };
          },
        );
        api.onLoad({ filter: /.*/, namespace: "unused-node" }, () => ({
          contents: "module.exports = {}",
        }));
      },
    },
  ],
});
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const theme = Object.entries(webLightTheme)
  .map(([key, value]) => `--${key}:${value};`)
  .join("\n");
const css = (`:root {\n${theme}\n}\n` + read("ui/style.css")).replace(
  /<\/style/gi,
  "<\\/style",
);
const symbols = Object.entries(icons)
  .map(([id, name]) => {
    const file = name.endsWith("_color") ? name : name + "_20_regular";
    const svg = read(`node_modules/@fluentui/svg-icons/icons/${file}.svg`);
    const [, viewBox, content] = svg.match(
      /<svg [^>]*viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/,
    );
    return `<symbol id="icon-${id}" viewBox="${viewBox}">${content}</symbol>`;
  })
  .join("");
const roots = new Set([
  "node_modules/@fluentui/tokens",
  "node_modules/@fluentui/svg-icons",
]);
for (const f of Object.keys(bundle.metafile.inputs)) {
  if (!f.startsWith("node_modules/")) continue;
  let root = dirname(f);
  while (root !== "." && !existsSync(root + "/package.json"))
    root = dirname(root);
  while (
    root !== "." &&
    (!existsSync(root + "/package.json") ||
      !JSON.parse(read(root + "/package.json")).version)
  )
    root = dirname(root);
  if (root !== ".") roots.add(root);
}
let licenses = "";
for (const dir of [...roots].sort()) {
  const pkg = JSON.parse(read(dir + "/package.json"));
  const files = readdirSync(dir, { withFileTypes: true }).filter(
    (f) =>
      f.isFile() &&
      /^(license|licence|copyright|notice|copying)(\.|$)/i.test(f.name),
  );
  licenses += `\n\n${pkg.name} v${pkg.version}   ${pkg.license}\n`;
  // The SVG package omits the Microsoft fluentui-system-icons repository's LICENSE.
  if (pkg.name === "@fluentui/svg-icons" && !files.length) {
    licenses += read("ui/fluent-icons.LICENSE");
    continue;
  }
  if (!files.length) throw Error("License text missing in " + dir);
  for (const f of files) licenses += read(dir + "/" + f.name) + "\n";
}
const digest = createHash("sha256")
  .update(js.replace(/\r\n?/g, "\n"))
  .digest("base64");
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline' 'self'; img-src data: blob:; connect-src https:; base-uri 'none'; form-action 'none'"><title>ProjectScope</title><style>${css}</style></head><body><svg aria-hidden="true" width="0" height="0" style="position:absolute">${symbols}</svg><div id="app"></div><script id="licenses" type="text/plain">${licenses.replace(/<\/script/gi, "<\\/script")}</script><script>${js}</script></body></html>`;
if (
  /<script[^>]+src=|<link\s|sourceMappingURL=|<iframe/i.test(html) ||
  !licenses.includes("echarts")
)
  throw Error("Unexpected resource");
mkdirSync("../dist", { recursive: true });
writeFileSync("../dist/ProjectScope.html", html);
console.log(
  "ProjectScope.html",
  Buffer.byteLength(html),
  "bytes /",
  roots.size,
  "dependencies",
);
