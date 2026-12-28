import test from "node:test";
import assert from "node:assert/strict";
import {
  capture,
  cleanCommon,
  cleanProject,
  cleanProjects,
  projectKey,
  restore,
  upgradeCommon,
} from "../domain/preferences.js";
import { encode, decode } from "../io/settings-file.js";

const initial = {
  page: "graph",
  tab: "progress",
  keyword: "",
  filters: {},
  status: "",
  scope: {},
  group: "",
  sort: "key",
  desc: false,
  tree: true,
  light: true,
  base: true,
  predict: true,
  dep: true,
  columns: { gantt: ["key", "title"], list: ["key", "title", "due"] },
  widths: {},
  from: "2026-12-01",
  to: "2026-12-31",
  unit: "day",
  zoom: 100,
  ids: null,
};
test("変更した表示設定をファイル経由で復元する", () => {
  const view = {
    ...initial,
    page: "gantt",
    unit: "week",
    zoom: "125",
    keyword: "帳票",
    from: "2026-11-01",
    filters: {
      type: [],
      rawStatus: ["処理中", '引用"符\\改\n行'],
      assigneeId: [""],
    },
    status: "open",
    scope: { from: "", to: "2026-12-20", values: { system: ["受注;}/*"] } },
    group: "phase",
    sort: "due",
    desc: true,
    dep: false,
    columns: { ...initial.columns, gantt: ["key", "due", "title"] },
    widths: { title: 300.4 },
  };
  const saved = capture(view, { navigation: false, detailWidth: 640 });
  const file = decode(
    encode({
      version: 1,
      common: saved.common,
      projects: { X: saved.project },
    }),
  );
  const v = restore(initial, file.common, file.projects.X);
  assert.deepEqual(v.filters, {
    rawStatus: ["処理中", '引用"符\\改\n行'],
    assigneeId: [""],
  });
  assert.deepEqual(v.scope, {
    to: "2026-12-20",
    values: { system: ["受注;}/*"] },
  });
  assert.deepEqual(
    [v.page, v.unit, v.zoom, v.status, v.group, v.sort, v.desc, v.dep],
    ["gantt", "week", 125, "open", "phase", "due", true, false],
  );
  assert.deepEqual(v.columns, {
    gantt: ["key", "due", "title"],
    list: initial.columns.list,
  });
  assert.equal(v.widths.title, 300);
  assert.equal(file.common.detailWidth, 640);
  assert.equal(file.common.navigation, false);
  // 検索語と表示期間は持ち越さない。
  assert.equal(v.keyword, "");
  assert.equal(v.from, "2026-12-01");
  assert.doesNotMatch(encode(file), /帳票/);
});
test("指標の内訳を開いている間は元の絞り込みを保存する", () => {
  const { project } = capture(
    {
      ...initial,
      page: "list",
      ids: new Set(["1"]),
      returnTo: {
        page: "graph",
        tab: "evm",
        status: "late",
        filters: { type: ["バグ"] },
      },
    },
    {},
  );
  assert.equal(project.page, "graph");
  assert.equal(project.status, "late");
  assert.deepEqual(project.filters, { type: ["バグ"] });
});
test("壊れた値や未知の項目は初期表示に戻す", () => {
  for (const raw of [
    null,
    1,
    "x",
    [],
    { columns: 1, widths: [], zoom: 7, tree: "yes" },
  ]) {
    const c = cleanCommon(raw);
    assert.deepEqual(
      [c.zoom, c.tree, c.columns, c.widths],
      [undefined, undefined, {}, {}],
    );
  }
  const p = cleanProject({
    page: "admin",
    unit: "hour",
    filters: { type: "バグ", rawStatus: [1, null, "完了"], secret: ["x"] },
    scope: { from: "2026-02-30", values: { system: [], other: ["x"] } },
    sort: "constructor",
  });
  assert.deepEqual(p, { filters: { rawStatus: ["完了"] }, scope: {} });
  assert.deepEqual(cleanProjects("x"), {});
  const v = restore(
    initial,
    { columns: { gantt: ["due", "none"] } },
    { unit: "day" },
  );
  assert.deepEqual(v.columns.gantt, ["key", "due"]);
  // 重複を除き、課題番号は先頭に固定する。
  assert.deepEqual(
    cleanCommon({ columns: { list: ["due", "r", "key", "due"] } }).columns.list,
    ["key", "due", "r"],
  );
  // 期間が長すぎて日単位で描けないときは、自動で選んだ単位を使う。
  const long = { ...initial, from: "1950-01-01", unit: "month" };
  assert.equal(restore(long, {}, { unit: "day" }).unit, "month");
  for (const text of [
    "",
    ":root {}",
    encode({ version: 3 }),
    encode({ version: 1 }).slice(0, -8),
  ])
    assert.equal(decode(text), null);
});
test("以前の初期表示のまま保存した列は、状態を加えた初期表示に切り替える", () => {
  const old = ["key", "title", "assigneeId", "r"];
  const columns = (version, gantt) =>
    upgradeCommon({ version, common: { columns: { gantt } } }).columns;
  assert.deepEqual(columns(1, old), {});
  assert.deepEqual(columns(1, ["key", "r"]), { gantt: ["key", "r"] });
  assert.deepEqual(columns(2, old), { gantt: old });
});
test("廃止した画面を開いたまま保存した設定は、同じ内容のタブで開く", () => {
  const opened = (page, tab) => {
    const v = restore(initial, {}, cleanProject({ page, tab }));
    return [v.page, v.tab];
  };
  assert.deepEqual(opened("home", "evm"), ["graph", "progress"]);
  assert.deepEqual(opened("users", "people"), ["graph", "people"]);
  assert.deepEqual(opened("users", "quality"), ["graph", "quality"]);
  assert.deepEqual(opened("users"), ["graph", "people"]);
  assert.deepEqual(opened("graph", "evm"), ["graph", "evm"]);
});
test("案件は取得元で識別する", () => {
  const source = { service: "backlog", instance: "local:PJ", projectKey: "PJ" };
  assert.equal(projectKey({ source }), "backlog local:PJ PJ");
});
