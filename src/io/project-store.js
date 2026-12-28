// 案件の控えの読み書き。ブラウザ内の IndexedDB に、案件 JSON と同じ文字列を置く。
//
// file:// で開いたページは、選んだファイルを次回の起動時に許可なしで読めない。
// IndexedDB だけは操作なしで読めるため、前回の案件の自動表示に使う。
// 表示設定の参照とは別のデータベースにする。同じデータベースの版を上げると、
// 以前の HTML から表示設定の保存先を開けなくなる。
const name = "ProjectScope.projects";
// entries: 一覧用の見出し, contents: 案件 JSON の文字列, state: 最後に開いた案件
const stores = ["entries", "contents", "state"];

/** @returns {Promise<IDBDatabase>} */
const connect = () =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () =>
      stores.forEach((s) => open.result.createObjectStore(s));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
/** @returns {Promise<any>} */
const got = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
/** 見出しと中身を必ず一緒に更新する。途中で失敗したときは、どちらも変えない。 */
async function transaction(mode, run) {
  const db = await connect();
  try {
    const tx = db.transaction(stores, mode, { durability: "strict" });
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error("控えの処理を中止しました"));
    });
    const [entries, contents, state] = stores.map((s) => tx.objectStore(s));
    const result = run({ entries, contents, state }).catch((e) => {
      tx.abort();
      throw e;
    });
    return (await Promise.all([result, done]))[0];
  } finally {
    db.close();
  }
}
const load = async ({ entries, contents }, id) => {
  const entry = await got(entries.get(id)),
    text = entry && (await got(contents.get(id)));
  return text ? { entry, text } : null;
};

/** @returns {Promise<any[]>} */
export const list = () =>
  transaction("readonly", (s) => got(s.entries.getAll()));
/** @returns {Promise<{ entry: any, text: string } | null>} */
export const read = (id) => transaction("readonly", (s) => load(s, id));
/** @returns {Promise<{ entry: any, text: string } | null>} */
export const last = () =>
  transaction("readonly", async (s) => {
    const id = await got(s.state.get("last"));
    return id ? load(s, id) : null;
  });
/**
 * 控えを書く。expected を渡したときは、その版から変わっていない場合だけ書き、
 * ほかのタブで更新・削除されていれば何もせず false を返す。
 */
export const write = (entry, text, expected) =>
  transaction("readwrite", async ({ entries, contents, state }) => {
    const before = await got(entries.get(entry.id));
    if (expected && before?.stamp !== expected) return false;
    const openedAt = expected ? before.openedAt : entry.storedAt;
    entries.put({ ...entry, openedAt }, entry.id);
    contents.put(text, entry.id);
    // 開いた直後だけ、次回に自動で開く案件にする。別のタブで後から開いた案件を優先する。
    if (!expected) state.put(entry.id, "last");
    return true;
  });
/** 見出しだけを変える。中身がほかのタブで変わっていれば何もしない。 */
export const amend = (id, stamp, patch) =>
  transaction("readwrite", async ({ entries, state }) => {
    const before = await got(entries.get(id));
    if (before?.stamp !== stamp) return;
    entries.put({ ...before, ...patch }, id);
    if (patch.openedAt) state.put(id, "last");
  });
export const remove = (id) =>
  transaction("readwrite", async ({ entries, contents, state }) => {
    entries.delete(id);
    contents.delete(id);
    if ((await got(state.get("last"))) === id) state.delete("last");
  });
