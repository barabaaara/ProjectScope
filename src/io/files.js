import Papa from "papaparse";
import { validate } from "../domain/project.js";
export function decodeCsv(bytes, encoding = "auto") {
  const decode = (enc) => new TextDecoder(enc, { fatal: true }).decode(bytes);
  let text,
    used = encoding;
  try {
    if (used === "auto") {
      try {
        text = decode("utf-8");
        used = "utf-8";
      } catch {
        text = decode("shift_jis");
        used = "shift_jis";
      }
    } else text = decode(used);
  } catch {
    throw Error("E101 文字コードを UTF-8 または CP932 に変更してください");
  }
  if (/[\0\ufffd]/.test(text))
    throw Error(
      "E101 置換文字または不正な文字があります。文字コードを確認してください",
    );
  const { data, errors } = Papa.parse(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", "\t", ";"],
  });
  if (errors.length)
    throw Error(
      "E101 CSV の区切り・引用符を確認してください（レコード " +
        ((errors[0].row ?? 0) + 1) +
        "）",
    );
  const header = data.shift()?.map((s) => s.trim());
  if (!header?.length || !data.length)
    throw Error("E101 見出しとデータ行が必要です");
  return { header, rows: data, encoding: used };
}
export async function readCsv(file, encoding = "auto") {
  return decodeCsv(await file.arrayBuffer(), encoding);
}
export async function readProject(file) {
  const bytes = await file.arrayBuffer();
  return parseProject(() =>
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
}
/** 案件 JSON の文字列、または文字列を返す関数を受け取る。 */
export function parseProject(source) {
  try {
    return validate(
      JSON.parse(typeof source === "function" ? source() : source),
    );
  } catch (e) {
    throw Error(
      e.message.startsWith("E301")
        ? e.message
        : "E301 JSON の形式・文字コードが不正です",
    );
  }
}
export function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
