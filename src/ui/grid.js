import {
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
  modal,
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
import { labels } from "../import/normalize.js";

const widths = {
  key: 130,
  title: 246,
  rawStatus: 96,
  status: 96,
  start: 110,
  due: 110,
  assigneeId: 110,
  level: 90,
};
export const columnDefaults = (gantt) =>
  gantt
    ? ["key", "title", "assigneeId", "r"]
    : Object.keys(orderFields).slice(0, 12).concat("level");
const H = 32;
function cell(t, k) {
  if (k === "r") return pct(t.r);
  if (["estimateSec", "actualSec", "remaining"].includes(k)) return hours(t[k]);
  if (k === "status") return labels[t.status];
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
    width = (k) => v.widths[k] || widths[k] || 90;
  const left = cols.reduce((s, k) => s + width(k), 0),
    today = localDate(Date.now(), a.c.timeZone);
  const scale = gantt ? axis(v.from, v.to, v.unit) : null;
  const w = ((v.unit === "day" ? 35 : 84) * v.zoom) / 100,
    tw = scale ? scale.cols.length * w : 0;
  const line = gantt ? buildTimeline(rows, scale, a.date) : rows;
  const selected = new Map(line.map((r, i) => [r.rowId, i]));
  const template = cols.map((k) => width(k) + "px").join(" ");
  const xref = gantt ? scale.x(day(a.date) + 1) * w : 0;
  main.innerHTML = `<div class="row tools">${select("group", "分類", groups, v.group)}${check("tree", "親子", v.tree)}<button id="columns">表示列・幅</button><button id="expand">全展開</button>
 ${gantt ? `${input("from", "開始", v.from, "date")}${input("to", "終了", v.to, "date")}${select("unit", "単位", units, v.unit)}${select("zoom", "倍率", { 60: "60%", 80: "80%", 100: "100%", 125: "125%", 150: "150%" }, v.zoom)}<button id="today">本日へ</button>` : ""}</div>
 ${gantt ? `<div class="row legend">${check("light", "イナズマ線（営業日均等）", v.light)}${check("base", "当初計画", v.base)}${check("predict", "完了予測", v.predict)}${check("dep", "依存関係", v.dep)}<span>♦ マイルストーン　<span class="blue">━ 最新・進捗</span>　<span class="red">┃ 基準日${today === a.date ? "・本日" : ""}</span>　灰色 休日　◀▶ 期間外</span></div>` : ""}
 <div class="grid" tabindex="0" aria-label="${gantt ? "ガントチャート" : "チケット一覧"}"><div style="width:${left + tw}px">
 <div class="gridHead"><div class="cells" style="grid-template-columns:${template}">${cols.map((k) => `<button data-sort="${k}">${orderFields[k]}${v.sort === k ? (v.desc ? " ↓" : " ↑") : ""}<i data-width="${k}"></i></button>`).join("")}</div>
 ${gantt ? `<div class="dates" style="width:${tw}px">${scale.cols.map((c) => `<div class="${!a.cal.work(c.a) && v.unit === "day" ? "holiday" : ""} ${c.a <= day(today) && day(today) < c.b ? "today" : ""} ${c.a <= day(a.date) && day(a.date) < c.b ? "asOf" : ""}" style="width:${w}px" title="${c.label} ～ ${iso(c.b - 1)}">${v.unit === "day" ? c.label.slice(5, 7) + "<br>" + c.label.slice(8) : v.unit === "week" ? c.label.slice(5) + " 週" : c.label.slice(0, 7)}</div>`).join("")}</div>` : ""}</div>
 <div id="body" style="height:${rows.length * H}px"></div></div>${rows.length ? "" : '<p class="empty">該当する課題はありません</p>'}</div>`;
  const el = $(".grid"),
    body = $("#body");
  const sticky = () =>
    el.classList.toggle("sticky", gantt && left < el.clientWidth - 130);
  sticky();
  let last = -1,
    request;
  function paint() {
    const first = Math.max(0, Math.floor(el.scrollTop / H) - 6),
      end = Math.min(first + Math.ceil(el.clientHeight / H) + 14, line.length);
    if (last === first) return;
    last = first;
    const visible = line.slice(first, end);
    const html = visible
      .map((r, j) => {
        const t = r.task;
        const toggle = r.branch
          ? `<button class="twist" data-toggle="${first + j}">${v.collapsed.has(r.rowId) ? "▸" : "▾"}</button>`
          : "";
        const cells = t
          ? cols
              .map(
                (k, i) =>
                  `<span title="${esc(k === "r" ? t.source + " " + t.line.reason : k === "level" ? t.risk : displayValue(t, k))}" style="${i ? "" : "padding-left:" + Math.min(70, 5 + 14 * r.depth) + "px"}">${!i ? toggle + (r.reference ? "↳ " : "") : ""}${cell(t, k)}</span>`,
              )
              .join("")
          : `<span style="grid-column:1/-1">${toggle}${esc(r.label)}</span>`;
        return `<div class="gridRow ${t ? "" : "section"}" role="button" tabindex="0" data-index="${first + j}" style="top:${(first + j) * H}px"><div class="cells" style="grid-template-columns:${template}">${cells}</div>${gantt && t ? `<div class="bars" style="width:${tw}px" title="${esc([t.key, t.start, t.due, pct(t.r), t.source, t.line.reason].join(" "))}">${bars(r)}</div>` : ""}</div>`;
      })
      .join("");
    body.innerHTML = html + (gantt ? overlay(visible, first, end) : "");
  }
  function bars(r) {
    const bar = (range, cls) =>
      range && range[1] > 0 && range[0] * w < tw
        ? `<i class="${cls}" style="left:${range[0] * w}px;width:${Math.max(1, (range[1] - range[0]) * w)}px"></i>`
        : "";
    return (
      bar(r.bar, "bar") +
      (r.bar && r.end != null ? bar([r.bar[0], r.end], "doneBar") : "") +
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
        bg += `<rect x="${c.i * w}" width="${w}" height="100%" fill="#eef2f6"/>`;
      bg += `<path d="M${c.i * w} 0v${h}" stroke="#e8edf3"/>`;
    }
    if (today !== a.date)
      lines += `<path stroke="#0f917f" stroke-dasharray="3 3" d="M${scale.x(day(today) + 1) * w} 0v${h}"/>`;
    lines += `<path stroke="#de4e4e" stroke-width="1.5" d="M${xref} 0v${h}"/>`;
    for (
      let i = Math.max(first - 1, 0);
      i < Math.min(line.length, end + 1);
      i++
    ) {
      const r = line[i],
        prev = line[i - 1];
      if (v.light && r.point != null) {
        const x = r.point * w;
        if (prev?.point != null)
          lines += `<path d="M${prev.point * w} ${y(i - 1)}L${x} ${y(i)}" stroke="#ec5d27" stroke-width="2"/>`;
        lines +=
          x < 0 || x > tw
            ? `<path fill="#ec5d27" d="M${x < 0 ? 0 : tw} ${y(i)}l${x < 0 ? 7 : -7} -5v10z"/>`
            : `<circle cx="${x}" cy="${y(i)}" r="3.5" fill="#ec5d27" stroke="white"/>`;
      }
      if (v.dep && r.bar)
        for (const id of r.task.dependsOn || []) {
          const n = selected.get(id),
            target = line[n];
          if (target?.bar && n >= first && n < end)
            lines += `<path stroke="#4c5e78" marker-end="url(#arrow)" d="M${target.bar[1] * w} ${y(n)}h7V${y(i)}H${r.bar[0] * w}"/>`;
        }
    }
    const svg = (content, z) =>
      `<svg style="position:absolute;pointer-events:none;left:${left}px;top:${first * H}px;z-index:${z}" width="${tw}" height="${h}" fill="none">${content}</svg>`;
    return (
      svg(bg, 0) +
      svg(
        '<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path fill="#4c5e78" d="M0 0L6 3L0 6Z"/></marker></defs>' +
          lines,
        2,
      )
    );
  }
  el.onscroll = () => {
    cancelAnimationFrame(request);
    request = requestAnimationFrame(paint);
  };
  const pos = v.positions[id] || {};
  el.scrollTop = pos.top || 0;
  el.scrollLeft = pos.left || 0;
  paint();
  body.onclick = (e) => {
    const el = e.target.closest("[data-index]");
    if (!el) return;
    const row = rows[el.dataset.index];
    if (!row.task || e.target.closest("[data-toggle]")) {
      if (v.collapsed.has(row.rowId)) v.collapsed.delete(row.rowId);
      else v.collapsed.add(row.rowId);
      app.render();
    } else app.detail(row.task, el);
  };
  body.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.matches(".gridRow")) e.target.click();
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
  $("#expand").onclick = () => {
    v.collapsed.clear();
    app.render();
  };
  if (gantt)
    $("#today").onclick = () => {
      if (today < v.from || today > v.to) {
        v.from = iso(day(today) - 30);
        v.to = iso(day(today) + 60);
        app.render();
        $("#today").click();
        return;
      }
      el.scrollLeft = scale.x(day(today)) * w - el.clientWidth / 3;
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
  $("#columns").onclick = () => {
    const d = modal(
      "表示列・幅",
      `<div class="form">${Object.entries(orderFields)
        .map(
          ([k, l]) =>
            `<div class="row">${check("show" + k, l, cols.includes(k))}${input("w" + k, "px", width(k), "number", 'min="65" max="700"')}</div>`,
        )
        .join("")}</div>`,
      '<button id="use" class="primary">適用</button>',
    );
    $("#use").onclick = () => {
      v.columns[id] = Object.keys(orderFields).filter(
        (k) => yes("show" + k) || k === "key",
      );
      for (const k of v.columns[id])
        v.widths[k] = Math.max(65, Math.min(700, +val("w" + k)));
      d.close();
      app.render();
    };
  };
}
