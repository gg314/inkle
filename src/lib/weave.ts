import {
  getOwner,
  isDoubleShedEdge,
  krokbragdMinWarps,
  ROW_LABELS,
} from "@/lib/defaults";
import { groupNonOverlappingRepeaters, mirrorData, repeat } from "@/lib/inkle";
import type { BandDoc, Color, Repeater, Section } from "@/types/inkle";

/** One thread of the finished warp, after repeats and mirroring. */
export type Warp = {
  color: Color | null;
  row: number;
  /** Sheds in which this thread is on top. */
  sheds: number[];
  /** The draft column it came from. */
  source: number;
};

export type Pick = {
  shed: number;
  flips: number[];
  /** Index into lengthwise.sections, or -1 for an endlessly repeating band. */
  section: number;
  index: number;
};

export type Weave = {
  mode: BandDoc["mode"];
  warps: Warp[];
  picks: Pick[];
  /** True when the picks are a cycle that repeats forever. */
  endless: boolean;
  weft: string;
};

export const rowCount = (doc: { mode: BandDoc["mode"] }) =>
  ROW_LABELS[doc.mode].length;

export const shedCycle = (mode: BandDoc["mode"]) =>
  mode === "krokbragd" ? [0, 1, 0, 2] : [0, 1];

export const draftWidth = (doc: BandDoc) => doc.rows[0].colors.length;

/** Repeats stop taking effect past this, so stacked ones cannot freeze the app. */
export const MAX_THREADS = 2000;

/** Structurally usable: inside the draft and a whole number of row groups. */
export function repeaterFits(doc: BandDoc, r: Repeater): boolean {
  return (
    r.length > 0 &&
    r.count >= 1 &&
    r.start >= 0 &&
    r.start + r.length <= draftWidth(doc) &&
    r.length % rowCount(doc) === 0
  );
}

/** False when repeating these threads would put some in the wrong shed. */
export function repeaterKeepsThreading(doc: BandDoc, r: Repeater): boolean {
  const n = draftWidth(doc);
  const owners = Array.from({ length: n }, (_, i) =>
    getOwner(doc.mode, i, n, doc.edge),
  );
  const expanded = repeat(owners, [[r]]);
  return expanded.every(
    (o, i) => o === getOwner(doc.mode, i, expanded.length, doc.edge),
  );
}

export function repeaterProblem(doc: BandDoc, r: Repeater): string | null {
  const group = rowCount(doc);
  if (r.length <= 0) return "“To” must come after “From”.";
  if (r.start < 0 || r.start + r.length > draftWidth(doc))
    return "This repeat runs past the end of the draft.";
  if (r.length % group !== 0)
    return group === 2
      ? `A repeat needs an even number of threads, and this one has ${r.length}.`
      : `A repeat needs a multiple of ${group} threads, and this one has ${r.length}.`;
  if (!repeaterKeepsThreading(doc, r))
    return "This repeat breaks up the plain edge. Repeat the middle section only.";
  if (doc.repeaters.includes(r) && !usableRepeaters(doc).includes(r))
    return `Left out: it would take the band past ${MAX_THREADS} threads.`;
  return null;
}

/** Repeaters that fit the draft and keep the band to a sane width. */
function usableRepeaters(doc: BandDoc): Repeater[] {
  const copies: number[] = Array(draftWidth(doc)).fill(1);
  let total = copies.length;
  return doc.repeaters.filter((r) => {
    if (!repeaterFits(doc, r)) return false;
    let covered = 0;
    for (let i = r.start; i < r.start + r.length; i++) covered += copies[i];
    const grown = total + covered * (r.count - 1);
    if (r.count > 1 && grown > MAX_THREADS) return false;
    total = grown;
    for (let i = r.start; i < r.start + r.length; i++) copies[i] *= r.count;
    return true;
  });
}

export const activeGroups = (doc: BandDoc) =>
  groupNonOverlappingRepeaters(usableRepeaters(doc));

/** Draft column for each thread of the finished warp. */
export function expandedColumns(doc: BandDoc): number[] {
  const columns = repeat(
    Array.from({ length: draftWidth(doc) }, (_, i) => i),
    activeGroups(doc),
  );
  // Krokbragd has no mirror option, but older files can still carry the flag
  return doc.useMirror && doc.mode === "basic"
    ? [...columns, ...columns.slice(0, -1).reverse()]
    : columns;
}

