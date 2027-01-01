import { jsPDF } from "jspdf";
import {
  getOwner,
  isDoubleShedEdge,
  LOWERED,
  ROW_LABELS,
} from "@/lib/defaults";
import { buildSurface } from "@/lib/geometry";
import {
  activeGroups,
  buildWeave,
  draftWidth,
  isUp,
  sectionPicks,
  summarize,
  type ThreadSummary,
  type Weave,
} from "@/lib/weave";
import type { BandDoc, Color, Section } from "@/types/inkle";

// US Letter in inches. The draft is landscape and pick-up charts are portrait.
const MARGIN = 0.5;
const FOOT = 0.55;
const FONT = "SofiaSans";
const CELL = 0.185;
const INK = 30;
const SOFT = 95;

const colorKey = (c: Color) => `${c.name}|${c.hex.toLowerCase()}`;

/** H and U are left out, because they name the rows of the draft. */
const LETTERS = "ABCDEFGIJKLMNOPQRSTVWXYZ";
/** The mark for a color: A, B, ... Z, AA, AB, ... */
export const code = (i: number): string =>
  (i >= LETTERS.length ? code(Math.floor(i / LETTERS.length) - 1) : "") +
  LETTERS[i % LETTERS.length];

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const isDark = (hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};

let fontData: string | null = null;

async function loadFont(pdf: jsPDF) {
  if (!fontData) {
    const response = await fetch("/fonts/SofiaSans.ttf");
    if (!response.ok) throw new Error("the font did not load");
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    fontData = btoa(binary);
  }
  pdf.addFileToVFS("SofiaSans.ttf", fontData);
  pdf.addFont("SofiaSans.ttf", FONT, "normal");
  pdf.setFont(FONT, "normal");
}

/** Everything the page-drawing helpers share. */
class Sheet {
  readonly pdf: jsPDF;
  readonly missing = new Set<string>();
  y = 0;

  constructor(pdf: jsPDF) {
    this.pdf = pdf;
  }
  get width() {
    return this.pdf.internal.pageSize.getWidth();
  }
  get bottom() {
    return this.pdf.internal.pageSize.getHeight() - FOOT;
  }
  /** Drop characters the font cannot draw, and remember them. */
  clean(text: string): string {
    const { metadata } = this.pdf.getFont() as unknown as {
      metadata: { characterToGlyph: (code: number) => number };
    };
    return [...text]
      .filter((ch) => {
        const known = metadata.characterToGlyph(ch.codePointAt(0) ?? 0) > 0;
        if (!known) this.missing.add(ch);
        return known;
      })
      .join("");
  }
  text(
    text: string,
    x: number,
    y: number,
    size: number,
    gray = INK,
    align: "left" | "center" | "right" = "left",
  ) {
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(gray);
    this.pdf.text(text, x, y, { align });
  }
  /** Shrink text to a width, then cut it short if it is still too long. */
  fitted(raw: string, x: number, y: number, width: number, size: number) {
    let text = this.clean(raw);
    const widthAt = (s: number) => {
      this.pdf.setFontSize(s);
      return this.pdf.getTextWidth(text);
    };
    let fit = size;
    while (fit > size * 0.65 && widthAt(fit) > width) fit -= 0.5;
    if (widthAt(fit) > width) {
      const full = text;
      let keep = full.length;
      do text = `${full.slice(0, --keep).trimEnd()}...`;
      while (keep > 0 && widthAt(fit) > width);
    }
    this.text(text, x, y, fit);
  }
  newPage(orientation: "landscape" | "portrait") {
    this.pdf.addPage("letter", orientation);
    this.y = MARGIN;
  }
}

function drawHeader(sheet: Sheet, doc: BandDoc) {
  const { pdf } = sheet;
  const y = 0.7;
  const fields = [
    { label: "TITLE", value: doc.title, x: MARGIN, width: 5.05 },
    { label: "CREATOR", value: doc.creator, x: 5.75, width: 2.95 },
    { label: "DATE", value: "", x: 8.9, width: 1.6 },
  ];
  pdf.setDrawColor(0);
  pdf.setLineWidth(0.008);
  for (const { label, value, x, width } of fields) {
    if (value) sheet.fitted(value, x, y - 0.08, width, 14);
    pdf.line(x, y, x + width, y);
    sheet.text(label, x, y + 0.14, 8, 70);
  }
  sheet.y = y + 0.42;
}

