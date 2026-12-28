import {
  modal,
  $,
  $$,
  icon,
  esc,
  input,
  select,
  check,
  table,
  val,
  yes,
  message,
  progressModes,
  dateTime,
} from "./utils.js";
import {
  dimensions,
  labels,
  rateOf,
  statusChoices,
  statusOf,
  bp,
  seconds,
} from "../import/normalize.js";
import { riskNames, dimension, analyze } from "../domain/analysis.js";
import { validDate, localDate } from "../domain/schedule.js";
import { targetPath } from "../io/settings-file.js";
import {
  config,
  register,
  revise,
  settingsVersion,
} from "../domain/project.js";
export function filters(app) {
  const v = app.v,
    scope = v.scope,
    fields = Object.entries(dimensions);
  const d = modal(
    "分析対象を絞り込む",
    `<p>同じ分類内は「いずれか」、分類間は「すべて」で集計します。Ctrl キーで複数選択できます。</p>
 <div class="row">${input("f1", "計画開始・期限と重なる期間", scope.from, "date")}${input("f2", "～", scope.to, "date")}${check("nodate", "日程不明を除く", scope.excludeUndated)}</div>
 <div class="form">${fields
   .map(([k, name]) => {
     const values = [
       ...new Set(
         [...app.a.all, ...(app.a.plan?.items || [])].flatMap((t) =>
           dimension(t, k),
         ),
       ),
     ].sort();
     return `<label>${name}<select id="f-${k}" size="4" multiple>${["", ...values].map((x) => `<option value="${esc(x)}" ${scope.values?.[k]?.includes(x) ? "selected" : ""}>${esc(x || "未設定")}</option>`).join("")}</select></label>`;
   })
   .join("")}</div>`,
    '<button id="use" class="primary">適用</button><button id="clear">すべて解除</button>',
  );
  const use = (scope) => {
    v.scope = scope;
    v.ids = null;
    v.positions = {};
    d.close();
    app.render();
  };
  $("#clear").onclick = () => use({});
  $("#use").onclick = () => {
    if (val("f2") && val("f1") > val("f2"))
      return message("期間が逆転しています");
    use({
      from: val("f1"),
      to: val("f2"),
      excludeUndated: yes("nodate"),
      values: Object.fromEntries(
        fields
          .map(([k]) => [
            k,
            [...$("#f-" + k).selectedOptions].map((x) => x.value),
          ])
          .filter(([, v]) => v.length),
      ),
    });
  };
}
const number = (id, label, value, max = 100) =>
  input(
    id,
    label,
    value,
    "number",
    'min="0" step="0.01" max="' + max + '" required',
  );
const dates = (s) => s.split(/[\s,、]+/).filter(Boolean);
const ms = (v) => v.toFixed(v < 10 ? 1 : 0) + " ms";
const viewStatus = ({ supported, state, readMs, writeMs, savedAt }) =>
  [
    !supported
      ? "このブラウザでは設定ファイルを作成できません"
      : {
          missing: "未作成。初期表示で起動します",
          locked:
            "読込済み。最初に変更したとき、ブラウザが編集の許可を確認します",
          ready: "自動で保存しています",
          off: "今回は保存していません",
        }[state],
    readMs == null ? "" : "起動時の読込 " + ms(readMs),
    writeMs == null
      ? ""
      : "直近の保存 " + ms(writeMs) + "（" + dateTime(savedAt) + "）",
  ]
    .filter(Boolean)
    .join("　");