export function buildWarps(doc: BandDoc): Warp[] {
  const columns = expandedColumns(doc);
  return columns.map((source, i) => {
    const owner = getOwner(doc.mode, i, columns.length, doc.edge);
    // Odd drafts can hold a color in the "wrong" row: keep showing it
    const filled = doc.rows.findIndex((r) => r.colors[source]);
    const row = doc.rows[owner].colors[source] || filled < 0 ? owner : filled;
    return {
      color: doc.rows[row].colors[source],
      row,
      sheds: isDoubleShedEdge(doc.mode, i, columns.length, doc.edge)
        ? [1, 2]
        : [row],
      source,
    };
  });
}

export function sectionPicks(section: Section, index: number): Pick[] {
  return Array.from({ length: section.picks }, (_, p) => ({
    shed: p % 2,
    flips: section.flips[p] ?? [],
    section: index,
    index: p,
  }));
}

export function buildWeave(doc: BandDoc): Weave {
  const warps = buildWarps(doc);
  const sections = doc.mode === "basic" ? doc.lengthwise?.sections : undefined;
  const picks = sections
    ? sections.flatMap((s, i) => {
        const once = sectionPicks(s, i);
        return Array.from({ length: s.times }, () => once).flat();
      })
    : shedCycle(doc.mode).map((shed, index) => ({
        shed,
        flips: [],
        section: -1,
        index,
      }));
  return {
    mode: doc.mode,
    warps,
    picks,
    endless: !sections,
    weft: doc.weft?.hex ?? warps[0]?.color?.hex ?? "#ffffff",
  };
}

export const isUp = (warp: Warp, i: number, pick: Pick) =>
  warp.sheds.includes(pick.shed) !== pick.flips.includes(i);

/** Per pick, which threads are on top. */
export function liftPlan({ warps, picks }: Weave): boolean[][] {
  const cache = new Map<number[], Map<number, boolean[]>>();
  return picks.map((pick) => {
    let byShed = cache.get(pick.flips);
    if (!byShed) {
      byShed = new Map();
      cache.set(pick.flips, byShed);
    }
    let up = byShed.get(pick.shed);
    if (!up) {
      up = warps.map((w) => w.sheds.includes(pick.shed));
      for (const i of pick.flips) if (i < up.length) up[i] = !up[i];
      byShed.set(pick.shed, up);
    }
    return up;
  });
}

export const MAX_FLOAT = 5;
/** Above this share of unmoved threads, two wefts lie in one opening. */
export const SAME_SHED = 0.65;

export function unchangedShare(a: boolean[], b: boolean[]): number {
  let same = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++;
  return a.length ? same / a.length : 0;
}

export type WeaveIssue = {
  kind: "float" | "shed";
  section: number;
  pick: number;
  thread?: number;
  length?: number;
};

/** Places where the chart would not weave as drawn. */
export function findIssues(weave: Weave): WeaveIssue[] {
  if (weave.endless) return [];
  const plan = liftPlan(weave);
  const issues: WeaveIssue[] = [];
  const seen = new Set<string>();
  const add = (issue: WeaveIssue) => {
    const key = [issue.kind, issue.section, issue.pick, issue.thread].join();
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  };
  for (let p = 1; p < plan.length; p++) {
    if (unchangedShare(plan[p - 1], plan[p]) > SAME_SHED) {
      const { section, index } = weave.picks[p];
      add({ kind: "shed", section, pick: index });
    }
  }
  weave.warps.forEach((_, thread) => {
    let start = 0;
    for (let p = 1; p <= plan.length; p++) {
      if (p < plan.length && plan[p][thread] === plan[start][thread]) continue;
      if (p - start > MAX_FLOAT) {
        const { section, index } = weave.picks[start];
        add({ kind: "float", section, pick: index, thread, length: p - start });
      }
      start = p;
    }
  });
  return issues;
}

export type ColorCount = { color: Color; perRow: number[]; total: number };

export type ThreadSummary = {
  total: number;
  perRow: number[];
  colors: ColorCount[];
  unset: number;
};

export function summarize(doc: BandDoc): ThreadSummary {
  const rows = rowCount(doc);
  const perRow = Array(rows).fill(0);
  const byHex = new Map<string, ColorCount>();
  let unset = 0;
  const warps = buildWarps(doc);
  for (const { color, row } of warps) {
    perRow[row]++;
    if (!color) {
      unset++;
      continue;
    }
    const key = `${color.name}|${color.hex.toLowerCase()}`;
    let entry = byHex.get(key);
    if (!entry) {
      entry = { color, perRow: Array(rows).fill(0), total: 0 };
      byHex.set(key, entry);
    }
    entry.perRow[row]++;
    entry.total++;
  }
  return { total: warps.length, perRow, colors: [...byHex.values()], unset };
}