function drawDraft(sheet: Sheet, doc: BandDoc, codes: Map<string, string>) {
  const { pdf } = sheet;
  const n = draftWidth(doc);
  const labels = ROW_LABELS[doc.mode];
  const left = MARGIN + 0.18;
  const most = Math.floor((sheet.width - MARGIN - left) / CELL);
  // Even lines, so no last thread or two sits alone where it is easy to miss
  const perLine = n > most ? Math.ceil(n / Math.ceil(n / most)) : most;
  const groups = activeGroups(doc);
  for (let from = 0; from < n; from += perLine) {
    const to = Math.min(n, from + perLine);
    const onLine = groups
      .map((g) => g.filter((r) => r.start < to && r.start + r.length > from))
      .filter((g) => g.length);
    const height = 0.14 + labels.length * CELL + onLine.length * 0.21 + 0.14;
    if (sheet.y + height > sheet.bottom) sheet.newPage("landscape");
    const top = sheet.y + 0.14;
    const xOf = (col: number) => left + (col - from) * CELL;

    for (let c = from; c < to; c++)
      // The last number always shows, so its neighbour gives way
      if (c === n - 1 || (c !== n - 2 && (c === from || (c + 1) % 5 === 0)))
        sheet.text(
          String(c + 1),
          xOf(c) + CELL / 2,
          top - 0.05,
          6.5,
          SOFT,
          "center",
        );

    labels.forEach((label, r) => {
      const y = top + r * CELL;
      sheet.text(label, MARGIN, y + CELL * 0.7, 8);
      for (let c = from; c < to; c++) {
        const color = doc.rows[r].colors[c];
        const owned = getOwner(doc.mode, c, n, doc.edge) === r;
        if (!owned && !color) {
          pdf.setFillColor(228, 231, 232);
          pdf.rect(xOf(c), y, CELL, CELL, "F");
        }
      }
    });
    pdf.setDrawColor(40, 37, 39);
    pdf.setLineWidth(0.009);
    labels.forEach((_, r) => {
      const y = top + r * CELL;
      for (let c = from; c < to; c++) {
        const color = doc.rows[r].colors[c];
        const x = xOf(c);
        if (getOwner(doc.mode, c, n, doc.edge) === r || color) {
          pdf.setFillColor(...hexToRgb(color?.hex ?? "#ffffff"));
          pdf.rect(x, y, CELL, CELL, "FD");
          const mark = color && codes.get(colorKey(color));
          if (mark)
            sheet.text(
              mark,
              x + CELL / 2,
              y + CELL * 0.68,
              mark.length > 1 ? 5.5 : 7.5,
              isDark(color.hex) ? 255 : 0,
              "center",
            );
        } else if (r === 2 && isDoubleShedEdge(doc.mode, c, n, doc.edge)) {
          pdf.setFillColor(INK, INK, INK);
          pdf.circle(x + CELL / 2, y + CELL / 2, 0.026, "F");
        }
      }
    });
    const base = top + labels.length * CELL;
    if (doc.useMirror && doc.mode === "basic" && to === n) {
      // Mark the thread the band turns on
      pdf.setLineWidth(0.03);
      pdf.line(xOf(n), top - 0.06, xOf(n), base + 0.04);
      if (xOf(n) < sheet.width - MARGIN - 0.6)
        sheet.text("center", xOf(n) + 0.06, top + 0.12, 8);
    }
    onLine.forEach((group, g) => {
      const y0 = base + 0.06 + g * 0.21;
      const y1 = y0 + 0.1;
      pdf.setDrawColor(60);
      pdf.setLineWidth(0.008);
      for (const r of group) {
        const end = r.start + r.length;
        const x0 = xOf(Math.max(from, r.start));
        const x1 = xOf(Math.min(to, end));
        if (r.start >= from) pdf.line(x0, y0, x0, y1);
        pdf.line(x0, y1, x1, y1);
        if (end <= to) {
          pdf.line(x1, y0, x1, y1);
          sheet.text(
            `\u00d7${r.count}`,
            (x0 + x1) / 2,
            y0 + 0.075,
            7.5,
            INK,
            "center",
          );
        }
      }
    });
    sheet.y = top + height - 0.14;
  }

  const notes = [
    doc.mode === "krokbragd"
      ? "Warp from left to right. H1 is heddled on the peg. U2 and U3 are not, and each is raised with its own set of loose heddles."
      : "Warp from left to right. H is a heddled thread and U is an unheddled one.",
  ];
  if (doc.mode === "krokbragd" && doc.edge > 1)
    notes.push(
      "Dots: these U2 edge threads also go through the U3 heddles, so they rise in both sheds.",
    );
  if (groups.length)
    notes.push(
      groups.length > 1
        ? "Brackets: warp the threads above them that many times. Work the upper bracket first, then repeat the whole of the lower one."
        : "Brackets: warp the threads above them that many times.",
    );
  if (doc.useMirror && doc.mode === "basic")
    notes.push(
      "This draft is half the band. Warp all of it, repeats included, then warp it again in reverse, leaving out the thread you just finished on.",
    );
  for (const note of notes) {
    sheet.text(note, MARGIN, sheet.y + 0.1, 8.5);
    sheet.y += 0.17;
  }
  sheet.y += 0.12;
}

