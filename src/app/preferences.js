import { $, esc, icon, notice } from "../ui/utils.js";
import * as file from "../io/settings-file.js";
import { cleanProjects, upgradeCommon } from "../domain/preferences.js";

// 続けて変更したときは、最後の変更からこの時間が過ぎてから一度だけ書く。
const DELAY = 300;
const now = () => performance.now();

let data = { version: file.version, savedAt: "", common: {}, projects: {} };
let handle = null;
/** missing: 未作成, locked: 起動後の許可待ち, ready: 自動保存中, off: 今回は保存しない */
let state = "missing";
let last = null,
  timer,
  writing = false,
  asking = false;
const touched = new Set();
const status = { readMs: null, writeMs: null, savedAt: null, broken: false };

export const common = () => data.common;
export const project = (key) => data.projects[key] || {};
export const info = () => ({ ...status, state, supported: file.supported() });

export async function load() {
  const t = now(),
    { found, data: saved } = await file.readSibling();
  if (saved)
    data = {
      version: file.version,
      savedAt: saved.savedAt || "",
      common: upgradeCommon(saved),
      projects: cleanProjects(saved.projects),
    };
  status.readMs = found ? now() - t : null;
  status.broken = found && !saved;
  if (status.broken)
    notice(file.fileName + " を読み取れないため、初期表示で開きました", true);
  // ファイルが消されていれば、以前の参照は使わず作り直す。
  if (found && file.supported()) handle = await file.loadHandle();
  if (handle)
    state =
      (await handle.queryPermission({ mode: "readwrite" })) === "granted"
        ? "ready"
        : "locked";
}

/** 画面の状態を控え、利用者が変えたときだけ保存する。 */
export function update(key, next) {
  const { page, tab, ...rest } = next.project;
  const seen = {
    key,
    strong: JSON.stringify([next.common, rest]),
    weak: page + tab,
  };
  const before = last;
  last = seen;
  // 案件を開いた直後の状態は、変更として扱わない。
  if (!before || before.key !== key) return;
  const changed = before.strong !== seen.strong;
  if (!changed && before.weak === seen.weak) return;
  data.common = next.common;
  data.projects[key] = next.project;
  touched.add(key);
  save(changed);
}
export function forget() {
  last = null;
}
export function reset(key) {
  data.common = {};
  data.projects[key] = {};
  touched.add(key);
  last = null;
  if (state !== "missing") save(true);
}

/** 画面の切り替えだけでは確認を出さず、次に設定を変えたときに一緒に保存する。 */
function save(changed) {
  if (state === "ready") {
    clearTimeout(timer);
    timer = setTimeout(write, DELAY);
  } else if (changed && state === "locked") unlock();
  else if (changed && state === "missing" && file.supported()) ask();
}
async function unlock() {
  if (asking) return;
  asking = true;
  try {
    const answer = await handle.requestPermission({ mode: "readwrite" });
    if (answer === "granted") {
      state = "ready";
      await write();
    } else {
      state = "off";
      notice(
        "今回は設定ファイルに保存しません。「計画・設定」から再開できます",
      );
    }
  } catch {
    // クリックやキー操作の直後でなければ確認を出せない。次の変更で改めて求める。
  } finally {
    asking = false;
  }
}
async function write() {
  clearTimeout(timer);
  if (writing) {
    timer = setTimeout(write, DELAY);
    return;
  }
  writing = true;
  const t = now();
  let keys = [];
  try {
    // 別のタブで保存した、ほかの案件の設定を消さない。
    const disk = await file.readFile(handle);
    for (const [k, v] of Object.entries(cleanProjects(disk?.projects)))
      if (!touched.has(k)) data.projects[k] = v;
    data.savedAt = new Date().toISOString();
    // 書き込み中に変わった分は、次の保存に回す。
    keys = [...touched];
    touched.clear();
    await file.writeFile(handle, data);
    status.writeMs = now() - t;
    status.savedAt = data.savedAt;
    status.broken = false;
  } catch (e) {
    keys.forEach((k) => touched.add(k));
    state = e.name === "NotAllowedError" ? "locked" : "missing";
    if (state === "missing") {
      handle = null;
      notice(
        "設定ファイルに保存できませんでした。次に設定を変えたときに作り直せます",
        true,
      );
    }
  } finally {
    writing = false;
  }
}
/** 保存場所を選び、次回の起動時に読める場所かどうかまで確かめる。 */
export async function create() {
  let picked;
  try {
    picked = await file.pick();
  } catch (e) {
    if (e.name === "AbortError") return false;
    notice(
      "ブラウザまたは組織の設定により、設定ファイルを作成できません",
      true,
    );
    state = "off";
    close();
    return false;
  }
  const t = now();
  try {
    data.savedAt = new Date().toISOString();
    await file.writeFile(picked, data);
    status.writeMs = now() - t;
  } catch {
    notice("設定ファイルに書き込めませんでした", true);
    return false;
  }
  const { data: saved } = await file.readSibling();
  if (saved?.savedAt !== data.savedAt) {
    notice(
      "保存場所またはファイル名が違うため、次回の起動時に読み込めません。もう一度作成してください。いま保存したファイルは削除してかまいません",
      true,
    );
    state = "missing";
    return false;
  }
  handle = picked;
  state = "ready";
  close();
  touched.clear();
  status.savedAt = data.savedAt;
  status.broken = false;
  await file.storeHandle(picked);
  notice("設定ファイルを作成しました。以降の変更は自動で保存します");
  return true;
}
/** 停止中・許可待ちからの再開。参照がなければ作成から始める。 */
export async function resume() {
  if (!handle) return create();
  state = "locked";
  await unlock();
  return info().state === "ready";
}

const close = () => {
  $("#ask").hidden = true;
  $("#ask").innerHTML = "";
};
function ask() {
  const el = $("#ask");
  if (!el.hidden) return;
  el.innerHTML = `<strong>変更した表示設定を次回も使いますか？</strong>
 <p>ProjectScope.html と同じフォルダーに設定ファイルを作成します。場所を選ぶのは最初の1回だけです。次回からは、起動後に初めて設定を変えたときだけ、ブラウザが編集の許可を確認します。</p>
 <code>${esc(file.targetPath())}</code>
 <p class="quiet">「パスをコピー」を押すと、次の画面のファイル名欄に貼り付けて保存できます。</p>
 <div class="row"><button id="askCopy">${icon("copy")}パスをコピー</button><span class="spacer"></span><button class="plain" id="askLater">今はしない</button><button class="primary" id="askCreate">設定ファイルを作成</button></div>`;
  el.hidden = false;
  $("#askLater").onclick = () => {
    state = "off";
    close();
  };
  $("#askCreate").onclick = create;
  $("#askCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(file.targetPath());
      notice("コピーしました");
    } catch {
      notice("コピーできません。パスを選択してコピーしてください", true);
    }
  };
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "ready" && touched.size && !writing) write();
});