// --- Edits -----------------------------------------------------------------

/**
 * Hand picks for a changed warp. `source` gives the old draft column behind a
 * new one, or null for threads that are new. A further copy of a thread is
 * picked up like the last copy there was, so a motif carries on through
 * repeated and duplicated threads. The mirrored half keeps its own picks:
 * switching it on must not weave a word a second time, backwards.
 */
function carryFlips(
  sections: Section[],
  before: BandDoc,
  next: BandDoc,
  source: (column: number) => number | null,
): Section[] {
  const halves = (doc: BandDoc) => {
    const columns = expandedColumns(doc);
    const mirrored = doc.useMirror && doc.mode === "basic";
    const turn = mirrored ? (columns.length + 1) / 2 : columns.length;
    return columns.map((column, i) => ({ column, half: i < turn ? "a" : "b" }));
  };
  const places = new Map<string, number[]>();
  halves(before).forEach(({ column, half }, t) => {
    const key = half + column;
    places.set(key, [...(places.get(key) ?? []), t]);
  });
  const copies = new Map<string, number>();
  const after = halves(next);
  const origin = after.map(({ column, half }) => {
    const copy = copies.get(half + column) ?? 0;
    copies.set(half + column, copy + 1);
    const old = places.get(half + source(column));
    return old?.[Math.min(copy, old.length - 1)];
  });
  const last = after.length - 1;
  return sections.map((s) => ({
    ...s,
    flips: s.flips.map((f) => {
      if (!f.length) return f;
      const picked = new Set(f);
      return origin.flatMap((t, i) =>
        t !== undefined && picked.has(t) && i > 0 && i < last ? [i] : [],
      );
    }),
  }));
}

/** Keep hand picks on their own threads when the finished warp changes. */
export function reconcile(doc: BandDoc, before?: BandDoc): BandDoc {
  const plan = doc.lengthwise;
  if (!plan) return doc;
  if (doc.mode !== "basic") return { ...doc, lengthwise: null };
  const threads = expandedColumns(doc).length;
  if (threads === plan.threads) return doc;
  const sections = before
    ? carryFlips(plan.sections, before, doc, (column) => column)
    : plan.sections.map((s) => ({
        ...s,
        flips: s.flips.map((f) => f.filter((t) => t > 0 && t < threads - 1)),
      }));
  return { ...doc, lengthwise: { threads, sections } };
}

function fitRepeaters(doc: BandDoc): BandDoc {
  const n = draftWidth(doc);
  const group = rowCount(doc);
  // Krokbragd repeats must also stay clear of the right edge
  const limit = doc.mode === "krokbragd" ? n - (doc.edge - 1) : n;
  const repeaters = doc.repeaters.flatMap((r) => {
    if (r.start + r.length <= limit) return [r];
    const length = Math.floor((limit - r.start) / group) * group;
    return length > 0 ? [{ ...r, length }] : [];
  });
  return { ...doc, repeaters };
}

/** Change the draft width. Krokbragd grows in whole groups of three. */
export function setDraftWidth(doc: BandDoc, wanted: number): BandDoc {
  const n = draftWidth(doc);
  let target = Math.min(Math.max(400, n), Math.max(2, Math.round(wanted) || n));
  let at = n;
  if (doc.mode === "krokbragd") {
    const fixed = 2 * doc.edge - 1;
    const groups =
      target > n
        ? Math.ceil((target - fixed) / 3)
        : Math.floor((target - fixed) / 3);
    target = Math.max(krokbragdMinWarps(doc.edge), fixed + 3 * groups);
    at = n - (doc.edge - 1);
  }
  if (target === n) return doc;
  const rows = doc.rows.map((row) => {
    const colors = [...row.colors];
    if (target > n) colors.splice(at, 0, ...Array(target - n).fill(null));
    else colors.splice(at - (n - target), n - target);
    return { ...row, colors };
  });
  const next = fitRepeaters({ ...doc, rows });
  if (target < n) return next;
  // New threads carry on in the colors beside them, not as holes
  const known = threadColors(doc);
  const step = doc.mode === "krokbragd" ? 3 : 1;
  return Array.from({ length: target - n }, (_, i) => i).reduce(
    (d, i) =>
      paintCells(
        d,
        [
          {
            row: getOwner(d.mode, at + i, target, d.edge),
            col: at + i,
          },
        ],
        known[at - step + (i % step)] ?? null,
      ),
    next,
  );
}