function drawBand(
  sheet: Sheet,
  weave: Weave,
  box: { x: number; y: number; width: number; height: number },
) {
  const { pdf } = sheet;
  const surface = buildSurface(weave);
  const gap = 0.3;
  let unit = Math.min(0.15, box.width / surface.width);
  let columns = 1;
  if (!weave.endless) {
    // Fold a finite band into columns, as large as shows all of it
    const fits = () => {
      columns = Math.max(
        1,
        Math.floor((box.width + gap) / (surface.width * unit + gap)),
      );
      return columns * box.height >= surface.length * unit;
    };
    while (!fits() && unit > 0.045) unit *= 0.95;
  }
  const perColumn = box.height / unit;
  const shown = weave.endless
    ? perColumn
    : Math.min(surface.length, columns * perColumn);
  let base = box.y;
  for (let c = 0; c * perColumn < shown - 1e-6; c++) {
    const from = c * perColumn;
    const length = Math.min(perColumn, shown - from);
    const left = box.x + c * (surface.width * unit + gap);
    base = box.y + Math.min(perColumn, shown) * unit;
    pdf.saveGraphicsState();
    pdf.rect(
      left,
      base - length * unit,
      surface.width * unit,
      length * unit,
      null,
    );
    pdf.clip();
    pdf.discardPath();
    pdf.setLineWidth(0.004);
    pdf.setLineJoin("round");
    for (const f of surface.floats(from, from + length)) {
      const rgb = hexToRgb(f.hex ?? "#ffffff");
      pdf.setFillColor(...rgb);
      // Dark yarn needs a lighter outline or the threads run together
      const [r, g, b] = isDark(f.hex ?? "#ffffff")
        ? rgb.map((v) => Math.min(150, v + 65))
        : rgb.map((v) => Math.min(102, Math.max(0, v - 60)));
      pdf.setDrawColor(r, g, b);
      f.points.forEach(([x, y], i) => {
        const at = [left + x * unit, base - (y - from) * unit] as const;
        if (i) pdf.lineTo(...at);
        else pdf.moveTo(...at);
      });
      pdf.close();
      pdf.fillStroke();
    }
    pdf.restoreGraphicsState();
  }
  if (!weave.endless) {
    const last = surface.pickAt(Math.max(0, shown - 1e-6)) + 1;
    sheet.text(
      `${
        last < weave.picks.length
          ? `The first ${last} of ${weave.picks.length} picks`
          : `All ${weave.picks.length} picks`
      }, from the bottom up${columns > 1 && shown > perColumn ? ", then on to the next column" : ""}. To read letters, turn the page a quarter turn clockwise.`,
      box.x,
      base + 0.16,
      8.5,
    );
    return;
  }
  const length = shown;
  if (weave.mode === "krokbragd") {
    // Shed for each pick, read from the bottom up
    for (let p = 0; surface.pickStart(p + 1) <= length; p++) {
      const middle = (surface.pickStart(p) + surface.pickStart(p + 1)) / 2;
      const shed = weave.picks[p % weave.picks.length].shed;
      sheet.text(
        String(shed + 1),
        box.x - 0.09,
        base - middle * unit + 0.035,
        7,
        SOFT,
        "center",
      );
    }
  }
}

const TABLE = 3.5;

