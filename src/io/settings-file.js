// HTML と同じ場所に置く設定ファイルの読み書き。
//
// file:// で開いたページは、隣の JSON を読み込めない。スタイルシートだけは確認なしで
// 読み込めるため、カスタムプロパティの値として JSON を書く。コードとしては実行されない。
// 書き込みは File System Access API を使う。ブラウザの制約により、保存場所は最初に利用者が
// 選び、file:// では起動ごとに一度、編集の許可が要る。
export const fileName = "ProjectScope.settings.css";
const property = "--projectscope-settings";
export const version = 2;

export const encode = (data) =>
  `@charset "utf-8";
/* ProjectScope の表示設定。画面の変更に合わせて自動で更新します。削除すると初期表示に戻ります。 */
:root {
${property}: ${JSON.stringify(data, null, 2)};
}
`;
export function decode(text) {
  const start = text.indexOf(property + ":"),
    end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  return parse(
    text
      .slice(start + property.length + 1, end)
      .trim()
      .replace(/;$/, ""),
  );
}
function parse(text) {
  try {
    const v = JSON.parse(text);
    return [1, version].includes(v?.version) ? v : null;
  } catch {
    return null;
  }
}

/** @returns {Promise<{ found: boolean, data: any }>} */
export function readSibling() {
  return new Promise((resolve) => {
    const link = document.createElement("link");
    const done = (found, data = null) => {
      link.remove();
      resolve({ found, data });
    };
    link.rel = "stylesheet";
    link.href = fileName + "?" + Date.now();
    link.onerror = () => done(false);
    link.onload = () =>
      done(
        true,
        parse(
          getComputedStyle(document.documentElement).getPropertyValue(property),
        ),
      );
    document.head.append(link);
  });
}

// 選んだファイルへの参照は文字列にできないため、IndexedDB に置く。設定の中身は置かない。
// フォルダーを移動・複製したときに元のファイルへ書かないよう、HTML の場所ごとに分ける。
const place = () => location.href.replace(/[^/]*$/, "");
/** @returns {Promise<any>} */
function handles(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("ProjectScope", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("files", mode),
        request = run(tx.objectStore("files"));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export const loadHandle = () =>
  handles("readonly", (s) => s.get(place())).catch(() => null);
export const storeHandle = (handle) =>
  handles("readwrite", (s) => s.put(handle, place())).catch(() => null);

export const supported = () => "showSaveFilePicker" in window;
export const pick = () =>
  /** @type {any} */ (window).showSaveFilePicker({
    id: "settings",
    suggestedName: fileName,
    types: [
      {
        description: "ProjectScope の表示設定",
        accept: { "text/css": [".css"] },
      },
    ],
  });
export async function readFile(handle) {
  return decode(await (await handle.getFile()).text());
}
export async function writeFile(handle, data) {
  const out = await handle.createWritable();
  await out.write(encode(data));
  await out.close();
}
/** 保存ダイアログに貼り付けられる形の、設定ファイルのフルパス。 */
export function targetPath() {
  const { protocol, host, pathname } = location;
  if (protocol !== "file:") return fileName;
  const path = decodeURIComponent(pathname).replace(/[^/]*$/, "") + fileName;
  if (host) return ("//" + host + path).replaceAll("/", "\\");
  return /^\/[a-z]:/i.test(path) ? path.slice(1).replaceAll("/", "\\") : path;
}
