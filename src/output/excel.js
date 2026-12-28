import Workbook from "exceljs/lib/doc/workbook.js";
import { day, validDate } from "../domain/schedule.js";
export const sheets = [
  "01_進捗サマリ",
  "02_ガントチャート",
  "03_タスク一覧",
  "04_遅延一覧",
];
const color = (h) => ({ argb: "FF" + h });
const fill = (h) => ({ type: "pattern", pattern: "solid", fgColor: color(h) });
const header = {
  fill: fill("1E395D"),
  font: { bold: true, color: color("FFFFFF"), size: 10 },
  alignment: { vertical: "middle" },
};
const stripes = [{ fill: fill("F2F6FB") }, {}];
const safe = (v) =>
  typeof v === "string"
    ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").slice(0, 32767)
    : typeof v === "number" && Number.isFinite(v)
      ? v
      : null;
const renderDate = (d) => (validDate(d) ? new Date(day(d) * 86400000) : null);
const h = (s) => (s == null ? null : s / 3600);
const date = "yyyy-mm-dd",
  dec = "0.0",
  pct = "0.0%";
const ganttCols = [
  ["番号", "key", 16],
  ["件名", "title", 30],
  ["状態", "rawStatus", 12],
  ["担当", "who", 14],
  ["開始", "start", 13, date],
  ["期限", "due", 13, date],
  ["予定h", "estimate", 9, dec],
  ["実績h", "actual", 9, dec],
  ["進捗", "r", 10, pct],
  ["遅延日", "lag", 9],
];
const allCols = [
  ...ganttCols,
  ["親", "parent", 15],
  ["システム", "system", 18],
  ["工程", "phase", 16],
  ["共通状態", "status", 14],
  ["実着手", "started", 14, date],
  ["実完了", "closed", 14, date],
  ["残工数h", "remaining", 11, dec],
  ["進捗根拠", "source", 20],
  ["残工数根拠", "remainSource", 15],
  ["判定", "level", 12],
  ["リスク・不足", "risk", 45],
  ["取得元", "origin", 16],
  ["イナズマ線対象外", "lineReason", 22],
  ["補正", "adjusted", 10],
  ["予測", "finish", 14, date],
  ["比較開始", "planStart", 14, date],
  ["比較期限", "planDue", 14, date],
  ["比較予定h", "planHours", 11, dec],
];
const lateCols = [
  ...ganttCols.slice(0, 6),
  ["着手遅延", "startLate", 12],
  ["期限超過", "late", 12],
  ganttCols[9],
  ["残工数h", "remaining", 12, dec],
  ["起因", "cause", 20],
  ["報告用理由", "delayReason", 36],
];
const styles = new Map();
function style(stripe, format) {
  const key = stripe + "-" + format;
  if (!styles.has(key))
    styles.set(key, {
      ...stripes[stripe],
      ...(format ? { numFmt: format } : {}),
    });
  return styles.get(key);
}
function labelRow(ws, n, values) {
  const row = ws.getRow(n);
  row.values = values.map(safe);
  row.height = 21;
  row.eachCell((cell) => (cell.style = header));
}
function values(ws, n, columns, t, link) {
  const row = ws.getRow(n);
  row.height = 18;
  columns.forEach(([, k, , format], i) => {
    const cell = row.getCell(i + 1);
    const v = t[k];
    cell.value =
      format === date
        ? renderDate(v)
        : k === "key" && link && t.url
          ? { text: safe(v), hyperlink: t.url }
          : (safe(v) ?? null);
    cell.style = style(n % 2, format);
  });
  return row;
}
function sheet(wb, id, cols, model) {
  const { paper, metadata, conditions } = model;
  const gantt = id === 1,
    frozen = gantt ? 5 : 4;
  const ws = wb.addWorksheet(sheets[id], {
    views: [{ state: "frozen", xSplit: gantt ? 10 : 1, ySplit: frozen }],
    pageSetup: {
      paperSize: paper === "A3" ? 8 : 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:" + frozen,
      printTitlesColumn: gantt ? "A:J" : "A:A",
      margins: {
        top: 0.5,
        bottom: 0.5,
        left: 0.25,
        right: 0.25,
        header: 0.2,
        footer: 0.2,
      },
    },
    headerFooter: { oddFooter: "&LProjectScope&R&P / &N" },
  });
  cols.forEach((col, i) => (ws.getColumn(i + 1).width = col[2]));
  [
    sheets[id] +
      (gantt
        ? "　固定表示。日程・進捗を変更した場合は再出力。並べ替えは03へ"
        : ""),
    metadata,
    conditions,
  ].forEach((s, i) => {
    ws.mergeCells(i + 1, 1, i + 1, Math.min(cols.length, 12));
    const cell = ws.getCell(i + 1, 1);
    cell.value = safe(s);
    cell.style = {
      ...(i ? stripes[0] : header),
      alignment: { vertical: "middle", wrapText: true },
    };
    ws.getRow(i + 1).height = i === 2 ? 46 : i === 1 ? 30 : 23;
  });
  return ws;
}
// Exact two-cell anchors. Canvas pixels are relative to equal-width date columns.
function images(wb, ws, rows, size) {
  const W = size > 45 ? 26 : 40,
    H = 24,
    pad = size > 45 ? 1 : 1.5;
  for (let j = 0; j < size; j += 96)
    for (let start = 0; start < rows.length; start += 40) {
      const n = Math.min(40, rows.length - start),
        m = Math.min(96, size - j);
      const canvas = document.createElement("canvas");
      canvas.width = m * W * pad;
      canvas.height = n * H * pad;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw Error("線画像を作成できません");
      ctx.scale(pad, pad);
      ctx.strokeStyle = "#e95013";
      ctx.fillStyle = "#e95013";
      ctx.lineWidth = 2.5;
      // 画像の下端を越える線は、次の子（途中の親は飛ばす）まで引いて切り取る。
      let last = start + n;
      while (rows[last]?.parent) last++;
      for (let i = start; i < Math.min(rows.length, last + 1); i++) {
        const { point, prev } = rows[i];
        if (point == null) continue;
        const x = (point - j) * W,
          y = (i - start + 0.5) * H;
        if (prev != null) {
          ctx.beginPath();
          ctx.moveTo((rows[prev].point - j) * W, (prev - start + 0.5) * H);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        ctx.beginPath();
        if (point < 0 || point > size) {
          const edge = point < 0 ? -j * W : (size - j) * W;
          ctx.moveTo(edge, y);
          ctx.lineTo(edge + (point < 0 ? 8 : -8), y - 6);
          ctx.lineTo(edge + (point < 0 ? 8 : -8), y + 6);
        } else ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      const png = canvas.toDataURL("image/png");
      if (!png.startsWith("data:image/png;base64,"))
        throw Error("PNG 生成失敗");
      const img = wb.addImage({ base64: png, extension: "png" });
      ws.addImage(img, {
        tl: { col: 10 + j, row: 5 + start },
        br: { col: 10 + j + m, row: 5 + start + n },
        editAs: "twoCell",
      });
      canvas.width = canvas.height = 0;
    }
}
// 進捗済みと残りの色。親は子と見分けられるように無彩色にする。
const barColors = ["4B88DE", "BBDDF7"],
  parentColors = ["404040", "A6A6A6"];
const cellStyles = new Map();
function timeStyle(code, ref, base, forecast) {
  const key = [code, ref, base, forecast].join();
  if (!cellStyles.has(key)) {
    const border = { bottom: { style: "hair", color: color("FFFFFF") } };
    if (ref) border.right = { style: "medium", color: color("DB3857") };
    if (base) border.bottom = { style: "medium", color: color("7054BC") };
    if (forecast) border.top = { style: "dashed", color: color("137964") };
    cellStyles.set(key, {
      ...(code ? { fill: fill(code) } : {}),
      ...(code === parentColors[0] ? { font: { color: color("FFFFFF") } } : {}),
      border,
      alignment: { horizontal: "center" },
    });
  }
  return cellStyles.get(key);
}
export async function buildWorkbook(model, progress) {
  const wb = new Workbook(),
    { rows, selected, cols, asOf } = model;
  const tasks = rows.filter((r) => r.task).map((r) => r.task);
  const tick = async (s) => {
    progress(s);
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  await tick("ブック作成");
  if (selected[0]) {
    const ws = sheet(
      wb,
      0,
      [
        ["", "", 29],
        ["", "", 24],
        ["", "", 25],
        ["", "", 21],
        ["", "", 23],
        ["", "", 42],
      ],
      model,
    );
    labelRow(ws, 4, [
      "指標・区分",
      "値 / 対象",
      "単位 / 予定",
      "実績",
      "超過",
      "根拠",
    ]);
    model.summary.forEach(([name, value, unit, format, note], i) => {
      const r = ws.getRow(i + 5);
      r.values = [
        safe(name),
        format === date ? renderDate(value) : safe(value),
        unit,
        null,
        null,
        safe(note),
      ];
      r.height = 19;
      r.getCell(2).style = style(i % 2, format);
    });
    let n = ws.rowCount + 1;
    labelRow(ws, n++, ["システム", "対象", "予定", "実績", "超過", "採用件数"]);
    for (const arr of model.systems) {
      const r = ws.getRow(n++);
      r.values = arr.map(safe);
      r.getCell(3).numFmt = pct;
      r.getCell(4).numFmt = pct;
    }
    labelRow(ws, n++, ["主要リスク", "番号", "判定", "根拠"]);
    for (const t of model.risks) {
      ws.getRow(n++).values = [t.title, t.key, t.level, t.risk].map(safe);
    }
  }
  if (selected[1]) {
    await tick("ガントのセルを配置中");
    const ws = sheet(wb, 1, ganttCols, model),
      unit = model.unit;
    ws.mergeCells("A4:J4");
    ws.getCell("A4").value =
      "青＝進捗　水色＝最新　黒・灰＝親の進捗・最新　紫下線＝当初　緑破線＝予測　♦ マイルストーン　薄灰＝休日　赤＝基準日　橙＝イナズマ線（営業日均等）";
    ws.getCell("A4").alignment = { shrinkToFit: true };
    labelRow(
      ws,
      5,
      ganttCols.map((c) => c[0]),
    );
    for (const c of cols) {
      const n = 11 + c.i;
      ws.getColumn(n).width = unit === "day" ? 5 : 11;
      ws.getCell(4, n).value =
        unit === "day"
          ? Number(c.label.slice(5, 7)) + "月"
          : c.label.slice(0, 4);
      const head = ws.getCell(5, n);
      head.value = renderDate(c.label);
      head.style = {
        ...header,
        numFmt: unit === "day" ? "d" : unit === "week" ? "m/d" : "yyyy/mm",
      };
    }
    if (cols.length <= 45) {
      const width = cols.length * (unit === "day" ? 5 : 11) + 136;
      ws.pageSetup.fitToPage = false;
      ws.pageSetup.scale = Math.min(
        model.paper === "A3" ? 85 : 58,
        Math.floor((model.paper === "A3" ? 18200 : 12800) / width),
      );
    }
    const ref = Math.ceil(asOf) - 1;
    for (let i = 0; i < rows.length; i++) {
      if (i && i % 500 === 0) await tick("ガント " + i + " / " + rows.length);
      const r = rows[i],
        n = 6 + i;
      const row = r.task
        ? values(ws, n, ganttCols, r.task, model.links)
        : ws.getRow(n);
      if (!r.task) labelRow(ws, n, [r.label]);
      row.height = 18;
      if ((i + 1) % 40 === 0 && i + 1 < rows.length) row.addPageBreak();
      const overlap = (range, k) => range && range[0] < k + 1 && range[1] > k;
      for (const c of cols) {
        const k = c.i,
          bar = overlap(r.bar, k),
          base = model.base && !!overlap(r.base, k),
          predict = model.predict && !!overlap(r.forecast, k);
        const code = bar
          ? (r.parent ? parentColors : barColors)[
              r.end != null && r.end > k ? 0 : 1
            ]
          : c.off
            ? "E3E8EF"
            : "";
        if (!code && !base && !predict && k !== ref) continue;
        const cell = row.getCell(11 + k);
        cell.style = timeStyle(code, k === ref, base, predict);
        if (bar && r.task.milestone && Math.ceil(r.bar[1]) - 1 === k)
          cell.value = "♦";
      }
    }
    if (model.light) {
      await tick("イナズマ線の画像を作成中");
      images(wb, ws, rows, cols.length);
    }
  }
  for (const id of [2, 3])
    if (selected[id]) {
      await tick(sheets[id] + " を作成中");
      const list =
        id === 2 ? tasks : tasks.filter((t) => t.late || t.startLate);
      const columns =
        id === 2
          ? allCols.filter(([, k]) => !model.hide.includes(k))
          : lateCols;
      const ws = sheet(wb, id, columns, model);
      labelRow(
        ws,
        4,
        columns.map((x) => x[0]),
      );
      list.forEach((t, i) => {
        const r = values(ws, i + 5, columns, t, model.links);
        if ((i + 1) % 40 === 0 && i + 1 < list.length) r.addPageBreak();
      });
      if (!list.length) ws.getCell(5, 1).value = "該当なし";
      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: Math.max(5, list.length + 4), column: columns.length },
      };
    }
  for (const ws of wb.worksheets)
    ws.pageSetup.printArea =
      "A1:" +
      ws.getColumn(ws.columnCount).letter +
      (ws.name === sheets[1] ? 5 + rows.length : ws.rowCount);
  await tick("Excel ファイルに変換中");
  return wb.xlsx.writeBuffer();
}
