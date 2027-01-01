import type { BandDoc, BandMode, PatternRow } from "@/types/inkle";

export const DEFAULT_EDGE = 5;
export const EDGE_WIDTHS = [1, 3, 5, 7];

export const ROW_LABELS: Record<BandMode, string[]> = {
  basic: ["H", "U"],
  krokbragd: ["H1", "U2", "U3"],
};

/** Chart squares for a thread that is under the weft. */
export const LOWERED = "#cbd1da";

export const ROW_HELP: Record<BandMode, string[]> = {
  basic: ["Heddled thread", "Unheddled thread"],
  krokbragd: [
    "Shed 1: on the loom's normal heddles, woven every other pick",
    "Shed 2: not on the peg, but raised with a set of loose heddles",
    "Shed 3: not on the peg, but raised with a second set of loose heddles",
  ],
};

/** Narrowest krokbragd band: two edges, or one full group without them. */
export function krokbragdMinWarps(edge: number): number {
  return edge === 1 ? 4 : 2 * edge - 1;
}

/**
 * Which row (0=H1, 1=U2, 2=U3) owns a column in krokbragd.
 *
 * With the usual 5-thread edge:
 *   [H1 U2 H1 U2 H1] [U3 U2 H1 ...] [U2 H1 U2 H1]
 * The last H1 of the middle is also the fifth thread of the right edge.
 */
export function getKrokbragdOwner(
  col: number,
  total: number,
  edge = DEFAULT_EDGE,
): number {
  if (col < edge) return col % 2;
  const tailStart = total - (edge - 1);
  if (col >= tailStart) return (col - tailStart) % 2 === 0 ? 1 : 0;
  return [2, 1, 0][(col - edge) % 3];
}

export function getOwner(
  mode: BandMode,
  col: number,
  total: number,
  edge = DEFAULT_EDGE,
): number {
  return mode === "krokbragd" ? getKrokbragdOwner(col, total, edge) : col % 2;
}

/** Edge threads of row U2 must rise in shed 3 as well as shed 2. */
export function isDoubleShedEdge(
  mode: BandMode,
  col: number,
  total: number,
  edge = DEFAULT_EDGE,
): boolean {
  if (mode !== "krokbragd" || getKrokbragdOwner(col, total, edge) !== 1)
    return false;
  return col < edge || col >= total - (edge - 1);
}

export function getDefaultRows(
  mode: BandMode,
  edge = DEFAULT_EDGE,
): PatternRow[] {
  const width =
    mode === "krokbragd"
      ? Math.max(krokbragdMinWarps(edge), 2 * edge + 14)
      : 21;
  return ROW_LABELS[mode].map((label) => ({
    label,
    colors: Array(width).fill(null),
  }));
}

export function blankDoc(mode: BandMode = "basic"): BandDoc {
  return {
    mode,
    title: "",
    creator: "",
    source: "",
    rows: getDefaultRows(mode),
    repeaters: [],
    useMirror: false,
    edge: DEFAULT_EDGE,
    weft: null,
    lengthwise: null,
    picture: false,
  };
}