export function settings(app) {
  const { p } = app,
    c = config(p),
    last = p.snapshots.at(-1),
    saved = app.preferences.info();
  const names = [...new Set(last.observations.map((t) => t.rawStatus))],
    rates = names.map((name) => rateOf(name, c.rates));
  const except = (work) =>
    c.calendar.exceptions
      .filter((x) => x.work === work)
      .map((x) => x.date)
      .join(", ");
  const d = modal(
    "計画・案件設定",
    `<div class="form">${input("projectName", "案件名", p.project.name)}${input("deadline", "案件納期", c.deadline, "date")}${input("zone", "タイムゾーン", c.timeZone)}
 ${select("progress", "進捗率の採用方式", progressModes, c.modes.progress)}${select("planned", "予定進捗率", { even: "営業日均等", due: "期限一括" }, c.modes.planned)}${check("estimate", "残工数未入力時に予定×未進捗率で推定", c.modes.estimate)}</div>
 <details open><summary>当初計画・改訂計画</summary><p>最新取込の全独立作業を固定します。設定変更は先に保存してください。</p>
 ${
   p.plans.length
     ? table(
         ["版", "適用", "納期", "理由", "課題数"],
         p.plans.map((x, i) => [
           i ? "改訂 " + i : "当初",
           x.effectiveOn,
           x.deadline,
           x.reason,
           x.items.length,
         ]),
       )
     : "当初計画なし"
 }
 <div class="row">${input("effective", "適用日", last.dataDate, "date")}${input("planReason", "登録・変更理由")}<button id="register">${p.plans.length ? "改訂" : "当初"}計画を登録</button></div></details>
 <details><summary>状態対応・状態別換算</summary>${names.map((name, i) => `<div class="row">${select("map" + i, name || "状態なし", statusChoices(name), statusOf(name, c.statusMap))}${input("rate" + i, "換算 %", rates[i] == null ? "" : rates[i] / 100, "number", 'min="0" max="100" step=".01"')}</div>`).join("")}</details>
 <details><summary>営業日カレンダー</summary><div class="row">定休 ${[..."月火水木金土日"].map((k, i) => check("off" + i, k, c.calendar.weekend.includes(i + 1))).join("")}</div>
 <p>日付は YYYY-MM-DD のカンマ区切り。案件指定が祝日・曜日より優先されます。</p>
 ${input("holidays", "祝日（未登録なら祝日控除なし）", c.calendar.holidays?.join(", "))}${input("extraOff", "案件休業日", except(false))}${input("work", "案件稼働日", except(true))}</details>
 <details><summary>要員・稼働条件（${c.members.length}人）</summary><p>案件稼働率に兼務を反映してください。直接指定した日の枠からは休暇や会議を再控除しません。</p>
 <div id="members"></div><div class="row"><button id="addMember">＋ 要員を追加</button><button id="populate">担当者から追加（初期値 6h）</button></div></details>
 <details><summary>警告・品質の判定</summary><div class="form">${Object.entries(
   {
     soon: "期限間近（日以内）",
     stale: "更新停止（日以上）",
     review: "確認待ち（日以上）",
     repeat: "延期（回以上）",
   },
 )
   .map(([k, n]) => number(k, n, c.thresholds[k], 9999))
   .join("")}
 ${input("bug", "不具合種別（| 区切り）", c.bug)}${input("critical", "重大度（| 区切り）", c.critical)}</div>
 <h4>通知する項目</h4><div class="row">${Object.entries(riskNames)
   .map(([k, l]) => check("risk" + k, l, !c.disabled.includes(k)))
   .join("")}</div>
 <h4>通知から除外する状態</h4><div class="row">${["new", "active", "review"].map((k) => check("ignore" + k, labels[k], c.ignoreStatuses?.includes(k))).join("")}</div></details>
 <details id="viewSettings"><summary>表示設定の保存</summary><p>フィルター、分析条件、列、詳細パネルの幅などを ${esc(targetPath())} に自動で保存し、次回の起動時に使います。</p>
 <div class="info">${esc(viewStatus(saved))}</div>
 <div class="row">${saved.supported && saved.state !== "ready" ? `<button id="resumeView">${saved.state === "missing" ? "設定ファイルを作成" : "保存を再開"}</button>` : ""}<button id="resetView">${icon("undo")}表示設定を初期化</button></div></details>
 <details><summary>履歴・日次代表</summary>${p.snapshots.map((s, i) => `<label class="check"><input type="radio" name="rep${s.dataDate}" value="${i}" ${p.dailySelection[s.dataDate] === s.snapshotId ? "checked" : ""}>${esc([s.dataDate, s.origin, s.derivedAt ? "補正後" : "取込", dateTime(s.derivedAt || s.observedAt), s.scope.label, s.observations.length + "件"].join(" ・ "))}</label>`).join("")}</details>`,
    `<button class="danger plain" id="erase">${icon("delete")}案件を消去</button><span class="spacer"></span><button class="primary" id="use">${icon("save")}設定を保存</button>`,
  );
  let n = 0;
  function add(m) {
    const i = n++,
      el = document.createElement("div");
    el.className = "member";
    el.dataset.id = String(i);
    const lines = Object.entries(m.days || {}).map(([d, x]) =>
      [
        d,
        (x.leave || 0) / 3600,
        x.meeting == null ? "" : x.meeting / 3600,
        x.direct == null ? "" : x.direct / 3600,
      ].join(","),
    );
    el.innerHTML = `<div class="form">${input("name" + i, "担当者名", m.name)}${number("time" + i, "所定 h/日", m.seconds / 3600, 24)}${number("load" + i, "案件稼働 %", m.rate / 100)}
  ${number("meet" + i, "会議 h/日", m.meeting / 3600, 24)}${input("start" + i, "参加日", m.from, "date")}${input("end" + i, "終了日", m.to, "date")}</div>
  <label>日別指定（日付, 休暇h, 会議h, 直接指定h）<textarea id="days${i}" placeholder="2026-12-01,3,1,">${esc(lines.join("\n"))}</textarea></label><button>削除</button>`;
    $("button", el).onclick = () => el.remove();
    $("#members").append(el);
  }
  c.members.forEach(add);
  const create = (name) =>
    add({ name, seconds: 21600, rate: 10000, meeting: 0 });
  $("#addMember").onclick = () => create("");
  $("#populate").onclick = () => {
    const set = new Set($$(".member").map((el) => val("name" + el.dataset.id)));
    for (const name of new Set(last.observations.map((t) => t.assigneeId)))
      if (name && !set.has(name)) create(name);
  };
  $("#erase").onclick = () => app.erase();
  if ($("#resumeView"))
    $("#resumeView").onclick = () => {
      d.close();
      app.preferences.resume();
    };
  $("#resetView").onclick = () => {
    if (
      !confirm(
        "全案件共通の表示設定と、この案件のフィルター・並び順などを初期表示に戻しますか？ 案件データは変わりません。",
      )
    )
      return;
    d.close();
    app.preferences.reset();
  };
  $("#register").onclick = () => {
    try {
      const next = register(
        p,
        analyze(p),
        val("planReason"),
        val("effective"),
        val("deadline") || null,
        new Date().toISOString(),
      );
      d.close();
      app.change(next);
    } catch (e) {
      message(e.message);
    }
  };
  $("#use").onclick = () => {
    try {
      if (
        !val("projectName") ||
        !val("zone") ||
        $$("input", d).some((el) => !el.checkValidity())
      )
        throw Error("案件名・時刻・数値の入力を確認してください");
      const off = dates(val("extraOff")),
        work = dates(val("work")),
        holidays = dates(val("holidays"));
      if (
        [...off, ...work, ...holidays].some((x) => !validDate(x)) ||
        work.some((x) => off.includes(x))
      )
        throw Error("休日と稼働日の重複または日付形式を確認してください");
      const members = $$(".member").map((el) => {
        const i = el.dataset.id,
          days = {},
          name = val("name" + i);
        if (!name || (val("end" + i) && val("start" + i) > val("end" + i)))
          throw Error("要員名・参加期間を確認してください");
        for (const line of val("days" + i)
          .split("\n")
          .filter(Boolean)) {
          const [date, ...v] = line.split(",").map((x) => x.trim());
          if (
            !validDate(date) ||
            days[date] ||
            !v.length ||
            v.length > 3 ||
            v.some((x) => x && (seconds(x) == null || seconds(x) > 86400))
          )
            throw Error("日別指定の重複・形式を確認してください");
          days[date] = {
            leave: seconds(v[0]),
            meeting: seconds(v[1]),
            direct: seconds(v[2]),
          };
        }
        return {
          name,
          days,
          seconds: seconds(val("time" + i)),
          rate: bp(val("load" + i)),
          meeting: seconds(val("meet" + i)),
          from: val("start" + i) || null,
          to: val("end" + i) || null,
        };
      });
      if (new Set(members.map((m) => m.name)).size !== members.length)
        throw Error("要員名が重複しています");
      const settings = {
        ...c,
        members,
        timeZone: val("zone"),
        deadline: val("deadline") || null,
        calendar: {
          weekend: [1, 2, 3, 4, 5, 6, 7].filter((x) => yes("off" + (x - 1))),
          holidays,
          exceptions: [...off, ...work].map((date) => ({
            date,
            work: work.includes(date),
          })),
        },
        statusMap: {
          ...c.statusMap,
          ...Object.fromEntries(names.map((s, i) => [s, val("map" + i)])),
        },
        rates: {
          ...c.rates,
          ...Object.fromEntries(names.map((s, i) => [s, bp(val("rate" + i))])),
        },
        modes: {
          progress: val("progress"),
          planned: val("planned"),
          estimate: yes("estimate"),
        },
        thresholds: Object.fromEntries(
          Object.keys(c.thresholds).map((k) => [k, +val(k)]),
        ),
        disabled: Object.keys(riskNames).filter((k) => !yes("risk" + k)),
        ignoreStatuses: ["new", "active", "review"].filter((k) =>
          yes("ignore" + k),
        ),
        bug: val("bug"),
        critical: val("critical"),
      };
      const dailySelection = Object.fromEntries(
        $$('input[type="radio"]:checked', d).map((el) => {
          const s = p.snapshots[el.value];
          return [s.dataDate, s.snapshotId];
        }),
      );
      const next = settingsVersion(
        p,
        settings,
        localDate(Date.now(), settings.timeZone),
      );
      next.dailySelection = dailySelection;
      next.project.name = val("projectName");
      d.close();
      app.change(next);
    } catch (e) {
      message(e.message);
    }
  };
}