/** Thread counts per color. Continues on a new page when it has to. */
function drawThreads(
  sheet: Sheet,
  doc: BandDoc,
  summary: ThreadSummary,
  codes: Map<string, string>,
) {
  const { pdf } = sheet;
  const labels = ROW_LABELS[doc.mode];
  const x = sheet.width - MARGIN - TABLE;
  const right = x + TABLE;
  const colX = (i: number) => right - 0.55 - (labels.length - 1 - i) * 0.36;
  const blank = summary.colors.length === 0;
  const count = blank ? 6 : summary.colors.length;
  const room = sheet.bottom - sheet.y - 0.75;
  const row = Math.min(0.215, Math.max(0.155, room / count));
  const size = row < 0.19 ? 8 : 9;
  let y = sheet.y + 0.12;
  const rule = (at: number, gray: number) => {
    pdf.setDrawColor(gray);
    pdf.setLineWidth(0.007);
    pdf.line(x, at, right, at);
  };
  const numbers = (perRow: number[], total: number, at: number) => {
    perRow.forEach((v, i) => {
      if (v) sheet.text(String(v), colX(i), at, size, INK, "right");
    });
    sheet.text(String(total), right, at, size, INK, "right");
  };
  const heading = () => {
    sheet.text("Thread count", x, y, 8.5, SOFT);
    labels.forEach((l, i) => {
      sheet.text(l, colX(i), y, 8.5, SOFT, "right");
    });
    sheet.text("Total", right, y, 8.5, SOFT, "right");
    y += 0.07;
    rule(y, 40);
  };
  const next = () => {
    if (y + row > sheet.bottom) {
      sheet.newPage("landscape");
      y = sheet.y + 0.12;
      heading();
    }
    y += row;
  };
  heading();
  for (let i = 0; i < count; i++) {
    next();
    const entry = summary.colors[i];
    pdf.setFillColor(...hexToRgb(entry?.color.hex ?? "#ffffff"));
    pdf.setDrawColor(40);
    pdf.setLineWidth(0.007);
    pdf.rect(x, y - row * 0.8, row * 0.75, row * 0.7, "FD");
    if (entry) {
      sheet.text(
        codes.get(colorKey(entry.color)) ?? "",
        x + 0.24,
        y - row * 0.25,
        size,
      );
      sheet.fitted(
        entry.color.name,
        x + 0.46,
        y - row * 0.25,
        colX(0) - x - 0.8,
        size,
      );
      numbers(entry.perRow, entry.total, y - row * 0.25);
    }
    rule(y, 205);
  }
  if (!blank && summary.unset) {
    next();
    sheet.text("No color yet", x, y - row * 0.25, size, SOFT);
    sheet.text(
      String(summary.unset),
      right,
      y - row * 0.25,
      size,
      SOFT,
      "right",
    );
  }
  next();
  rule(y - row, 40);
  sheet.text("All threads", x, y - row * 0.25, size);
  numbers(summary.perRow, summary.total, y - row * 0.25);
  const krok = doc.mode === "krokbragd";
  const weaving = doc.lengthwise
    ? "Weave the parts in the order on the next page."
    : krok
      ? "Weave H1, U2, H1, U3 and repeat. The picture reads upward."
      : "Weave with H up, then U up, and repeat. The picture reads upward.";
  const weft = `Weft: ${doc.weft?.name ?? "same as the edge threads"}`;
  const source = doc.source ? [doc.source] : [];
  // Heddles come first: they are threaded while winding, not afterwards
  const steps = [
    `Wind the warp one thread at a time, starting from thread 1. ${
      krok
        ? "Put each H1 thread through a heddle as you go, but not U2 or U3."
        : "Put each H thread through a heddle as you go, and leave each U thread unheddled."
    } Tie on the next color where it changes.`,
    ...(krok
      ? [
          "Give the U2 threads a set of loose heddles, and the U3 threads another.",
        ]
      : []),
    `${
      krok
        ? weaving
        : doc.lengthwise
          ? `For an H row push the U threads down, and for a U row lift them up. ${weaving}`
          : "Push the U threads down and pass the weft: H is up. Lift the U threads up and pass it again. Repeat. The picture reads upward."
    } Pull the weft snug, so that only the edges show it.`,
  ];
  pdf.setFontSize(8.5);
  const wrap = (list: string[]) =>
    list.flatMap(
      (l) => pdf.splitTextToSize(sheet.clean(l), TABLE - 0.15) as string[],
    );
  const full = [weft, ...steps.map((s, i) => `${i + 1}. ${s}`), ...source];
  const fits = y + 0.03 + wrap(full).length * 0.16 < sheet.bottom + 0.05;
  y += 0.03;
  // A long color list leaves room only for what you cannot do without
  for (const line of wrap(fits ? full : [weft, weaving, ...source])) {
    y += 0.16;
    if (y < sheet.bottom + 0.05) sheet.text(line, x, y, 8.5);
  }
}

