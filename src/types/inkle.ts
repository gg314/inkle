import type { AlphabetId } from "@/lib/alphabets";

export type BandMode = "basic" | "krokbragd";

export type Color = {
  name: string;
  hex: string;
  owned: boolean;
  isCustom?: boolean;
};

export type PatternRow = {
  label: string;
  colors: (Color | null)[];
};

export type Repeater = {
  count: number;
  start: number;
  length: number;
};

/** A stretch of the band's length with its own pick-up chart. */
export type Section = {
  id: string;
  name: string;
  /** The word this weaves, until its chart is changed by hand. */
  word?: string;
  /** The letters it is woven in, if not the usual ones. */
  font?: AlphabetId;
  /** Always even, so every section starts on the heddled shed. */
  picks: number;
  times: number;
  /** Per pick: the threads (in the expanded warp) moved by hand. */
  flips: number[][];
};

export type Lengthwise = {
  /** Expanded thread count the flips were made for. */
  threads: number;
  sections: Section[];
};

export type BandDoc = {
  mode: BandMode;
  title: string;
  creator: string;
  /** Where the pattern came from, printed on the PDF. */
  source: string;
  rows: PatternRow[];
  repeaters: Repeater[];
  useMirror: boolean;
  /** Krokbragd only: plain-weave threads at each edge. Odd. */
  edge: number;
  /** null matches the outermost thread, which hides the weft. */
  weft: Color | null;
  lengthwise: Lengthwise | null;
  /** Shows something that stands upright only when the band lies sideways. */
  picture: boolean;
};

export type PatternCategory =
  "stripes" | "bars" | "checks" | "dots" | "chains" | "vintage" | "krokbragd";

export type PresetPattern = {
  name: string;
  mode?: BandMode;
  category: PatternCategory;
  description?: string;
  credit?: string;
  /** Title of a book within `credit`, set in italics. */
  creditTitle?: string;
  sourceUrl?: string;
  /** Upright only when the band lies sideways. */
  picture?: boolean;
  band: PatternRow[];
  repeaters: Repeater[];
};
