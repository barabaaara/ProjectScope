// 画面の表示設定。案件データとは別に保存し、分析の結果や案件の版には影響させない。
import { dimensions } from "../import/normalize.js";
import { axis, validDate } from "./schedule.js";
import { extracts, filterFields, groups, orderFields } from "./rows.js";

export const pages = {
  gantt: "ガントチャート",
  list: "チケット一覧",
  graph: "分析",
};
const tabs = ["progress", "evm", "people", "quality", "risks", "history"];
export const zooms = [60, 80, 100, 125, 150];
const layers = ["tree", "light", "base", "predict", "dep"];

const object = (v) =>
  v && typeof v === "object" && !Array.isArray(v) ? v : {};
const within = (v, min, max) =>
  Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : undefined;
const listed = (v, keys) => (keys.includes(v) ? v : undefined);
const flag = (v) => (typeof v === "boolean" ? v : undefined);
/** 知らない項目、文字列以外の値、選択のない項目を除く。 */
const choices = (v, fields) =>
  Object.fromEntries(
    Object.keys(fields)
      .map((k) => [
        k,
        Array.isArray(object(v)[k])
          ? v[k].filter((x) => typeof x === "string")
          : [],
      ])
      .filter(([, x]) => x.length),
  );
const defined = (v) =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));

/** 全案件で共通の設定。ファイルを手で編集した場合も、使える値だけを採用する。 */
export function cleanCommon(raw) {
  const v = object(raw),
    columns = object(v.columns),
    known = Object.keys(orderFields);
  // 並び順も利用者の設定として残す。課題番号だけは常に先頭へ置く。
  const shown = (id) =>
    Array.isArray(columns[id])
      ? [...new Set(["key", ...columns[id].filter((k) => known.includes(k))])]
      : undefined;
  return defined({
    navigation: flag(v.navigation),
    detailWidth: within(v.detailWidth, 360, 10000),
    zoom: listed(Number(v.zoom), zooms),
    ...Object.fromEntries(layers.map((k) => [k, flag(v[k])])),
    columns: defined({ gantt: shown("gantt"), list: shown("list") }),
    widths: defined(
      Object.fromEntries(
        known.map((k) => [k, within(object(v.widths)[k], 65, 700)]),
      ),
    ),
  });
}
/** 版1の初期表示のまま保存されたガントの列は、状態を加えた初期表示に切り替える。 */
export function upgradeCommon({ version, common }) {
  const v = cleanCommon(common);
  if (version === 1 && v.columns.gantt?.join() === "key,title,assigneeId,r")
    delete v.columns.gantt;
  return v;
}
/** 廃止した「ダッシュボード」「要員試算」は、同じ内容を表示する「分析」のタブに読み替える。 */
function movedPage({ page, tab }) {
  if (page === "home") return { page: "graph", tab: "progress" };
  if (page === "users") return { page: "graph", tab: tab ?? "people" };
}
/** 案件ごとの設定。 */
export function cleanProject(raw) {
  const v = { ...object(raw), ...movedPage(object(raw)) },
    s = object(v.scope),
    values = choices(s.values, dimensions);
  const date = (x) => (typeof x === "string" && validDate(x) ? x : undefined);
  return defined({
    page: listed(v.page, Object.keys(pages)),
    tab: listed(v.tab, tabs),
    unit: listed(v.unit, ["day", "week", "month"]),
    filters: choices(v.filters, filterFields),
    status: listed(v.status, Object.keys(extracts)),
    scope: defined({
      from: date(s.from),
      to: date(s.to),
      excludeUndated: s.excludeUndated === true || undefined,
      values: Object.keys(values).length ? values : undefined,
    }),
    group: listed(v.group, Object.keys(groups)),
    sort: listed(v.sort, Object.keys(orderFields)),
    desc: flag(v.desc),
  });
}
export const cleanProjects = (raw) =>
  Object.fromEntries(
    Object.entries(object(raw)).map(([k, v]) => [k, cleanProject(v)]),
  );
/** 指標の内訳を見ている間は、戻り先の絞り込みを残す。 */
export function capture(v, shell) {
  const back = v.ids && v.returnTo ? v.returnTo : {};
  return {
    common: cleanCommon({ ...v, ...shell }),
    project: cleanProject({ ...v, ...back }),
  };
}
/** 初期表示に、保存した設定を重ねる。 */
export function restore(initial, common, project) {
  const c = cleanCommon(common),
    p = cleanProject(project),
    v = { ...initial, ...c, ...p };
  delete v.navigation;
  delete v.detailWidth;
  v.columns = { ...initial.columns, ...c.columns };
  v.widths = { ...initial.widths, ...c.widths };
  try {
    axis(v.from, v.to, v.unit);
  } catch {
    v.unit = initial.unit;
  }
  return v;
}
/** 取り込み直しても同じ案件と分かるよう、取得元で識別する。 */
export const projectKey = ({ source }) =>
  [source.service, source.instance, source.projectKey].join(" ");