/** Threads `start` up to, but not including, `end`. */
export type Range = { start: number; end: number };

/**
 * The nearest range that can be repeated, copied or removed as a block, or
 * null if there is none. Krokbragd works in groups of three between the edges;
 * plain-weave repeats need an even count to keep heddled and open alternating.
 */
export function blockRange(
  doc: BandDoc,
  { start, end }: Range,
  forRepeat = false,
): Range | null {
  const n = draftWidth(doc);
  if (doc.mode === "basic") {
    const odd = (end - start) % 2 === 1;
    // An odd change swaps heddled and open for every thread after it. That
    // would undo a repeat around it, or turn hand picks upside down.
    const around = doc.repeaters.find(
      (r) =>
        r.start <= start && end <= r.start + r.length && end - start < r.length,
    );
    const picked = doc.lengthwise?.sections.some((s) =>
      s.flips.some((f) => f.length),
    );
    if (!odd || !(forRepeat || around || picked)) return { start, end };
    if (around && end === around.start + around.length)
      return { start: start - 1, end };
    if (end < n) return { start, end: end + 1 };
    return start > 0 ? { start: start - 1, end } : null;
  }
  const first = doc.edge;
  const last = n - (doc.edge - 1);
  const from = Math.max(first, start);
  const to = Math.min(last, end);
  if (from >= to) return null;
  const length = Math.ceil((to - from) / 3) * 3;
  if (length > last - first) return null;
  const at = Math.min(from, last - length);
  // Rounding up should not reach past the repeat the threads are in
  const around = doc.repeaters.find(
    (r) => r.start <= from && to <= r.start + r.length && length <= r.length,
  );
  const inside = around
    ? Math.min(at, around.start + around.length - length)
    : at;
  return { start: inside, end: inside + length };
}

/** The color of each thread in the draft, whichever row it sits in. */
export const threadColors = (doc: BandDoc): (Color | null)[] =>
  doc.rows[0].colors.map(
    (_, i) => doc.rows.find((r) => r.colors[i])?.colors[i] ?? null,
  );

/**
 * Take out `remove` threads at `at` and put others in. Later threads move
 * along, taking their repeats and hand picks with them.
 */
export function spliceThreads(
  doc: BandDoc,
  at: number,
  remove: number,
  insert: (Color | null)[],
  copied?: Range,
): BandDoc {
  const colors = threadColors(doc).toSpliced(at, remove, ...insert);
  const n = colors.length;
  const least = doc.mode === "krokbragd" ? krokbragdMinWarps(doc.edge) : 2;
  if (n < least || (n > 400 && n > draftWidth(doc))) return doc;
  const by = insert.length - remove;
  const end = at + remove;
  const next: BandDoc = {
    ...doc,
    rows: doc.rows.map((row, r) => ({
      ...row,
      colors: colors.map((c, i) =>
        getOwner(doc.mode, i, n, doc.edge) === r ? c : null,
      ),
    })),
    repeaters: doc.repeaters.flatMap((r) => {
      const stop = r.start + r.length;
      if (copied && r.start >= copied.start && stop <= copied.end)
        // A repeat inside the copied threads is copied too
        return [r, { ...r, start: r.start + by }];
      if (copied && r.start <= copied.start && stop === at)
        // The copy of a repeat's last threads belongs to it as well
        return [{ ...r, length: r.length + by }];
      if (stop <= at) return [r];
      if (r.start >= end) return [{ ...r, start: r.start + by }];
      const start = Math.min(r.start, at);
      // What is left of a repeat that was cut into, plus anything put inside
      const length = Math.max(stop, end) + by - start;
      const outside = r.start >= at && stop <= end;
      return outside || length <= 0 ? [] : [{ ...r, start, length }];
    }),
  };
  if (!doc.lengthwise) return next;

  // Picks follow their thread to its new column
  const source = (column: number) => {
    if (column < at) return column;
    if (column >= at + insert.length) return column - by;
    if (copied) return copied.start + column - at;
    // New threads inside a motif carry on the pair before them, so that they
    // do not cut a slit through it
    return at >= 2 ? at - 2 + ((column - at) % 2) : null;
  };
  return {
    ...next,
    lengthwise: {
      threads: expandedColumns(next).length,
      sections: carryFlips(doc.lengthwise.sections, doc, next, source),
    },
  };
}

