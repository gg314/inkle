import { ALL_COLORS } from "@/assets/presets/presets";
import { ALPHABETS, type Alphabet, type AlphabetId } from "@/lib/alphabets";
import { blankDoc } from "@/lib/defaults";
import { uid } from "@/lib/document";
import { buildWarps, MAX_FLOAT } from "@/lib/weave";
import type { BandDoc, Section } from "@/types/inkle";

/** The shapes for one word, an even number of picks with its gaps if it can. */
function shapes(
  word: string[],
  even: boolean,
  { glyphs, otherWidth }: Alphabet,
): string[] {
  const usual = word.map((c) => glyphs[c]);
  const picks = usual.reduce((n, f) => n + f.split(" ").length + 1, 0);
  if ((picks % 2 === 0) === even) return usual;
  const times = (c: string) => word.filter((x) => x === c).length;
  const usable = Object.keys(otherWidth).filter((c) => word.includes(c));
  // Changing a letter everywhere looks best, but only an odd number helps
  const all = usable.find((c) => times(c) % 2);
  if (all) return word.map((c) => (c === all ? otherWidth[c] : glyphs[c]));
  const last = usable.length ? word.lastIndexOf(usable[0]) : -1;
  return last < 0 ? usual : usual.with(last, otherWidth[usable[0]]);
}

/**
 * Steps between a gap and a full bar without sharing a shed with either. A short
 * bar reads as part of the ground; anything open looks like another letter.
 */
const JOINS: Record<number, string> = {
  5: "01110",
  7: "0011100",
  8: "00011100",
};

/** Longest run of heddled and unheddled pairs that keep the same two colors. */
export function letteringArea(doc: BandDoc): { first: number; pairs: number } {
  const warps = buildWarps(doc);
  const key = (t: number) => {
    const [h, u] = [warps[t]?.color?.hex, warps[t + 1]?.color?.hex];
    return h && u && h !== u ? `${h}${u}` : null;
  };
  let best = { first: 0, pairs: 0 };
  let first = 2;
  for (let t = 2; t + 1 < warps.length - 1; t += 2) {
    if (!key(t)) {
      first = t + 2;
      continue;
    }
    if (t > first && key(t) !== key(t - 2)) first = t;
    const pairs = (t - first) / 2 + 1;
    if (pairs > best.pairs) best = { first, pairs };
  }
  return best;
}

export type WordResult =
  { section: Section; skipped: string[]; moves: number } | { error: string };

