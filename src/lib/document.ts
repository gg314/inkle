import { isAlphabet } from "@/lib/alphabets";
import {
  DEFAULT_EDGE,
  EDGE_WIDTHS,
  krokbragdMinWarps,
  ROW_LABELS,
} from "@/lib/defaults";
import { expandedColumns, MAX_THREADS } from "@/lib/weave";
import type {
  BandDoc,
  Color,
  PatternRow,
  PresetPattern,
  Repeater,
  Section,
} from "@/types/inkle";

/*
 * The JSON format is a promise to people with saved files. Only ever add
 * optional fields. 1.0 repeaters had start/end, 1.1 start/length, and 1.2 adds
 * edge, weft and lengthwise.
 */
const VERSION = "1.2";
/** Room for a full-width band whose mirror was written out. */
const MAX_DRAFT = 2 * MAX_THREADS;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 200) =>
  typeof v === "string" ? v.slice(0, max) : "";
const int = (v: unknown, fallback: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** "#abc", "aabbcc" and "#AABBCC" all work; anything else is null. */
export function parseHex(raw: string): string | null {
  let hex = raw.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.replace(/./g, "$&$&");
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}` : null;
}

function parseColor(v: unknown): Color | null {
  if (!isObject(v) || typeof v.hex !== "string") return null;
  const hex = parseHex(v.hex);
  if (!hex) return null;
  return {
    name: text(v.name, 60) || hex,
    hex,
    owned: v.owned !== false,
    ...(v.isCustom === true && { isCustom: true }),
  };
}

function parseRepeater(v: unknown): Repeater[] {
  if (!isObject(v)) return [];
  const start = int(v.start, 0, 0, MAX_DRAFT);
  const length =
    v.length === undefined && v.end !== undefined
      ? int(v.end, 0, 0, MAX_DRAFT) - start
      : int(v.length, 0, 0, MAX_DRAFT);
  return length > 0 ? [{ start, length, count: int(v.count, 1, 1, 200) }] : [];
}

let nextId = 0;
/** Different every time, for sections and for undo steps. */
export const uid = () => `${Date.now().toString(36)}-${nextId++}`;

function parseSection(v: unknown, threads: number): Section[] {
  if (!isObject(v)) return [];
  const picks = 2 * int(Number(v.picks) / 2, 4, 1, 200);
  const flips: number[][] = Array.from({ length: picks }, () => []);
  if (isObject(v.flips)) {
    for (const [p, list] of Object.entries(v.flips)) {
      if (!flips[+p] || !Array.isArray(list)) continue;
      flips[+p] = [
        ...new Set(
          list.filter((t) => Number.isInteger(t) && t > 0 && t < threads - 1),
        ),
      ];
    }
  }
  return [
    {
      id: uid(),
      name: text(v.name, 40) || "Part",
      ...(text(v.word, 40) && { word: text(v.word, 40) }),
      ...(isAlphabet(v.font) && { font: v.font }),
      picks,
      times: int(v.times, 1, 1, 500),
      flips,
    },
  ];
}

export type ParsedFile = {
  doc: BandDoc;
  colors: Color[] | null;
  notes: string[];
};

/** Read a saved pattern of any version. Throws if it is not one. */
export function parsePattern(data: unknown): ParsedFile {
  if (!isObject(data) || !data.version || !Array.isArray(data.band))
    throw new Error("That file is not a saved pattern");
  const mode = data.mode === "krokbragd" ? "krokbragd" : "basic";
  const labels = ROW_LABELS[mode];
  const raw = labels.map((_, i) => {
    const row = (data.band as unknown[])[i];
    return isObject(row) && Array.isArray(row.colors) ? row.colors : [];
  });
  const width = Math.max(...raw.map((r) => r.length));
  if (width < 1 || width > MAX_DRAFT)
    throw new Error("The pattern has no usable threads");
  const notes: string[] = [];
  const edge = EDGE_WIDTHS.includes(data.edge as number)
    ? (data.edge as number)
    : DEFAULT_EDGE;
  if (mode === "krokbragd" && width < krokbragdMinWarps(edge))
    throw new Error("The krokbragd pattern is too narrow");
  const rows: PatternRow[] = labels.map((label, i) => ({
    label,
    colors: Array.from({ length: width }, (_, c) => parseColor(raw[i][c])),
  }));
  const painted = raw.flat().filter(Boolean).length;
  const kept = rows.flatMap((r) => r.colors).filter(Boolean).length;
  if (kept < painted)
    notes.push(`${painted - kept} threads had an unreadable color`);
  const doc: BandDoc = {
    mode,
    title: text(data.title),
    creator: text(data.creator),
    source: text(data.source, 300),
    rows,
    repeaters: Array.isArray(data.repeaters)
      ? data.repeaters.flatMap(parseRepeater)
      : [],
    useMirror: mode === "basic" && data.useMirror === true,
    edge,
    weft: parseColor(data.weft),
    lengthwise: null,
    picture: data.picture === true,
  };
  const plan = data.lengthwise;
  if (mode === "basic" && isObject(plan) && Array.isArray(plan.sections)) {
    const threads = expandedColumns(doc).length;
    const same = plan.threads === threads;
    if (!same) notes.push("Hand picks were made for another warp and left out");
    const sections = plan.sections
      .slice(0, 200)
      .flatMap((s) =>
        parseSection(
          same || !isObject(s) ? s : { ...s, word: "", flips: {} },
          threads,
        ),
      );
    if (sections.length) doc.lengthwise = { threads, sections };
  }
  const colors = Array.isArray(data.colors)
    ? data.colors.flatMap((c) => parseColor(c) ?? [])
    : null;
  return { doc, colors: colors?.length ? colors : null, notes };
}

export function serializePattern(doc: BandDoc, colors: Color[]) {
  return {
    version: VERSION,
    mode: doc.mode,
    title: doc.title,
    creator: doc.creator,
    ...(doc.source && { source: doc.source }),
    colors,
    band: doc.rows,
    repeaters: doc.repeaters,
    useMirror: doc.useMirror,
    ...(doc.mode === "krokbragd" && { edge: doc.edge }),
    ...(doc.weft && { weft: doc.weft }),
    ...(doc.picture && { picture: true }),
    ...(doc.lengthwise && {
      lengthwise: {
        threads: doc.lengthwise.threads,
        sections: doc.lengthwise.sections.map(
          ({ name, word, font, picks, times, flips }) => ({
            name,
            ...(word && { word }),
            ...(word && font && { font }),
            picks,
            times,
            flips: Object.fromEntries(
              flips.flatMap((f, p) => (f.length ? [[p, f]] : [])),
            ),
          }),
        ),
      },
    }),
    savedAt: new Date().toISOString(),
  };
}

export const slugify = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function presetToDoc(preset: PresetPattern, creator = ""): BandDoc {
  return {
    mode: preset.mode ?? "basic",
    title: preset.name,
    creator,
    source: preset.credit ?? "",
    rows: preset.band,
    repeaters: preset.repeaters,
    useMirror: false,
    edge: DEFAULT_EDGE,
    weft: null,
    lengthwise: null,
    picture: preset.picture ?? false,
  };
}