/** Put a second copy of these threads, with their repeats, after them. */
export const duplicateThreads = (doc: BandDoc, range: Range): BandDoc =>
  spliceThreads(
    doc,
    range.end,
    0,
    threadColors(doc).slice(range.start, range.end),
    range,
  );

/** Change the plain edge, keeping the middle of the pattern as it is. */
export function setEdgeWidth(doc: BandDoc, edge: number): BandDoc {
  if (doc.mode !== "krokbragd" || edge === doc.edge) return doc;
  const n = draftWidth(doc);
  const threads = Array.from(
    { length: n },
    (_, i) => doc.rows[getOwner(doc.mode, i, n, doc.edge)].colors[i],
  );
  const resize = (outerFirst: (Color | null)[], size: number) => {
    const extra = size - outerFirst.length;
    return extra > 0
      ? [...Array(extra).fill(outerFirst[0] ?? null), ...outerFirst]
      : outerFirst.slice(-extra);
  };
  const left = threads.slice(0, doc.edge);
  const middle = threads.slice(doc.edge, n - (doc.edge - 1));
  const right = threads.slice(n - (doc.edge - 1)).reverse();
  // With no plain edge there is only a left one to go by
  if (!right.length) right.push(left[0]);
  const nextRight = edge === 1 ? [] : resize(right, edge - 1).reverse();
  while (edge === 1 && middle.length < 3) middle.push(null);
  const next = [...resize(left, edge), ...middle, ...nextRight];
  return fitRepeaters({
    ...doc,
    edge,
    rows: doc.rows.map((row, r) => ({
      ...row,
      colors: next.map((c, i) =>
        getOwner(doc.mode, i, next.length, edge) === r ? c : null,
      ),
    })),
    repeaters: doc.repeaters.map((r) => ({
      ...r,
      start: Math.max(0, r.start + edge - doc.edge),
    })),
  });
}

/**
 * Two more threads on each side that carry on the edge as it is, so heddled
 * and open threads keep their places. A mirrored draft has only one side.
 */
export function widenEdges(doc: BandDoc): BandDoc {
  const known = threadColors(doc);
  const wide = doc.useMirror
    ? doc
    : spliceThreads(doc, known.length, 0, known.slice(-2));
  return spliceThreads(wide, 0, 0, known.slice(0, 2));
}

export function paintCells(
  doc: BandDoc,
  cells: { row: number; col: number }[],
  color: Color | null,
): BandDoc {
  let changed = false;
  const n = draftWidth(doc);
  const rows = doc.rows.map((row, r) => {
    const mine = cells.filter(
      (c) =>
        c.row === r &&
        // Each thread has one row. Strays from old files can only be erased.
        (!color || getOwner(doc.mode, c.col, n, doc.edge) === r) &&
        row.colors[c.col]?.hex !== color?.hex,
    );
    if (!mine.length) return row;
    changed = true;
    const colors = [...row.colors];
    for (const { col } of mine) colors[col] = color;
    return { ...row, colors };
  });
  return changed ? { ...doc, rows } : doc;
}

/** Swap one color for another everywhere in the band. */
export function replaceColor(
  doc: BandDoc,
  from: Color,
  to: Color | null,
): BandDoc {
  const swap = (c: Color | null) =>
    c && c.name === from.name && c.hex === from.hex ? to : c;
  return {
    ...doc,
    weft: swap(doc.weft),
    rows: doc.rows.map((row) => ({ ...row, colors: row.colors.map(swap) })),
  };
}

/** Turn the mirrored half into real threads without changing the band. */
export function writeOutMirror(doc: BandDoc): BandDoc {
  if (!doc.useMirror) return doc;
  const n = draftWidth(doc);
  if (doc.repeaters.some((r) => r.start + r.length >= n)) {
    // A repeat holding the center thread has no mirror twin: write it all out
    const warps = buildWarps(doc);
    return {
      ...doc,
      useMirror: false,
      repeaters: [],
      rows: doc.rows.map((row, r) => ({
        ...row,
        colors: warps.map((w) => (w.row === r ? w.color : null)),
      })),
    };
  }
  return {
    ...doc,
    useMirror: false,
    rows: mirrorData(doc.rows),
    repeaters: doc.repeaters.flatMap((r) => [
      r,
      { ...r, start: 2 * n - 1 - r.start - r.length },
    ]),
  };
}