function drawSections(sheet: Sheet, doc: BandDoc, weave: Weave) {
  const sections = doc.lengthwise?.sections;
  if (!sections) return;
  const { pdf } = sheet;
  // Each distinct chart is printed once, however often it is woven
  const charts: Section[] = [];
  const chartOf = sections.map((s) => {
    if (!s.flips.some((f) => f.length)) return -1;
    const key = JSON.stringify(s.flips);
    const known = charts.findIndex((c) => JSON.stringify(c.flips) === key);
    return known >= 0 ? known : charts.push(s) - 1;
  });

  sheet.newPage("portrait");
  sheet.y += 0.1;
  sheet.text("Weaving order", MARGIN, sheet.y, 14);
  sheet.y += 0.25;
  let done = 0;
  sections.forEach((s, i) => {
    if (sheet.y > sheet.bottom - 0.1) sheet.newPage("portrait");
    const total = s.picks * s.times;
    sheet.text(`${i + 1}`, MARGIN + 0.15, sheet.y, 10, SOFT, "right");
    sheet.fitted(s.name, MARGIN + 0.28, sheet.y, 2.1, 10);
    sheet.text(
      `${s.picks} picks${s.times > 1 ? `, ${s.times} times` : ""}`,
      MARGIN + 2.5,
      sheet.y,
      10,
    );
    sheet.text(
      chartOf[i] < 0 ? "plain weave, no hand picks" : `chart ${chartOf[i] + 1}`,
      MARGIN + 4.1,
      sheet.y,
      10,
    );
    sheet.text(
      `picks ${done + 1} to ${done + total}`,
      sheet.width - MARGIN,
      sheet.y,
      10,
      SOFT,
      "right",
    );
    done += total;
    sheet.y += 0.21;
  });
  sheet.y += 0.1;
  for (const line of [
    "Every part starts with the H threads up and ends with the U threads up.",
    "Read charts from the bottom up. Gray squares are threads below; the rest are on top. A dot marks a thread you move by hand.",
    "Thread numbers count the whole warp from the left, after repeats and mirroring.",
  ]) {
    if (sheet.y > sheet.bottom) sheet.newPage("portrait");
    sheet.text(line, MARGIN, sheet.y, 9, INK);
    sheet.y += 0.17;
  }

  const n = weave.warps.length;
  charts.forEach((section, c) => {
    const gutter = 0.38;
    const cell = Math.min(0.17, (sheet.width - 2 * MARGIN - 2 * gutter) / n);
    const rowH = 0.14;
    const picks = sectionPicks(section, 0);
    const headH = 0.62;
    for (let from = 0; from < picks.length; ) {
      const wanted = (picks.length - from) * rowH + headH;
      // Keep a chart whole if a fresh page can hold it
      const pageRoom = 11 - FOOT - MARGIN;
      if (sheet.y + 0.3 + Math.min(wanted, pageRoom - 0.3) > sheet.bottom)
        sheet.newPage("portrait");
      else sheet.y += 0.3;
      const rows = Math.min(
        picks.length - from,
        Math.floor((sheet.bottom - sheet.y - headH) / rowH),
      );
      sheet.text(
        sheet.clean(
          `Chart ${c + 1}: ${section.name}${from ? ", continued" : ""}`,
        ),
        MARGIN,
        sheet.y + 0.14,
        12,
      );
      const top = sheet.y + 0.45;
      const xOf = (i: number) => MARGIN + gutter + i * cell;
      for (let i = 0; i < n; i++)
        if (i === 0 || (i + 1) % 5 === 0)
          sheet.text(
            String(i + 1),
            xOf(i) + cell / 2,
            top - 0.05,
            6.5,
            SOFT,
            "center",
          );
      for (let r = 0; r < rows; r++) {
        const p = from + r;
        const y = top + (rows - 1 - r) * rowH;
        sheet.text(
          String(p + 1),
          xOf(0) - 0.07,
          y + rowH * 0.72,
          7.5,
          INK,
          "right",
        );
        sheet.text(
          ROW_LABELS.basic[p % 2],
          xOf(n) + 0.07,
          y + rowH * 0.72,
          7.5,
          INK,
        );
        pdf.setLineWidth(0.004);
        weave.warps.forEach((w, i) => {
          const up = isUp(w, i, picks[p]);
          pdf.setDrawColor(150);
          pdf.setFillColor(
            ...hexToRgb(up ? (w.color?.hex ?? "#ffffff") : LOWERED),
          );
          pdf.rect(xOf(i), y, cell, rowH, "FD");
          if (picks[p].flips.includes(i)) {
            pdf.setFillColor(...hexToRgb(up ? "#ffffff" : "#3c3c3c"));
            pdf.setDrawColor(20);
            pdf.circle(xOf(i) + cell / 2, y + rowH / 2, 0.024, "FD");
          }
        });
      }
      sheet.y = top + rows * rowH + 0.12;
      from += rows;
    }
    // The same moves in words, with no pick left out
    sheet.y += 0.08;
    const line = (words: number) => {
      if (sheet.y + words * 0.14 <= sheet.bottom) return;
      sheet.newPage("portrait");
      sheet.y += 0.1;
    };
    // Not just a line or two at the foot of a page
    line(Math.min(10, picks.length + 3));
    sheet.text("In weaving order, starting with pick 1:", MARGIN, sheet.y, 9);
    sheet.y += 0.2;
    picks.forEach((pick, p) => {
      const plain = (q: number) => picks[q] && !picks[q].flips.length;
      if (plain(p)) {
        if (plain(p - 1)) return;
        let end = p;
        while (plain(end + 1)) end++;
        line(1);
        sheet.text(
          end > p
            ? `Picks ${p + 1} to ${end + 1}`
            : `Pick ${p + 1}, ${ROW_LABELS.basic[p % 2]}`,
          MARGIN,
          sheet.y,
          8.5,
          SOFT,
        );
        sheet.text("plain weave", MARGIN + 0.85, sheet.y, 8.5, SOFT);
        sheet.y += 0.17;
        return;
      }
      const sorted = [...pick.flips].sort((a, b) => a - b);
      const list = (up: boolean) =>
        sorted
          .filter((t) => isUp(weave.warps[t], t, pick) === up)
          .map((t) => t + 1)
          .join(", ");
      const parts = [
        list(true) && `lift ${list(true)}`,
        list(false) && `push down ${list(false)}`,
      ].filter(Boolean);
      pdf.setFontSize(8.5);
      const lines: string[] = pdf.splitTextToSize(
        parts.join("; "),
        sheet.width - 2 * MARGIN - 0.85,
      );
      line(lines.length);
      sheet.text(
        `Pick ${p + 1}, ${ROW_LABELS.basic[p % 2]}`,
        MARGIN,
        sheet.y,
        8.5,
        SOFT,
      );
      for (const words of lines) {
        sheet.text(words, MARGIN + 0.85, sheet.y, 8.5);
        sheet.y += 0.14;
      }
      sheet.y += 0.03;
    });
  });
}

