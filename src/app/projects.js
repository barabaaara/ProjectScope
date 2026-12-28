// 案件の控えの管理。変更のたびに書き込み、起動時と案件の切り替えで読み出す。
import { notice, pause } from "../ui/utils.js";
import * as store from "../io/project-store.js";
import { parseProject } from "../io/files.js";
import { serializeProject } from "../output/project.js";
import { heading } from "../domain/project.js";

const now = () => new Date().toISOString();

/**
 * 表示中の案件の控え。state の意味は次のとおり。
 * writing: 書き込み中, kept: 控えが最新, failed: 書き込めなかった, off: このタブでは控えない
 * @type {{ id: string, stamp: string | null, state: string, next: any[] | null } | null}
 */
let copy = null;
let changed = () => {};
export const watch = (fn) => (changed = fn);

/** 変更が控えに残っているか、まもなく残る。 */
export const safe = () => ["kept", "writing"].includes(copy?.state);
/** 変更が控えに残っている。 */
export const kept = () => copy?.state === "kept";

// 書き込み、見出しの変更、削除の順序を保つ。
let queue = Promise.resolve();
function enqueue(run) {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

/**
 * 案件の控えを書く。
 * @param {boolean} opened 案件を開いた直後。以前の控えがあれば置き換える。
 */
export function keep(p, dirty, opened) {
  if (opened || !copy)
    copy = {
      id: p.project.projectId,
      stamp: null,
      state: "writing",
      next: null,
    };
  const mine = copy;
  if (mine.state !== "off") {
    mine.state = "writing";
    mine.next = [p, dirty];
    enqueue(() => write(mine));
  }
  changed();
}
async function write(mine) {
  // 画面の更新を待ってから書く。続けて変更した分は、最後の一回にまとめる。
  await pause();
  if (!mine.next) return;
  const [p, dirty] = mine.next;
  mine.next = null;
  try {
    const at = now(),
      stamp = crypto.randomUUID(),
      text = serializeProject(p, at),
      entry = { ...heading(p), dirty, stamp, storedAt: at };
    if (!(await store.write(entry, text, mine.stamp))) {
      if (
        !confirm(
          p.project.name +
            " は、別のタブで変更または消去されました。このタブの内容で控えを上書きしますか？\nキャンセルすると、このタブの変更は控えに残しません。必要な変更は JSON に保存してください。",
        )
      ) {
        mine.state = "off";
        return changed();
      }
      await store.write(entry, text);
    }
    mine.stamp = stamp;
    if (!mine.next) mine.state = "kept";
  } catch {
    mine.state = "failed";
    notice(
      "ブラウザ内に控えを保存できませんでした。変更は「保存」で JSON に残してください",
      true,
    );
  }
  changed();
}
/** 控えから開いたとき。中身は書き直さず、開いた日時だけを変える。 */
export function opened(entry) {
  copy = { id: entry.id, stamp: entry.stamp, state: "kept", next: null };
  enqueue(() => store.amend(entry.id, entry.stamp, { openedAt: now() })).catch(
    () => {},
  );
  changed();
}
/** 表示中の内容を JSON に保存したとき。 */
export function exported() {
  const mine = copy;
  if (mine)
    enqueue(() => store.amend(mine.id, mine.stamp, { dirty: false })).catch(
      () => {},
    );
}

/** 最近開いた順の見出し。 */
export async function list() {
  await queue;
  return (await store.list()).sort((a, b) =>
    a.openedAt < b.openedAt ? 1 : a.openedAt > b.openedAt ? -1 : 0,
  );
}
const decode = (found) =>
  found && { entry: found.entry, project: parseProject(found.text) };
export async function read(id) {
  await queue;
  const found = decode(await store.read(id));
  if (!found) throw Error("この案件の控えは削除されています");
  return found;
}
export const last = async () => decode(await store.last());
export async function remove(id) {
  if (copy?.id === id) copy = null;
  await enqueue(() => store.remove(id));
}
/** 開こうとしている JSON にない内容が控えにあれば、その見出しを返す。 */
export async function newer(p) {
  await queue;
  const found = await store.read(p.project.projectId).catch(() => null);
  if (!found) return null;
  const { entry, text } = found;
  if (text === serializeProject(p, entry.storedAt)) return null;
  return entry.dirty || entry.revision >= p.project.revision ? entry : null;
}
