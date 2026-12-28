import {
  icon,
  esc,
  $,
  $$,
  input,
  check,
  select,
  val,
  yes,
  groups,
  units,
  hours,
  pct,
  badge,
} from "./utils.js";
import {
  axis,
  buildTimeline,
  day,
  iso,
  localDate,
} from "../domain/schedule.js";
import { orderFields, displayValue } from "../domain/rows.js";
import { zooms } from "../domain/preferences.js";
import { labels } from "../import/normalize.js";
import { columnDialog, columnWidth } from "./columns.js";

const H = 32;
let sizeObserver;
export function disposeGrid() {
  sizeObserver?.disconnect();
  sizeObserver = null;
}
function cell(t, k) {
  if (k === "r") return pct(t.r);
  if (["estimateSec", "actualSec", "remaining"].includes(k)) return hours(t[k]);
  // 状態は取得元の名称のまま、判定と同じ色で見分けられるようにする。
  if (k === "status" || (k === "rawStatus" && t.rawStatus))
    return `<span class="status ${esc(t.status)}">${esc(k === "status" ? labels[t.status] : t.rawStatus)}</span>`;
  if (k === "level") return badge(t);
  return esc(displayValue(t, k)) || (t[k] === 0 ? "0" : "—");
}
export function grid(app, gantt) {
  const v = app.v,
    a = app.a,
    rows = app.rows,
    main = $("#main");
  const id = gantt ? "gantt" : "list",
    cols = v.columns[id],
    width = (k) => columnWidth(v, k);
  const left = cols.reduce((s, k) => s + width(k), 0),
    today = localDate(Date.now(), a.c.timeZone);
  const scale = gantt ? axis(v.from, v.to, v.unit) : null;
  const w = ((v.unit === "day" ? 35 : 84) * v.zoom) / 100,
    tw = scale ? scale.cols.length * w : 0;
  const line = gantt ? buildTimeline(rows, scale, a.date) : rows;
  const selected = new Map(line.map((r, i) => [r.rowId, i]));
  const template = cols.map((k) => width(k) + "px").join(" ");
  const xref = gantt ? scale.x(day(a.date) + 1) * w : 0;
  // 件名を重ねる子のバーの、表示期間内の左右の位置。
  const named = ({ bar, parent }) =>
    bar && !parent && bar[1] > 0 && bar[0] * w < tw
      ? [Math.max(0, bar[0] * w), Math.min(tw, bar[1] * w)]
      : null;
  // 件名が表示期間の終わりを越える分だけ、右に余白を足して全文を読めるようにする。
  function nameSpace() {
    const text = document.createElement("canvas").getContext("2d");
    text.font = "12px " + getComputedStyle(main).fontFamily;
    return line.reduce((space, r) => {
      const range = named(r);
      return range
        ? Math.max(
            space,
            range[0] + text.measureText(r.task.title).width + 16 - tw,
          )
        : space;
    }, 0);
  }
  // 表示中の線だけを載せ、図の下で色と線種の意味を確認できるようにする。
  function legend() {
    const items = [
      ["latest", "最新・進捗"],
      line.some((r) => r.parent && r.bar) && ["summary", "親チケット"],
      v.light && ["light", "イナズマ線（営業日均等）"],
      v.light && ["outside", "期間外"],
      v.base && ["initialPlan", "当初計画"],
      a.plan?.kind === "revision" && ["revisedPlan", "改訂計画"],
      v.predict && ["predicted", "完了予測"],
      v.dep && ["dependency", "依存関係"],
      ["milestone", "マイルストーン"],
      ["reference", "基準日" + (today === a.date ? "・本日" : "")],
      today !== a.date && ["now", "本日"],
      v.unit === "day" && ["holiday", "休日"],
    ];
    return `<div class="row legend" role="group" aria-label="凡例"><b>凡例</b>${items
      .filter(Boolean)
      .map(([k, label]) => `<span class="key ${k}">${label}</span>`)
      .join("")}</div>`;
  }
  main.innerHTML = `<div class="row tools">${select("group", "分類", groups, v.group)}${check("tree", "親子", v.tree)}<button id="columns" aria-haspopup="dialog">${icon("columns")}表示列</button>${gantt ? `${input("from", "開始", v.from, "date")}${input("to", "終了", v.to, "date")}${select("unit", "単位", units, v.unit)}${select("zoom", "倍率", Object.fromEntries(zooms.map((z) => [z, z + "%"])), v.zoom)}<button id="today">${icon("today")}本日へ</button><div class="row layers" role="group" aria-label="重ねて表示">${check("light", "イナズマ線", v.light)}${check("base", "当初計画", v.base)}${check("predict", "完了予測", v.predict)}${check("dep", "依存関係", v.dep)}</div>` : ""}</div>
 <div class="grid ${gantt ? "pannable" : ""}" tabindex="0" aria-label="${gantt ? "ガントチャート" : "チケット一覧"}"><div style="width:${left + tw + (gantt ? nameSpace() : 0)}px;--left:${left}px">
 <div class="gridHead"><div class="cells" style="grid-template-columns:${template}">${cols.map((k) => `<button data-sort="${k}" title="${orderFields[k]}"><span>${orderFields[k]}</span>${v.sort === k ? (v.desc ? " ↓" : " ↑") : ""}<i data-width="${k}"></i></button>`).join("")}</div>
 ${gantt ? `<div class="dates" style="width:${tw}px">${scale.cols.map((c) => `<div class="${!a.cal.work(c.a) && v.unit === "day" ? "holiday" : ""} ${c.a <= day(today) && day(today) < c.b ? "today" : ""} ${c.a <= day(a.date) && day(a.date) < c.b ? "asOf" : ""}" style="width:${w}px" title="${c.label} ～ ${iso(c.b - 1)}">${v.unit === "day" ? c.label.slice(5, 7) + "<br>" + c.label.slice(8) : v.unit === "week" ? c.label.slice(5) + " 週" : c.label.slice(0, 7)}</div>`).join("")}</div>` : ""}</div>
 <div id="body" style="height:${rows.length * H}px"></div></div>${rows.length ? "" : '<p class="empty">該当する課題はありません</p>'}</div>${gantt ? legend() : ""}`;
  const el = $(".grid"),
    body = $("#body");
  const sticky = () =>
    el.classList.toggle("sticky", gantt && left < el.clientWidth - 130);
  sticky();
  let lastStart = -1,
    lastEnd = -1,
    request;
  function paint() {
    const first = Math.max(0, Math.floor(el.scrollTop / H) - 6),
      end = Math.min(first + Math.ceil(el.clientHeight / H) + 14, line.length);
    if (lastStart === first && lastEnd === end) return;
    lastStart = first;
    lastEnd = end;
    const visible = line.slice(first, end);
    const currentTask = $("#detail").dataset.task;
    const html = visible
      .map((r, j) => {
        const t = r.task;
        const toggle = r.branch
          ? `<button class="twist" aria-label="階層の切り替え" aria-expanded="${!v.collapsed.has(r.rowId)}" data-toggle="${first + j}">${icon(v.collapsed.has(r.rowId) ? "right" : "down")}</button>`
          : "";
        const cells = t
          ? cols
              .map(
                (k, i) =>
                  `<span data-field="${k}" title="${esc(k === "r" ? t.source + " " + t.line.reason : k === "level" ? t.risk : displayValue(t, k))}" style="${i ? "" : "padding-left:" + Math.min(70, 12 + 16 * r.depth) + "px"}">${!i ? toggle + (r.reference ? "↳ " : "") : ""}${cell(t, k)}</span>`,
              )
              .join("")
          : `<span style="grid-column:1/-1">${toggle}${esc(r.label)}</span>`;
        return `<div class="gridRow ${t ? "" : "section"}" role="button" tabindex="0" ${t && t.taskId === currentTask ? 'aria-current="true"' : ""} data-index="${first + j}" style="top:${(first + j) * H}px"><div class="cells" style="grid-template-columns:${template}">${cells}</div>${gantt ? `<div class="bars" style="width:${tw}px" ${t ? `title="${esc(barTitle(r))}"` : ""}>${t ? bars(r) : ""}</div>${barName(r)}` : ""}</div>`;
      })
      .join("");
    body.innerHTML = html + (gantt ? overlay(visible, first, end) : "");
  }
  function barTitle({ task: t, bar }) {
    const rate = [pct(t.r), t.source];
    return (
      t.span && bar
        ? [
            t.key,
            t.title,
            "子チケットの期間",
            t.span.start,
            "～",
            t.span.due,
            ...rate,
          ]
        : [t.key, t.title, t.start, t.due, ...rate, t.line.reason]
    ).join(" ");
  }
  function barName(r) {
    const range = named(r);
    return range
      ? `<i class="barName" style="left:${left + range[0]}px;width:${range[1] - range[0]}px"><span title="${esc(barTitle(r))}">${esc(r.task.title)}</span></i>`
      : "";
  }
  function bars(r) {
    const bar = (range, cls, style = "") =>
      range && range[1] > 0 && range[0] * w < tw
        ? `<i class="${cls}" style="left:${range[0] * w}px;width:${Math.max(1, (range[1] - range[0]) * w)}px;${style}"></i>`
        : "";
    const done = r.bar && r.end != null ? [r.bar[0], r.end] : null;
    return (
      (r.parent
        ? bar(
            r.bar,
            "bar summaryBar",
            done ? `--done:${(done[1] - done[0]) * w}px` : "",
          )
        : bar(r.bar, "bar") + bar(done, "doneBar")) +
      (v.base ? bar(r.base, "initial") : "") +
      (a.plan?.kind === "revision" ? bar(r.planBar, "revision") : "") +
      (v.predict ? bar(r.forecast, "forecast") : "") +
      (r.task.dimensions.milestone?.length && r.bar
        ? `<b style="left:${r.bar[1] * w - 5}px">♦</b>`
        : "")
    );
  }
  function overlay(visible, first, end) {
    const y = (i) => (i - first + 0.5) * H,
      h = visible.length * H;
    let bg = "",
      lines = "";
    for (const c of scale.cols) {
      if (v.unit === "day" && !a.cal.work(c.a))
        bg += `<rect x="${c.i * w}" width="${w}" height="100%" fill="var(--canvas)"/>`;
      bg += `<path d="M${c.i * w} 0v${h}" stroke="var(--subtle-line)"/>`;
    }
    if (today !== a.date)
      lines += `<path stroke="var(--colorPaletteTealBorderActive)" stroke-dasharray="3 3" d="M${scale.x(day(today) + 1) * w} 0v${h}"/>`;
    lines += `<path stroke="var(--colorStatusDangerBorderActive)" stroke-width="1.5" d="M${xref} 0v${h}"/>`;
    // 線は、描画範囲の下にある最初の子（途中の親は飛ばす）まで引く。
    let last = end;
    while (line[last]?.parent) last++;
    for (
      let i = Math.max(first - 1, 0);
      i < Math.min(line.length, last + 1);
      i++
    ) {
      const r = line[i];
      if (v.light && r.point != null) {
        const x = r.point * w;
        if (r.prev != null)
          lines += `<path d="M${line[r.prev].point * w} ${y(r.prev)}L${x} ${y(i)}" stroke="var(--colorStatusWarningBackground3)" stroke-width="2"/>`;
        lines +=
          x < 0 || x > tw
            ? `<path fill="var(--colorStatusWarningBackground3)" d="M${x < 0 ? 0 : tw} ${y(i)}l${x < 0 ? 7 : -7} -5v10z"/>`
            : `<circle cx="${x}" cy="${y(i)}" r="3.5" fill="var(--colorStatusWarningBackground3)" stroke="white"/>`;
      }
      if (v.dep && r.bar)
        for (const id of r.task.dependsOn || []) {
          const n = selected.get(id),
            target = line[n];
          if (target?.bar && n >= first && n < end)
            lines += `<path stroke="var(--secondary)" marker-end="url(#arrow)" d="M${target.bar[1] * w} ${y(n)}h7V${y(i)}H${r.bar[0] * w}"/>`;
        }
    }
    const svg = (content, z) =>
      `<svg style="position:absolute;pointer-events:none;left:${left}px;top:${first * H}px;z-index:${z}" width="${tw}" height="${h}" fill="none">${content}</svg>`;
    return (
      svg(bg, 0) +
      svg(
        '<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path fill="var(--secondary)" d="M0 0L6 3L0 6Z"/></marker></defs>' +
          lines,
        2,
      )
    );
  }
  el.onscroll = () => {
    cancelAnimationFrame(request);
    request = requestAnimationFrame(paint);
  };
  // The workspace can change width without a window resize (navigation).
  sizeObserver = new ResizeObserver(() => {
    sticky();
    paint();
  });
  sizeObserver.observe(el);
  const pos = v.positions[id] || {};
  el.scrollTop = pos.top || 0;
  el.scrollLeft = pos.left || 0;
  paint();
  // 時間軸の余白では詳細を開かず、ドラッグで左右に送る。タッチ操作は標準のスクロールに任せる。
  const blank = (e) =>
    gantt && !e.target.closest(".cells, .bars > *, .barName");
  let pressedBlank = false,
    pan = null;
  el.onpointerdown = (e) => {
    pressedBlank = blank(e);
    const box = el.getBoundingClientRect(),
      onScrollbar =
        e.clientX >= box.left + el.clientWidth ||
        e.clientY >= box.top + el.clientHeight;
    if (!pressedBlank || e.button || e.pointerType === "touch" || onScrollbar)
      return;
    pan = { x: e.clientX, left: el.scrollLeft };
    el.setPointerCapture(e.pointerId);
    el.classList.add("panning");
  };
  el.onpointermove = (e) => {
    if (pan) el.scrollLeft = pan.left + pan.x - e.clientX;
  };
  el.onlostpointercapture = () => {
    pan = null;
    el.classList.remove("panning");
  };
  // 文字の選択を防ぎ、開いている詳細のキー操作を続けられるようフォーカスも移さない。
  el.onmousedown = (e) => pan && e.preventDefault();
  body.onclick = (e) => {
    // キーボードによる選択（detail が 0）は、行のどこでも受け付ける。
    if (e.detail && (pressedBlank || blank(e))) return;
    const el = e.target.closest("[data-index]");
    if (!el) return;
    const row = rows[el.dataset.index];
    if (!row.task || e.target.closest("[data-toggle]")) {
      if (v.collapsed.has(row.rowId)) v.collapsed.delete(row.rowId);
      else v.collapsed.add(row.rowId);
      app.render();
    } else if (e.detail < 2) app.detail(row.task, el);
  };
  body.onkeydown = (e) => {
    if (["Enter", " "].includes(e.key) && e.target.matches(".gridRow")) {
      e.preventDefault();
      e.target.click();
    }
  };
  for (const k of [
    "group",
    "tree",
    ...(gantt
      ? ["unit", "zoom", "light", "base", "predict", "dep", "from", "to"]
      : []),
  ]) {
    $("#" + k).onchange = (e) => {
      const next = e.target.type === "checkbox" ? yes(k) : val(k);
      if (["from", "to", "unit"].includes(k)) {
        try {
          axis(val("from"), val("to"), val("unit"));
        } catch (err) {
          alert(err.message);
          e.target.value = v[k];
          return;
        }
      }
      v[k] = next;
      app.render();
    };
  }
  $("#columns").onclick = () => columnDialog(app, gantt);
  if (gantt)
    $("#today").onclick = () => {
      if (today < v.from || today > v.to) {
        v.from = iso(day(today) - 30);
        v.to = iso(day(today) + 60);
        app.render();
        $("#today").click();
        return;
      }
      // 固定した列に隠れない範囲の、左から3分の1に本日を置く。
      const fixed = el.classList.contains("sticky") ? left : 0;
      el.scrollLeft =
        left + scale.x(day(today)) * w - fixed - (el.clientWidth - fixed) / 3;
    };
  $$("[data-sort]").forEach(
    (b) =>
      (b.onclick = (e) => {
        if (e.target.dataset.width) return;
        const k = b.dataset.sort;
        v.desc = v.sort === k && !v.desc;
        v.sort = k;
        app.render();
      }),
  );
  $$("[data-width]").forEach(
    (i) =>
      (i.onpointerdown = (e) => {
        e.stopPropagation();
        const x = e.clientX,
          k = i.dataset.width,
          old = width(k);
        i.setPointerCapture(e.pointerId);
        i.onpointerup = (ev) => {
          v.widths[k] = Math.max(65, Math.min(700, old + ev.clientX - x));
          app.render();
        };
      }),
  );
}