export async function buildPdf(
  doc: BandDoc,
): Promise<{ pdf: jsPDF; unprintable: string }> {
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "in",
    format: "letter",
  });
  await loadFont(pdf);
  const sheet = new Sheet(pdf);
  const weave = buildWeave(doc);
  const summary = summarize(doc);
  const codes = new Map(
    summary.colors.map((c, i) => [colorKey(c.color), code(i)]),
  );

  drawHeader(sheet, doc);
  drawDraft(sheet, doc, codes);
  if (sheet.bottom - sheet.y < 2) sheet.newPage("landscape");
  drawBand(sheet, weave, {
    x: MARGIN + 0.18,
    y: sheet.y,
    width: sheet.width - 2 * MARGIN - TABLE - 0.6,
    height: sheet.bottom - sheet.y - (weave.endless ? 0.05 : 0.2),
  });
  drawThreads(sheet, doc, summary, codes);
  drawSections(sheet, doc, weave);

  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p);
    const y = pdf.internal.pageSize.getHeight() - 0.28;
    sheet.text("https://inkle.band", sheet.width - MARGIN, y, 9, 130, "right");
    if (pages > 1) sheet.text(`Page ${p} of ${pages}`, MARGIN, y, 9, 130);
  }
  return { pdf, unprintable: [...sheet.missing].join(" ") };
}

export async function exportPdf(doc: BandDoc) {
  const { pdf, unprintable } = await buildPdf(doc);
  const name = doc.title.trim().replace(/[\\/:*?"<>|]/g, "-");
  pdf.save(`${name || "inkle-pattern"}.pdf`);
  return { unprintable };
}
