import {
  $,
  $$,
  icon,
  bindTabs,
  esc,
  input,
  check,
  select,
  val,
  yes,
  options,
  modal,
  table,
  message,
  pause,
  dateTime,
} from "./utils.js";
import { readCsv, readProject } from "../io/files.js";
import { baseURL, connection } from "../io/api.js";
import { commit, config, defaults } from "../domain/project.js";
import { localDate, validDate } from "../domain/schedule.js";
import {
  fields,
  guess,
  statusChoices,
  normalize,
  readRows,
  statusOf,
} from "../import/normalize.js";
import { previewImport, sameSource } from "../import/reconcile.js";

const sourceName = ({ service, instance, projectKey }) =>
  [
    service === "backlog" ? "Backlog" : "Redmine",
    instance.startsWith("local:") ? "" : instance,
    projectKey,
  ]
    .filter(Boolean)
    .join(" ・ ");
export function acquire(app, mode = "csv", file = null) {
  const p = app.p,
    src = p?.project.source,
    original = configOrDefault(p);
  const d = modal(
    "データ取得",
    `<div class="tabs" id="methodTabs" role="tablist" aria-label="データの取得方法">${Object.entries(
      {
        csv: "CSV 取込",
        api: "API 接続",
        json: "案件を開く",
      },
    )
      .map(
        ([k, v]) =>
          `<button data-method="${k}" id="method-${k}" aria-controls="methodPanel" class="${mode === k ? "active" : ""}">${icon(k === "json" ? "open" : k === "api" ? "api" : "csv")}${v}</button>`,
      )
      .join("")}</div>
 <div id="methodPanel" role="tabpanel" aria-labelledby="method-${mode}"><div id="source"></div><div id="job" role="status"></div><div id="step"></div></div>`,
    `<button id="cancelJob" hidden>中断</button><button id="apply" class="primary" disabled>反映</button>`,
    () => {
      api = null;
      projects = [];
      abort();
    },
  );
  let controller,
    version = 0,
    csvFile = file,
    data,
    info,
    context,
    projects = [],
    api,
    selection,
    choices = {},
    mapping = {},
    states = {},
    running = false;
  const step = $("#step"),
    apply = $("#apply"),
    cancel = $("#cancelJob"),
    job = $("#job");
  const service = () => val("service"),
    now = () => new Date().toISOString();
  function clear() {
    version++;
    step.innerHTML = "";
    apply.disabled = true;
    job.textContent = "";
    message("");
    data = null;
    choices = {};
    states = {};
  }
  function busy(v) {
    running = v;
    cancel.hidden = !v;
    $$("#source input,#source button,#source select,.tabs button", d).forEach(
      (n) => (n.disabled = v),
    );
  }
  function abort() {
    controller?.abort();
    busy(false);
    clear();
  }
  cancel.onclick = () => {
    abort();
    job.textContent = "中断しました。確定済みデータは保持されています。";
  };
  async function run(label, fn) {
    if (running) return;
    clear();
    busy(true);
    controller = new AbortController();
    const token = version,
      signal = controller.signal;
    const progress = (s) => {
      if (token === version) job.textContent = s;
    };
    progress(label);
    try {
      await pause();
      signal.throwIfAborted();
      await fn(signal, progress);
    } catch (e) {
      if (token === version) {
        job.textContent = "";
        message(e.message + "　再試行または CSV 取込を選べます。");
      }
    } finally {
      if (token === version) busy(false);
    }
  }
  bindTabs($("#methodTabs"), (b) => {
    if (!running) acquire(app, b.dataset.method);
  });
  /** 控えから案件を開く。変更は控えに残るため、表示中の案件は保存を求めずに閉じる。 */
  async function openCopy(id) {
    let opened = false;
    await run("案件を読み込み中", async (signal) => {
      const { project, entry } = await app.projects.read(id);
      signal.throwIfAborted();
      app.replace(project, entry.dirty, true, entry);
      opened = app.p === project;
    });
    return opened;
  }
  async function recent() {
    const root = $("#recent");
    let list;
    try {
      list = await app.projects.list();
    } catch {
      root.innerHTML = `<p class="quiet">ブラウザ内の控えを読み込めません。JSON から開いてください。</p>`;
      return;
    }
    root.innerHTML = list.length
      ? `<ul class="projects">${list
          .map((x, i) => {
            const open = x.id === p?.project.projectId;
            return `<li><button data-open="${i}" ${open ? "disabled" : ""}>${icon("folderColor")}<span><strong>${esc(x.name)}</strong><small>${esc(sourceName(x.source))}</small><small>観測日 ${esc(x.dataDate)}　${x.count} 件${x.dirty ? "　<span>JSON 未保存</span>" : ""}</small></span>${open ? "<em>表示中</em>" : icon("right")}</button>
 ${open ? "" : `<button class="plain iconButton" data-remove="${i}" aria-label="${esc(x.name)} を一覧から削除" title="一覧から削除">${icon("delete")}</button>`}</li>`;
          })
          .join("")}</ul>`
      : `<p class="quiet">まだありません。CSV・API・JSON から開いた案件が、ここに並びます。</p>`;
    $$("[data-open]", root).forEach(
      (b) => (b.onclick = () => openCopy(list[b.dataset.open].id)),
    );
    $$("[data-remove]", root).forEach(
      (b) =>
        (b.onclick = async () => {
          const { id, name, dirty } = list[b.dataset.remove];
          if (
            running ||
            !confirm(
              name +
                " の控えをブラウザから削除しますか？ 保存済みの JSON ファイルは残ります。" +
                (dirty ? "\nJSON に保存していない変更は失われます。" : ""),
            )
          )
            return;
          try {
            await app.projects.remove(id);
          } catch {
            message("控えを削除できませんでした");
          }
          if (root.isConnected) recent();
        }),
    );
  }
  if (mode === "json") {
    $("#source").innerHTML =
      `<h3>過去に開いた案件</h3><div id="recent"></div><h3>ファイルから開く</h3><label class="drop">${icon("open")}案件 JSON を選択またはドロップ<input id="file" type="file" accept=".json"></label>`;
    recent();
    const load = (f) =>
      run("形式・参照先を確認中", async (signal) => {
        const next = await readProject(f),
          copy = await app.projects.newer(next);
        signal.throwIfAborted();
        const dates = next.snapshots.map((x) => x.dataDate).sort();
        job.textContent = "形式版 1 ・ " + next.project.source.service;
        step.innerHTML = table(
          ["案件名", "保存日時", "課題数", "履歴期間"],
          [
            [
              next.project.name,
              dateTime(next.savedAt),
              next.tickets.length,
              dates[0] + " ～ " + dates.at(-1),
            ],
          ],
        );
        if (copy)
          step.innerHTML += `<p class="warning">この案件の控えに、このファイルにない内容があります（控えの更新 ${esc(dateTime(copy.storedAt))}${copy.dirty ? "、JSON 未保存の変更あり" : ""}）。反映すると、控えをこのファイルの内容に置き換えます。控えを使う場合は、${copy.id === p?.project.projectId ? "反映せずに閉じてください" : "上の一覧から開いてください"}。</p>`;
        apply.disabled = false;
        apply.onclick = () => app.replace(next, false, true);
      });
    bindFile(load);
    if (file) load(file);
    return;
  }
  $("#source").innerHTML =
    `<div class="row">${select("service", "サービス", { backlog: "Backlog", redmine: "Redmine" }, src?.service)}
 ${mode === "csv" ? input("name", "案件名", p?.project.name) + input("key", "案件識別子", src?.projectKey) + input("dataDate", "観測日", localDate(now(), original.timeZone), "date") : ""}</div><div id="method"></div>`;
  function bindFile(load) {
    $("#file").onchange = (e) => e.target.files[0] && load(e.target.files[0]);
    const drop = $(".drop", d);
    drop.ondragover = (e) => {
      e.preventDefault();
      if (!running) drop.classList.add("dragging");
    };
    drop.ondragleave = () => drop.classList.remove("dragging");
    drop.ondrop = (e) => {
      drop.classList.remove("dragging");
      e.preventDefault();
      e.stopPropagation();
      if (!running && e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
    };
  }
  function configOrDefault(x) {
    return x ? config(x) : defaults();
  }
  function preview(source, extra) {
    context = p && sameSource(src, source) ? p : null;
    const link =
      p &&
      src.service === source.service &&
      src.instance.startsWith("local:") &&
      mode === "api";
    info = {
      source,
      name: extra.name,
      dataDate: extra.date,
      observedAt: now(),
      origin: mode,
      scope: extra.scope,
      work: extra.work,
      warning: extra.warning,
      extras: extra.extras,
      link: false,
    };
    const header = data.header;
    step.innerHTML = `<h3>取込内容の確認</h3><p>${esc([service(), source.instance, source.projectKey, extra.name, extra.date, dateTime(info.observedAt), extra.scope.label].join("　/　"))}</p>
   ${link ? check("link", "現在の CSV 案件「" + p.project.name + "」と同じ接続先・プロジェクトとして照合する") : ""}
   ${p && !context ? '<p class="warning" id="separate">別案件として開きます。既存の計画・補正は引き継ぎません。</p>' : ""}
   <div id="sameSource"></div>
   <details><summary>見出しと先頭10件 ・ ${esc(data.encoding || "API")}</summary>${table(
     header.map((h, i) => i + 1 + " " + h),
     data.rows
       .slice(0, 10)
       .map((r) =>
         r.map((v) =>
           typeof v === "object" ? "" : String(v ?? "").slice(0, 160),
         ),
       ),
   )}</details>
   <details id="mapping"><summary>列の対応を変更　・　工数は時間、進捗は 0 ～ 100%</summary><div class="form" id="cols"></div></details>
   <div id="stateMapping" class="row"></div><div id="preview"></div>`;
    const loadMap = () => {
      const conf = configOrDefault(context);
      const mapKey = JSON.stringify([service(), mode, header]);
      mapping = { ...guess(header), ...conf.mappings[mapKey] };
      if (mode === "api")
        for (const [k, v] of Object.entries(fields)) {
          const i = header.findIndex(
            (h) => h.startsWith("属性 ") && v.split("|").includes(h.slice(3)),
          );
          if (i >= 0 && conf.mappings[mapKey]?.[k] == null) mapping[k] = i;
        }
      const mapOpts = Object.fromEntries(
        header.map((h, i) => [i, i + 1 + " " + h]),
      );
      const opt = '<option value="-1">未取得</option>' + options(mapOpts);
      $("#cols").innerHTML = Object.entries(fields)
        .map(
          ([k, v]) =>
            `<label>${v.split("|")[0]}<select data-col="${k}">${opt}</select></label>`,
        )
        .join("");
      $$("[data-col]").forEach((s) => {
        s.value = mapping[s.dataset.col];
        s.onchange = () => {
          mapping[s.dataset.col] = +s.value;
          choices = {};
          refresh(true);
        };
      });
      states = { ...conf.statusMap };
      choices = {};
      refresh(true);
    };
    if ($("#link"))
      $("#link").onchange = () => {
        info.link = yes("link");
        context = info.link ? p : null;
        $("#separate").hidden = info.link;
        loadMap();
      };
    loadMap();
    if (!context) suggest(source);
  }
  /** 開いていない案件に同じ取得元があれば、履歴を引き継げるよう先に開く操作を出す。 */
  async function suggest(source) {
    const root = $("#sameSource"),
      list = await app.projects.list().catch(() => []),
      found = list.find((x) => sameSource(x.source, source));
    if (!found || !root.isConnected) return;
    root.innerHTML = `<div class="info row"><span>同じ取得元の案件「${esc(found.name)}」（観測日 ${esc(found.dataDate)}）が過去にあります。先に開くと、履歴・計画・補正を引き継いで取り込めます。</span><button id="openSame">案件を開いて取り込む</button></div>`;
    $("#openSame").onclick = async () => {
      const f = mode === "csv" ? csvFile : null,
        entered = ["dataDate", "encoding", "scope"].map((id) => [id, val(id)]);
      if (!(await openCopy(found.id))) return;
      acquire(app, mode, f);
      // CSV は少し待ってから読むため、ここで戻した入力が使われる。
      for (const [id, v] of entered) if (f) $("#" + id).value = v;
    };
  }
  function refresh(updateStates = false) {
    try {
      apply.disabled = true;
      message("");
      const conf = configOrDefault(context),
        raw = readRows(data, mapping);
      raw.forEach((r, i) => {
        if (data.rows[i].length !== data.header.length) r.badWidth = true;
        if (data.raw)
          for (const k of [
            "events",
            "history",
            "relations",
            "comments",
            "attachments",
          ])
            r[k] = data.raw[i][k];
      });
      if (updateStates) {
        const names = [
          ...new Set(raw.map((r) => String(r.rawStatus ?? "").trim())),
        ];
        $("#stateMapping").innerHTML = names
          .map((name, i) =>
            select(
              "state" + i,
              name || "状態なし",
              statusChoices(name),
              statusOf(name, states),
            ),
          )
          .join("");
        names.forEach((name, i) => {
          const update = () => {
            states = { ...states, [name]: val("state" + i) };
          };
          update();
          $("#state" + i).onchange = () => {
            update();
            refresh();
          };
        });
      }
      info.settings = {
        ...conf,
        statusMap: states,
        mappings: {
          ...conf.mappings,
          [JSON.stringify([service(), mode, data.header])]: mapping,
        },
      };
      const batch = normalize(
          raw,
          { zone: conf.timeZone, statusMap: states },
          choices,
        ),
        v = previewImport(context, batch);
      const prior = context?.snapshots.at(-1);
      const diff =
        prior && JSON.stringify(prior.scope) !== JSON.stringify(info.scope);
      const warnings = v.items.filter((t) => t.issues.length);
      const showIssues = (page = 0) => {
        const records = [
          ...batch.errors
            .filter((e) => e.text.includes("除外"))
            .map((e) => [e.row, e.key, e.text]),
          ...warnings.map((t) => ["", t.key, t.issues.join("、")]),
        ];
        $("#warnings").innerHTML =
          table(
            ["行", "番号", "内容"],
            records.slice(page * 100, page * 100 + 100),
          ) +
          `<button id="warnPrev" ${!page ? "disabled" : ""}>前へ</button> ${page + 1} <button id="warnNext" ${records.length <= (page + 1) * 100 ? "disabled" : ""}>次へ</button>`;
        $("#warnPrev").onclick = () => showIssues(page - 1);
        $("#warnNext").onclick = () => showIssues(page + 1);
      };
      $("#preview").innerHTML =
        `<div class="info">読込 ${v.count}　採用 ${v.items.length}　除外 ${v.excluded}　重複 ${v.duplicate}　｜　追加 ${v.added}　変更 ${v.changed}　今回未観測 ${v.missing.length}</div>
   ${diff ? `<p class="warning">前回と範囲が異なります（前回　${esc(prior.scope.label)}）。未観測は削減に含めません。</p>` : ""}
   ${v.missing.length ? `<details><summary>今回未観測の課題</summary><p>削減が確認できた課題のみ、番号と根拠を入力してください。空欄なら未観測として保持します。</p>${input("removedKeys", "削減する番号（カンマ区切り）")}${input("removedReason", "削減の根拠")}${esc(v.missing.map((t) => t.key).join("、"))}</details>` : ""}
   ${info.warning ? `<p class="warning">${esc(info.warning)}</p>` : ""}
   ${v.match ? check("confirmMatch", "同じキーの " + v.match + " 件を元IDに対応付ける") : ""}
   ${diff && context.dailySelection[info.dataDate] ? check("rep", "この取込を同日の代表に変更する") : ""}
   ${warnings.length || v.excluded ? `<details><summary>要確認 ${warnings.length + v.excluded} 件 ・ 不足項目と除外理由</summary><div id="warnings"></div></details>` : ""}
   ${batch.conflicts.map(({ key, list, diff }, i) => select("pick" + i, "競合 " + key, { "": "採用行を選択", ...Object.fromEntries(list.map((x) => [x.row, x.row + "行目 " + diff.map((k) => k + "=" + x.r[k]).join(" / ")])) }, choices[key])).join("")}`;
      if ($("#warnings")) showIssues();
      batch.conflicts.forEach(
        ({ key }, i) =>
          ($("#pick" + i).onchange = () => {
            choices = { ...choices, [key]: +val("pick" + i) };
            refresh();
          }),
      );
      if (!v.items.length)
        message(
          "E102 採用可能な行がありません。キーと件名の列を確認してください",
        );
      apply.disabled =
        !v.items.length || batch.conflicts.some((x) => !x.resolved);
      apply.onclick = () => {
        try {
          if (v.match && !yes("confirmMatch"))
            throw Error("キーの対応を確認してください");
          if (context && app.p !== context)
            throw Error("案件が変更されました。再取得してください");
          const removed = {};
          if (v.missing.length && val("removedKeys")) {
            const byKey = new Map(v.missing.map((t) => [t.key, t.taskId]));
            for (const key of val("removedKeys")
              .split(/[,、]/)
              .map((s) => s.trim())) {
              if (!byKey.has(key) || !val("removedReason"))
                throw Error("未観測の番号と削減の根拠を確認してください");
              removed[byKey.get(key)] = val("removedReason");
            }
          }
          const next = commit(context, v, {
            ...info,
            removed,
            representative: yes("rep"),
          });
          app.replace(next, true, !!p && !context);
        } catch (e) {
          message(e.message);
        }
      };
    } catch (e) {
      message(e.message);
    }
  }
  if (mode === "csv") {
    $("#method").innerHTML =
      `<div class="row">${select("encoding", "文字コード", { auto: "自動判定", "utf-8": "UTF-8", shift_jis: "CP932" })}${input("scope", "対象範囲", "全状態")}${input("instance", "接続先（任意）", src?.instance?.startsWith("https:") ? src.instance : "", "text", 'placeholder="https://…"')}</div><label class="drop">${icon("import")}CSV ファイルを選択またはドロップ<input id="file" type="file" accept=".csv,text/csv"></label>`;
    const projectMismatch = (key) => {
      const old = p?.snapshots
        .at(-1)
        .observations[0].key.match(/^(.+)-\d+$/)?.[1];
      return (
        src?.service === "backlog" &&
        src.projectKey === val("key") &&
        old &&
        old !== key
      );
    };
    const load = (f) =>
      run("CSV を検証中", async (signal) => {
        csvFile = f;
        const parsed = await readCsv(f, val("encoding"));
        signal.throwIfAborted();
        data = parsed;
        const guessKey =
          parsed.rows[0]?.[guess(parsed.header).key]?.match(/^(.+)-\d+$/)?.[1];
        if (!val("name"))
          $("#name").value = guessKey || f.name.replace(/\.csv$/i, "");
        if (!val("key")) $("#key").value = guessKey || val("name");
        if (guessKey && service() === "backlog" && projectMismatch(guessKey))
          throw Error(
            "CSV の課題キーと異なる案件です。案件識別子・案件名を確認してください",
          );
        if (!validDate(val("dataDate")))
          throw Error("観測日を指定してください");
        const projectKey = val("key"),
          instance = val("instance")
            ? baseURL(val("instance"))
            : "local:" + projectKey;
        job.textContent = f.name + "　" + parsed.encoding;
        preview(
          { service: service(), instance, projectKey },
          {
            name: val("name"),
            date: val("dataDate"),
            scope: { label: val("scope") },
          },
        );
      });
    bindFile(load);
    $$("#source input:not(#file),#source select").forEach(
      (n) => (n.onchange = () => csvFile && load(csvFile)),
    );
    if (file) load(file);
  } else {
    $("#method").innerHTML =
      `<div class="row">${input("instance", "HTTPS 接続先", src?.instance?.startsWith("https:") ? src.instance : "", "text", 'placeholder="https://…/redmine/" autocomplete="off"')}${input("secret", "API キー", "", "password", 'autocomplete="off"')}<button id="connect">接続確認</button><button id="disconnect">切断</button></div><p>参照専用です。キーは接続中のみ保持します。通信できない場合は CSV 取込をお使いください。</p><div id="projects"></div>`;
    const reset = () => {
      api = null;
      projects = [];
      selection = null;
      $("#secret").value = "";
      $("#projects").innerHTML = "";
      clear();
    };
    $("#disconnect").onclick = reset;
    $("#instance").oninput = reset;
    $("#service").onchange = reset;
    $("#secret").oninput = () => {
      api = null;
      $("#projects").innerHTML = "";
      clear();
    };
    $("#connect").onclick = () =>
      run("接続確認中", async (signal, progress) => {
        const base = baseURL(val("instance"));
        if (!confirm(base + " に認証ヘッダーを送信します。接続しますか？")) {
          progress("取消");
          return;
        }
        api = connection(service(), base, val("secret"));
        $("#secret").value = "";
        projects = await api.session(signal, progress).projects();
        signal.throwIfAborted();
        $("#projects").innerHTML =
          `<div class="row">${select("apiProject", "案件", Object.fromEntries(projects.map((x, i) => [i, x.name + " (" + x.projectKey + ")"])))}${input("version", "マイルストーン／版 ID", "", "number", 'min="1"')}${input("type", "種別 ID", "", "number", 'min="1"')}</div>
   <div class="row">${check("apiDetails", "コメント・履歴・関連情報")}${service() === "redmine" ? check("work", "作業時間明細") + input("workFrom", "明細開始", "", "date") + input("workTo", "明細終了", "", "date") : ""}<button id="fetch" class="primary">全状態を取得</button></div>`;
        $("#projects").onchange = clear;
        $("#fetch").onclick = () =>
          run("一覧取得中", async (signal, progress) => {
            selection = projects[+val("apiProject")];
            if (
              !$("#version").checkValidity() ||
              !$("#type").checkValidity() ||
              (yes("work") && val("workTo") && val("workFrom") > val("workTo"))
            )
              throw Error("ID と取得期間を確認してください");
            const scope = {
              projectId: selection.projectId,
              version: val("version"),
              type: val("type"),
              label:
                "全状態 ・ 版 " +
                (val("version") || "全件") +
                " ・ 種別 " +
                (val("type") || "全件"),
            };
            const extras = {
              detail: yes("apiDetails"),
              work: !!yes("work"),
              workFrom: val("workFrom"),
              workTo: val("workTo"),
            };
            const zone =
              src && sameSource(src, selection)
                ? original.timeZone
                : defaults().timeZone;
            const result = await api
              .session(signal, progress)
              .fetchPages({ ...scope, ...extras }, zone);
            signal.throwIfAborted();
            const header = [
              ...new Set(result.raw.flatMap((x) => Object.keys(x))),
            ].filter(
              (k) =>
                ![
                  "events",
                  "history",
                  "attachments",
                  "relations",
                  "comments",
                ].includes(k),
            );
            data = {
              header,
              rows: result.raw.map((r) => header.map((h) => r[h])),
              raw: result.raw,
            };
            const { name, ...source } = selection;
            progress("全 " + data.rows.length + " 件を取得");
            preview(source, {
              ...result,
              name,
              scope,
              date: localDate(now(), zone),
              extras,
            });
          });
        progress("接続済み ・ " + projects.length + " 案件");
      });
  }
}