/** Marks that phones and word processors put in by themselves. */
const PLAIN_MARKS: [RegExp, string][] = [
  [/[\u2018\u2019\u02bc`\u00b4]/g, "'"],
  [/[\u201c\u201d]/g, '"'],
  [/[\u2010-\u2015]/g, "-"],
  [/\u2026/g, "..."],
  [/[\u2764\u2661]\ufe0f?/g, "\u2665"],
];

function letters(input: string, { lowercase }: Alphabet): string[] {
  const plain = PLAIN_MARKS.reduce(
    (text, [mark, by]) => text.replace(mark, by),
    input,
  )
    .normalize("NFD")
    .replace(/[\u0300-\u036f\ufe0f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
  return [...(lowercase ? plain : plain.toUpperCase())];
}

/** True when the text is woven without some of its marks: Åsa becomes ASA. */
export const losesAccents = (input: string) =>
  /[\u0300-\u036f]/.test(input.normalize("NFD"));

/** Characters in the text that cannot be woven. */
export function missingLetters(input: string, font: AlphabetId = "block") {
  const alphabet = ALPHABETS[font];
  return [
    ...new Set(
      letters(input, alphabet).filter((c) => c !== " " && !alphabet.glyphs[c]),
    ),
  ];
}

/** The word as rows of a small picture, true where a letter is. */
export function letterPicture(input: string, font: AlphabetId): boolean[][] {
  const alphabet = ALPHABETS[font];
  const gap = "0".repeat(alphabet.height);
  const columns = letters(input, alphabet).flatMap((c) =>
    c === " "
      ? [gap, gap]
      : alphabet.glyphs[c]
        ? [...alphabet.glyphs[c].split(" "), gap]
        : [],
  );
  return Array.from({ length: alphabet.height }, (_, row) =>
    columns.map((column) => column[row] === "1"),
  );
}

/**
 * Ties down threads that would float beside low or high marks, with single
 * dots spread over the gap. `shows` has a row of pairs for each pick.
 */
function tieDown(shows: boolean[][]) {
  const pairs = shows[0]?.length ?? 0;
  for (let pair = 0; pair < pairs; pair++) {
    let start = 0;
    for (let p = 1; p <= shows.length; p++) {
      if (p < shows.length && shows[p][pair] === shows[start][pair]) continue;
      // The plain pick before the first one is a gap as well
      const from = start || shows[0][pair] ? start : -1;
      if (p - from > MAX_FLOAT) {
        const value = shows[start][pair];
        let last = from - 1;
        for (let q = start + 1; q < p - 1; q++) {
          // Every fourth pick, or halfway where that leaves too long a float
          const next = q + ((((-q - 2 * pair) % 4) + 4) % 4);
          const middle = Math.floor((last + p) / 2);
          if (q !== next && (next < p - 1 || q < middle)) continue;
          if (p - last - 1 <= MAX_FLOAT) break;
          shows[q][pair] = !value;
          last = q;
        }
      }
      start = p;
    }
  }
}

export function wordSection(
  doc: BandDoc,
  input: string,
  font: AlphabetId = "block",
): WordResult {
  const alphabet = ALPHABETS[font];
  const { glyphs, height, spare } = alphabet;
  const [gap, join] = ["0".repeat(height), JOINS[height]];
  const area = letteringArea(doc);
  if (area.pairs < height)
    return {
      error: `Letters need at least ${height} neighboring pairs of the same two colors, one heddled and one unheddled.`,
    };
  const chars = letters(input, alphabet);
  const skipped = missingLetters(input, font);
  if (!chars.some((c) => glyphs[c]))
    return { error: "Type at least one letter or number." };

  // Letters fill the whole center: stripes left over would touch them
  const pairs = Math.min(24, area.pairs);
  const blocks = Array.from({ length: height }, (_, b) =>
    Array<number>(
      Math.floor(pairs / height) + (spare[pairs % height].includes(b) ? 1 : 0),
    ).fill(b),
  ).flat();
  const start = area.first + 2 * Math.floor((area.pairs - pairs) / 2);
  const weaveFrom = (late: boolean) => {
    // null is plain weave: a full bar on even picks and a gap on odd ones.
    // The plain pick before a section is a gap too, so letters can start at
    // once. Starting on the other shed takes a joining pick to reach a gap.
    const plan: (string | null)[] = late ? [null, join, gap] : [];
    // A gap made by hand on an even pick would meet a plain gap next
    const settle = () => {
      if (plan.length % 2) plan.push(join);
    };
    chars
      .filter((c) => c === " " || glyphs[c])
      .join("")
      .split(" ")
      .filter(Boolean)
      .forEach((part, i) => {
        if (i) {
          // Two plain bars, which end on a gap
          settle();
          plan.push(null, null, null, null);
        }
        for (const shape of shapes([...part], plan.length % 2 === 0, alphabet))
          plan.push(...shape.split(" "), gap);
      });
    settle();
    const shows = plan.map((column, p) =>
      blocks.map((b) => (column ? column[b] === "1" : p % 2 === 0)),
    );
    tieDown(shows);
    const flips = shows.map((row, p) =>
      row.flatMap((heddled, pair) => {
        const t = start + 2 * pair;
        return heddled === (p % 2 === 0) ? [] : [t, t + 1];
      }),
    );
    return {
      flips,
      joins: plan.filter((c) => c === join).length,
      moves: flips.reduce((sum, f) => sum + f.length, 0),
    };
  };
  // Starting one pick later can save a joining pick, or most of the hand work
  const [a, b] = [weaveFrom(false), weaveFrom(true)];
  const { flips, moves } = (b.joins - a.joins || b.moves - a.moves) < 0 ? b : a;
  return {
    section: {
      id: uid(),
      name: chars.filter((c) => c === " " || glyphs[c]).join(""),
      word: input,
      ...(font !== "block" && { font }),
      picks: flips.length,
      times: 1,
      flips,
    },
    skipped,
    moves,
  };
}

export const plainSection = (picks = 8, times = 1): Section => ({
  id: uid(),
  name: "Plain",
  picks,
  times,
  flips: Array.from({ length: picks }, () => []),
});

/** A bold diamond picked up on every second pick: 3-pick floats only. */
export function diamondSection(doc: BandDoc): Section {
  const n = buildWarps(doc).length;
  const area = letteringArea(doc);
  const [low, high] = [area.first, area.first + 2 * (area.pairs - 1)];
  // Inside the two-color center if there is one, and clear of the borders
  const inside = area.pairs >= 8 && low < n / 2 && high > n / 2;
  const middle = 2 * Math.ceil((inside ? low + high : n - 1) / 4);
  // Mirror around the center, staying on heddled threads
  const axis = inside ? low + high : n % 2 ? n - 1 : 2 * middle;
  const room = inside ? high - middle - 2 : n - middle - 9;
  const reach = Math.max(1, Math.min(5, Math.floor(room / 4)));
  const steps = [
    ...Array.from({ length: reach + 1 }, (_, i) => i),
    ...Array.from({ length: reach }, (_, i) => reach - 1 - i),
  ];
  const flips = steps.flatMap((d) => {
    const right = [middle + 4 * d, middle + 4 * d + 2];
    const line = [...new Set([...right, ...right.map((t) => axis - t)])];
    return [[], line.filter((t) => t > 0 && t < n - 1)];
  });
  return {
    id: uid(),
    name: "Diamond",
    picks: flips.length,
    times: 1,
    flips,
  };
}

/** The example word, which the first word you add takes the place of. */
export const SAMPLE = "sample";

export function letteringDoc(
  creator = "",
  text = "",
  font?: AlphabetId,
): BandDoc {
  const named = (name: string) =>
    ALL_COLORS.find((c) => c.name === name) ?? ALL_COLORS[0];
  const [navy, gold, red, cream] = [
    "Navy Blue",
    "Goldenrod",
    "Cardinal Red",
    "Cream",
  ].map(named);
  const threads = [
    ...[navy, navy, navy, gold],
    ...Array.from({ length: 15 }, () => [red, cream]).flat(),
    ...[gold, navy, navy, navy, navy],
  ];
  const doc: BandDoc = {
    ...blankDoc("basic"),
    picture: true,
    creator,
    rows: ["H", "U"].map((label, r) => ({
      label,
      colors: threads.map((c, i) => (i % 2 === r ? c : null)),
    })),
  };
  const own = text ? wordSection(doc, text, font) : null;
  const mine = own && "section" in own ? own.section : null;
  const word = wordSection(doc, "Inkle");
  const shown = mine ?? ("section" in word ? word.section : null);
  if (shown) doc.title = shown.name;
  return {
    ...doc,
    lengthwise: {
      threads: threads.length,
      sections: [
        plainSection(8, 2),
        ...(mine
          ? [mine]
          : "section" in word
            ? [{ ...word.section, id: SAMPLE }]
            : []),
        plainSection(8, 2),
      ],
    },
  };
}

/**
 * Fit words and diamonds to a warp that has changed under them. Parts with
 * changes made by hand stay as they are, on their own threads.
 */
export function redrawParts(doc: BandDoc, before: BandDoc): BandDoc {
  const [plan, old] = [doc.lengthwise, before.lengthwise];
  if (!plan || !old) return doc;
  const recount = plan.threads !== old.threads;
  if (!recount && doc.rows === before.rows) return doc;
  const room = letteringArea(doc).pairs;
  // Painting only matters once it gives the letters more room
  const grown = room > letteringArea(before).pairs;
  const refit = room >= 5 && (recount || grown);
  const asDrawn = (s: Section, drawn: Section) =>
    String(s.flips.map(String)) === String(drawn.flips.map(String)) &&
    s.picks === drawn.picks;
  const sections = plan.sections.map((s) => {
    const was = old.sections.find((x) => x.id === s.id);
    if (!was?.flips.some((f) => f.length)) return s;
    let drawn: Section | null = null;
    if (was.word !== undefined && s.word === was.word && s.font === was.font) {
      const then = refit && wordSection(before, was.word, was.font);
      if (then && "section" in then && asDrawn(was, then.section)) {
        const now = wordSection(doc, was.word, was.font);
        if ("section" in now) drawn = now.section;
      }
    } else if ((recount || grown) && asDrawn(was, diamondSection(before)))
      drawn = diamondSection(doc);
    return drawn ? { ...s, picks: drawn.picks, flips: drawn.flips } : s;
  });
  return sections.some((s, i) => s !== plan.sections[i])
    ? { ...doc, lengthwise: { ...plan, sections } }
    : doc;
}
