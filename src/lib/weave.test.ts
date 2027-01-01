import { describe, expect, it } from "vitest";
import { ALL_COLORS, findPreset, presetPatterns } from "@/assets/presets";
import { ALPHABETS, type AlphabetId } from "@/lib/alphabets";
import { blankDoc, getOwner, krokbragdMinWarps } from "@/lib/defaults";
import {
  parsePattern,
  presetToDoc,
  serializePattern,
  slugify,
} from "@/lib/document";
import { buildSurface } from "@/lib/geometry";
import {
  diamondSection,
  letteringDoc,
  plainSection,
  redrawParts,
  wordSection,
} from "@/lib/lettering";
import {
  blockRange,
  buildWarps,
  buildWeave,
  draftWidth,
  duplicateThreads,
  findIssues,
  liftPlan,
  paintCells,
  reconcile,
  repeaterProblem,
  setDraftWidth,
  setEdgeWidth,
  spliceThreads,
  summarize,
  threadColors,
  widenEdges,
  writeOutMirror,
} from "@/lib/weave";
import type { BandDoc } from "@/types/inkle";

const preset = (name: string): BandDoc => {
  const found = presetPatterns.find((p) => p.name === name);
  if (!found) throw new Error(name);
  return presetToDoc(found);
};
const FONTS = Object.keys(ALPHABETS) as AlphabetId[];
const json = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("thread counts", () => {
  it.each([
    ["Dots and Squares", 45, 23],
    ["Offset Bars", 39, 20],
    ["Basic Strap", 57, 29],
    ["Traditional", 93, 33],
    ["Shuttle-Craft Belt G", 117, 59],
  ])("%s has %i threads, %i heddled", (name, total, heddled) => {
    const s = summarize(preset(name));
    expect([s.total, s.perRow[0]]).toEqual([total, heddled]);
    expect(s.colors.reduce((n, c) => n + c.total, 0) + s.unset).toBe(total);
  });

  it("counts a mirrored band once around its center thread", () => {
    const doc = { ...preset("Dots and Squares"), useMirror: true };
    expect(summarize(doc).total).toBe(89);
  });

  it("ignores a mirror flag left on a krokbragd file", () => {
    const doc = { ...preset("Traditional"), useMirror: true };
    expect(summarize(doc).total).toBe(93);
  });
});

describe("writing out a mirrored band", () => {
  it.each(
    presetPatterns
      .filter((p) => !p.mode || p.mode === "basic")
      .map((p) => p.name),
  )("keeps every thread of %s", (name) => {
    const doc = { ...preset(name), useMirror: true };
    const hexes = (d: BandDoc) => buildWarps(d).map((w) => w.color?.hex);
    expect(hexes(writeOutMirror(doc))).toEqual(hexes(doc));
  });
});

describe("krokbragd rules", () => {
  it("flags repeats that break the edge and only those", () => {
    const doc = setDraftWidth(blankDoc("krokbragd"), 18);
    expect(draftWidth(doc)).toBe(18);
    const bad = Array.from({ length: 16 }, (_, start) => start).filter(
      (start) => repeaterProblem(doc, { start, length: 3, count: 2 }),
    );
    expect(bad).toEqual([0, 1, 2, 12, 13, 14, 15]);
  });

  it("raises edge threads of row 2 in both extra sheds", () => {
    const warps = buildWarps(preset("Traditional"));
    const n = warps.length;
    const both = warps.flatMap((w, i) => (w.sheds.length === 2 ? [i] : []));
    expect(both).toEqual([1, 3, n - 4, n - 2]);
  });

  it.each([1, 3, 5, 7])("keeps the middle with an edge of %i", (edge) => {
    const before = preset("Flower Border");
    const after = setEdgeWidth(before, edge);
    const n = draftWidth(after);
    expect(n).toBe(draftWidth(before) + 2 * (edge - 5));
    expect(n).toBeGreaterThanOrEqual(krokbragdMinWarps(edge));
    for (let c = 0; c < n; c++) {
      const filled = after.rows.flatMap((r, i) => (r.colors[c] ? [i] : []));
      expect(filled).toEqual([getOwner("krokbragd", c, n, edge)]);
    }
    const names = (d: BandDoc, e: number) =>
      buildWarps({ ...d, repeaters: [] })
        .slice(e, draftWidth(d) - (e - 1))
        .map((w) => w.color?.name);
    expect(names(after, edge)).toEqual(names(before, 5));
  });

  it("grows and shrinks in whole groups", () => {
    const doc = blankDoc("krokbragd");
    const n = draftWidth(doc);
    expect(draftWidth(setDraftWidth(doc, n + 1))).toBe(n + 3);
    expect(draftWidth(setDraftWidth(doc, n - 1))).toBe(n - 3);
    expect(draftWidth(setDraftWidth(doc, 2))).toBe(9);
  });
});

describe("working on a stretch of threads", () => {
  const names = (doc: BandDoc) => threadColors(doc).map((c) => c?.name ?? "-");
  const flowers = preset("Adjacent Flowers");

  it("keeps changes even where an odd one would do damage", () => {
    // The repeat covers threads 6 to 19
    const [r] = flowers.repeaters;
    const last = r.start + r.length;
    expect(blockRange(flowers, { start: 1, end: 2 })).toEqual({
      start: 1,
      end: 2,
    });
    expect(blockRange(flowers, { start: 8, end: 9 })).toEqual({
      start: 8,
      end: 10,
    });
    expect(blockRange(flowers, { start: last - 1, end: last })).toEqual({
      start: last - 2,
      end: last,
    });
    const word = letteringDoc("", "Maja");
    const cut = blockRange(word, { start: 9, end: 10 });
    expect(cut).toEqual({ start: 9, end: 11 });
  });

  it("copies the repeats inside the threads it duplicates", () => {
    // The repeat covers threads 6 to 19, woven twice
    const [r] = flowers.repeaters;
    const end = r.start + r.length;
    const all = duplicateThreads(flowers, { start: r.start - 2, end: end + 2 });
    expect(all.repeaters).toEqual([r, { ...r, start: r.start + r.length + 4 }]);
    expect(summarize(all).total).toBe(summarize(flowers).total + 14 * 2 + 4);
    // First, middle or last inside the repeat: the copy stays inside
    for (const start of [r.start, r.start + 4, end - 2]) {
      const next = duplicateThreads(flowers, { start, end: start + 2 });
      expect(next.repeaters).toEqual([{ ...r, length: r.length + 2 }]);
      expect(summarize(next).total).toBe(summarize(flowers).total + 4);
    }
  });

  it("brings both plain edges back in one color", () => {
    let doc = blankDoc("krokbragd");
    const n = draftWidth(doc);
    const [navy, cream] = [ALL_COLORS[0], ALL_COLORS[1]];
    const at = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, i) => ({
        row: getOwner("krokbragd", from + i, n, doc.edge),
        col: from + i,
      }));
    doc = paintCells(doc, at(0, n), navy);
    doc = paintCells(doc, at(doc.edge, n - doc.edge + 1), cream);
    const back = setEdgeWidth(setEdgeWidth(doc, 1), doc.edge);
    expect(names(back)).toEqual(names(doc));
  });

  it.each(Array.from({ length: 20 }, (_, i) => i + 5))(
    "fills a center of %i pairs with letters that weave",
    (pairs) => {
      const [a, b, c] = ALL_COLORS;
      const threads = [
        ...[a, a, a, a],
        ...Array.from({ length: pairs }, () => [b, c]).flat(),
        ...[a, a, a, a, a],
      ];
      const doc: BandDoc = {
        ...blankDoc("basic"),
        rows: ["H", "U"].map((label, r) => ({
          label,
          colors: threads.map((x, i) => (i % 2 === r ? x : null)),
        })),
      };
      for (const font of FONTS) {
        const { glyphs, height } = ALPHABETS[font];
        if (pairs < height) {
          expect(wordSection(doc, "A", font)).toHaveProperty("error");
          continue;
        }
        const moved = new Set<number>();
        const bad: string[] = [];
        for (const l of Object.keys(glyphs).flatMap((x) => [x, `${x}E`])) {
          const result = wordSection(doc, `${l}A${l}`, font);
          if (!("section" in result)) throw new Error(result.error);
          const { section } = result;
          for (const t of section.flips.flat()) moved.add(t);
          const lengthwise = {
            threads: threads.length,
            sections: [plainSection(8), section, plainSection(8)],
          };
          if (findIssues(buildWeave({ ...doc, lengthwise })).length)
            bad.push(l);
        }
        expect({ font, bad }).toEqual({ font, bad: [] });
        // No stripes left over to touch the letters
        expect(moved.size).toBe(2 * pairs);
      }
    },
  );

  it("leaves no joining row beside words that can be spelled without one", () => {
    const base = letteringDoc();
    const bar = "01110";
    for (const word of "INKLE LOVE JOY REX LUNA EMMA LIAM BELLA HARRIET SAM TOM ELI DAD ANNA".split(
      " ",
    )) {
      const result = wordSection(base, word);
      if (!("section" in result)) throw new Error(result.error);
      const { flips } = result.section;
      // Read the rows back as five blocks of three pairs, heddled on top or not
      const rows = flips.map((f, p) =>
        [0, 1, 2, 3, 4]
          .map((b) => ((p % 2 === 0) !== f.includes(4 + 6 * b) ? 1 : 0))
          .join(""),
      );
      const first = rows.findIndex((r) => r !== "11111" && r !== "00000");
      expect(rows[first] === bar && !/^[OCGQ]/.test(word)).toBe(false);
      expect(flips.length % 2).toBe(0);
      expect(findIssues(buildWeave(letteringDoc("", word)))).toEqual([]);
    }
  });

  it("redraws words and diamonds when threads change under them", () => {
    const before = letteringDoc("", "Maja");
    const next = duplicateThreads(before, { start: 8, end: 12 });
    const after = redrawParts(next, before);
    const fresh = wordSection(next, "Maja");
    if (!("section" in fresh)) throw new Error(fresh.error);
    expect(after.lengthwise?.sections[1].flips).toEqual(fresh.section.flips);
    expect(after.lengthwise?.sections[1].id).toBe(
      before.lengthwise?.sections[1].id,
    );
    expect(findIssues(buildWeave(after))).toEqual([]);
    // A part changed by hand is left alone
    const plan = before.lengthwise;
    if (!plan) throw new Error("no plan");
    const byHand: BandDoc = {
      ...before,
      lengthwise: {
        ...plan,
        sections: plan.sections.map((s, i) =>
          i === 1 ? { ...s, flips: s.flips.with(0, [6, 7]) } : s,
        ),
      },
    };
    const moved = duplicateThreads(byHand, { start: 8, end: 12 });
    expect(redrawParts(moved, byHand)).toBe(moved);
  });

  it("carries a hand-changed motif through copied and repeated threads", () => {
    const base = letteringDoc("", "Anna");
    const plan = base.lengthwise;
    if (!plan) throw new Error("no plan");
    const word = plan.sections[1];
    const doc: BandDoc = {
      ...base,
      lengthwise: {
        ...plan,
        sections: plan.sections.with(1, {
          ...word,
          flips: word.flips.with(0, word.flips[0].length ? [] : [6, 7]),
        }),
      },
    };
    // Which threads stand up, by the draft column each came from
    const alike = (next: BandDoc, copy: number, of: number, size: number) => {
      const plans = liftPlan(buildWeave(next));
      for (const up of plans)
        expect(up.slice(copy, copy + size)).toEqual(up.slice(of, of + size));
    };
    const twice = duplicateThreads(doc, { start: 8, end: 10 });
    alike(twice, 10, 8, 2);
    const repeated = { ...doc, repeaters: [{ start: 8, length: 4, count: 3 }] };
    const next = reconcile(repeated, doc);
    alike(next, 12, 8, 4);
    alike(next, 16, 8, 4);
    // Taking the repeat away again leaves the chart as it was
    const back = reconcile({ ...next, repeaters: [] }, next);
    expect(back.lengthwise?.sections[1].flips.map((f) => [...f])).toEqual(
      doc.lengthwise?.sections[1].flips,
    );
  });

  it("closes up again after threads are inserted into a motif", () => {
    const base = letteringDoc("", "Emma");
    const plan = base.lengthwise;
    if (!plan) throw new Error("no plan");
    const colors = threadColors(base);
    const insert = (from: BandDoc) => {
      // Two threads mid-band, then painted to carry on the stripes
      const step = (next: BandDoc, last: BandDoc) =>
        redrawParts(reconcile(next, last), last);
      let doc = step(spliceThreads(from, 20, 0, [null, null]), from);
      for (const col of [20, 21])
        doc = step(paintCells(doc, [{ row: col % 2, col }], colors[col]), doc);
      return doc;
    };
    const diamond = diamondSection(base);
    const whole = insert({
      ...base,
      lengthwise: { ...plan, sections: [...plan.sections, diamond] },
    });
    expect(whole.lengthwise?.sections.at(-1)?.flips).toEqual(
      diamondSection(whole).flips,
    );
    // Changed by hand, the word is not redrawn, but it has no slit either
    const word = plan.sections[1];
    const first = word.flips.findIndex((f) => f.length);
    const byHand = insert({
      ...base,
      lengthwise: {
        ...plan,
        sections: plan.sections.with(1, {
          ...word,
          flips: word.flips.with(first, word.flips[first].slice(2)),
        }),
      },
    });
    for (const up of liftPlan(buildWeave(byHand)))
      expect(up.slice(20, 22)).toEqual(up.slice(18, 20));
  });

  it("keeps a diamond inside the two-color center", () => {
    for (const doc of [letteringDoc(), widenEdges(letteringDoc())]) {
      const { flips, picks } = diamondSection(doc);
      const warps = buildWarps(doc);
      const names = flips.flat().map((t) => warps[t].color?.name);
      expect(new Set(names)).toEqual(new Set(["Cardinal Red"]));
      expect(picks).toBe(diamondSection(letteringDoc()).picks);
    }
  });

  it("keeps a rounded krokbragd range inside its repeat", () => {
    const doc = {
      ...setDraftWidth(blankDoc("krokbragd"), 60),
      repeaters: [{ start: 11, length: 9, count: 2 }],
    };
    expect(blockRange(doc, { start: 16, end: 20 })).toEqual({
      start: 14,
      end: 20,
    });
  });

  it("adds at most one joining row to a word", () => {
    const base = letteringDoc();
    for (const word of ["INKLE", "LOVE", "L", "E", "TOM", "ROSE", "MAJA"]) {
      const result = wordSection(base, word);
      if (!("section" in result)) throw new Error(result.error);
      // Letters, a gap after each, and up to three rows to line up
      const { picks } = result.section;
      expect(picks % 2).toBe(0);
      expect(findIssues(buildWeave(letteringDoc("", word)))).toEqual([]);
    }
  });

  it("never paints a square that holds no thread", () => {
    const [red] = ALL_COLORS;
    expect(paintCells(flowers, [{ row: 1, col: 0 }], red)).toBe(flowers);
    expect(paintCells(flowers, [{ row: 0, col: 0 }], red)).not.toBe(flowers);
  });

  it("widens both edges and keeps the middle in its rows", () => {
    const next = widenEdges(flowers);
    const before = names(flowers);
    expect(names(next)).toEqual([
      ...before.slice(0, 2),
      ...before,
      ...before.slice(-2),
    ]);
    expect(summarize(next).total).toBe(summarize(flowers).total + 4);
    const half = { ...flowers, useMirror: true };
    expect(summarize(widenEdges(half)).total).toBe(summarize(half).total + 4);
  });

  it("puts threads in the middle and moves the rest along", () => {
    const [red, white] = ALL_COLORS;
    const next = spliceThreads(flowers, 3, 0, [red, white]);
    expect(names(next)).toEqual(
      names(flowers).toSpliced(3, 0, red.name, white.name),
    );
    // Still one thread per column, alternating rows
    next.rows[0].colors.forEach((_, i) => {
      expect(next.rows[(i + 1) % 2].colors[i]).toBeNull();
    });
    expect(next.repeaters[0]).toEqual({
      ...flowers.repeaters[0],
      start: flowers.repeaters[0].start + 2,
    });
  });

  it("stretches, trims and drops repeats", () => {
    const r = flowers.repeaters[0];
    const inside = spliceThreads(flowers, r.start + 2, 0, [null, null]);
    expect(inside.repeaters[0].length).toBe(r.length + 2);
    const cut = spliceThreads(flowers, r.start - 2, 4, []);
    expect(cut.repeaters[0]).toEqual({
      ...r,
      start: r.start - 2,
      length: r.length - 2,
    });
    expect(spliceThreads(flowers, r.start, r.length, []).repeaters).toEqual([]);
    const tail = spliceThreads(flowers, r.start + r.length - 2, 4, []);
    expect(tail.repeaters[0]).toEqual({ ...r, length: r.length - 2 });
  });

  it("never leaves too few threads", () => {
    expect(spliceThreads(flowers, 0, draftWidth(flowers), [])).toBe(flowers);
  });

  it("keeps krokbragd threads in their sheds", () => {
    const doc = preset("Traditional");
    const block = blockRange(doc, { start: 10, end: 14 });
    expect(block).toEqual({ start: 10, end: 16 });
    const next = spliceThreads(doc, 10, 6, []);
    expect(draftWidth(next)).toBe(draftWidth(doc) - 6);
    expect(names(next)).toEqual(names(doc).toSpliced(10, 6));
    expect(blockRange(doc, { start: 0, end: 3 })).toBeNull();
    expect(
      blockRange(doc, { start: draftWidth(doc) - 5, end: draftWidth(doc) }),
    ).toEqual({ start: draftWidth(doc) - 7, end: draftWidth(doc) - 4 });
  });

  it("makes repeats even", () => {
    const n = draftWidth(flowers);
    const even = (start: number, end: number) =>
      blockRange(flowers, { start, end }, true);
    expect(even(3, 6)).toEqual({ start: 3, end: 7 });
    expect(even(n - 3, n)).toEqual({ start: n - 4, end: n });
  });

  it("carries hand picks along with their threads", () => {
    const doc = letteringDoc();
    const pick = (d: BandDoc) =>
      buildWarps(d).map((w, i) => ({ i, color: w.color?.name }));
    const picked = (d: BandDoc) =>
      d.lengthwise?.sections.flatMap((s) =>
        s.flips.map((f) => f.map((t) => pick(d)[t].color)),
      );
    const next = spliceThreads(doc, 1, 0, [null, null]);
    expect(picked(next)).toEqual(picked(doc));
    expect(next.lengthwise?.sections[1].flips.flat()[0]).toBe(
      (doc.lengthwise?.sections[1].flips.flat()[0] ?? 0) + 2,
    );
    expect(reconcile(next, doc)).toBe(next);
  });
});

describe("saved files", () => {
  const band = json(preset("Dots and Squares").rows);

  it("reads 1.0 repeaters that used start and end", () => {
    const { doc } = parsePattern({
      version: "1.0",
      band,
      repeaters: [{ start: 3, end: 7, count: 3 }],
    });
    expect(doc.repeaters).toEqual([{ start: 3, length: 4, count: 3 }]);
    expect(doc).toMatchObject({ mode: "basic", title: "", useMirror: false });
  });

  it("does not inherit anything when optional fields are missing", () => {
    expect(parsePattern({ version: "1.1", band }).doc).toEqual({
      ...presetToDoc(presetPatterns[0]),
      title: "",
      repeaters: [],
    });
  });

  it.each(presetPatterns.map((p) => p.name))("round-trips %s", (name) => {
    const doc = preset(name);
    const back = parsePattern(json(serializePattern(doc, ALL_COLORS)));
    expect(back.doc).toEqual(json(doc));
    expect(back.colors).toHaveLength(ALL_COLORS.length);
  });

  it("round-trips sections, edge and weft", () => {
    const plain = letteringDoc("me");
    const back = parsePattern(json(serializePattern(plain, []))).doc;
    const strip = (d: BandDoc) =>
      d.lengthwise?.sections.map(({ id: _, ...s }) => s);
    expect(strip(back)).toEqual(strip(plain));
    const krok = {
      ...setEdgeWidth(preset("Traditional"), 3),
      weft: ALL_COLORS[6],
    };
    expect(parsePattern(json(serializePattern(krok, []))).doc).toEqual(
      json(krok),
    );
  });

  it.each([null, [], {}, { version: "1.1" }, { version: 1, band: [] }])(
    "refuses %j",
    (bad) => {
      expect(() => parsePattern(bad)).toThrow();
    },
  );

  it("reads old custom colors typed without a #, and says what it lost", () => {
    const { doc, notes } = parsePattern({
      version: "1.1",
      band: [
        {
          colors: [{ name: "A", hex: "336699" }, null, { name: "B", hex: "x" }],
        },
        { colors: [null, null, null] },
      ],
    });
    expect(doc.rows[0].colors[0]?.hex).toBe("#336699");
    expect(notes).toHaveLength(1);
  });

  it("survives junk inside a valid file", () => {
    const { doc } = parsePattern({
      version: "1.1",
      mode: "nope",
      band: [{ colors: [{ hex: "javascript:1" }, null] }, null],
      repeaters: [null, { start: "x", length: -3 }],
      lengthwise: {
        threads: 2,
        sections: [{ picks: 1e9, flips: { 0: ["a"] } }],
      },
    });
    expect(doc.rows.map((r) => r.colors)).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(doc.lengthwise?.sections[0].picks).toBeLessThanOrEqual(400);
  });
});

describe("sections and pick-up", () => {
  it("leaves an ordinary band endless and free of issues", () => {
    const weave = buildWeave(preset("Ladder"));
    expect(weave.endless).toBe(true);
    expect(findIssues(weave)).toEqual([]);
  });

  it.each(FONTS)("weaves every pair of %s letters", (font) => {
    const base = letteringDoc();
    const all = Object.keys(ALPHABETS[font].glyphs);
    for (const a of all)
      for (const gap of ["", " "]) {
        const word = all.map((b) => a + gap + b).join(gap);
        const result = wordSection(base, word, font);
        if (!("section" in result)) throw new Error(result.error);
        expect(result.skipped).toEqual([]);
        const lengthwise = {
          threads: 39,
          sections: [plainSection(), result.section, plainSection()],
        };
        const issues = findIssues(buildWeave({ ...base, lengthwise }));
        expect({ a, issues }).toEqual({ a, issues: [] });
      }
  });

  it.each(FONTS)("weaves %s letters that change width, and marks", (font) => {
    const { otherWidth, height } = ALPHABETS[font];
    const words = [
      ...Object.keys(otherWidth).flatMap((c) => [
        c,
        `${c}T`,
        `T${c}`,
        `${c}II`,
      ]),
      ...["...", "-- --", "'''''", ".", "Rock 'n' roll!", "Wait... what?"],
      ...[
        "Mom & Dad",
        "Est. 12/31/2026",
        "#1 Dad",
        "O\u2019Brien",
        "\u2764\ufe0f",
      ],
    ];
    for (const word of words) {
      const doc = letteringDoc("", word, font);
      expect({ word, issues: findIssues(buildWeave(doc)) }).toEqual({
        word,
        issues: [],
      });
      expect(doc.lengthwise?.sections[1].word).toBe(word);
      const back = parsePattern(json(serializePattern(doc, []))).doc;
      expect(back.lengthwise?.sections[1].font).toBe(
        font === "block" ? undefined : font,
      );
    }
    for (let pairs = height; pairs < 25; pairs++) {
      const spare = ALPHABETS[font].spare[pairs % height];
      expect(spare).toHaveLength(pairs % height);
    }
  });

  it("draws a clean, symmetrical diamond on any warp", () => {
    for (let n = 9; n < 60; n++) {
      const base = setDraftWidth(blankDoc("basic"), n);
      const s = diamondSection(base);
      const doc = {
        ...base,
        lengthwise: { threads: n, sections: [{ ...s, times: 2 }] },
      };
      expect(s.flips.flat().every((t) => t % 2 === 0)).toBe(true);
      expect(
        findIssues(buildWeave(doc)).filter((i) => i.kind === "float"),
      ).toEqual([]);
      if (n % 2)
        for (const f of s.flips)
          expect(f.map((t) => n - 1 - t).sort()).toEqual([...f].sort());
    }
  });

  it("explains itself when a warp cannot carry letters", () => {
    expect(wordSection(preset("Triple Stripes"), "HI")).toHaveProperty("error");
    const odd = wordSection(letteringDoc(), "Zoë%");
    expect(odd).toMatchObject({ skipped: ["%"], section: { name: "ZOE" } });
  });

  it("reports picks that share a shed", () => {
    const base = letteringDoc();
    const section = plainSection(4);
    section.flips[1] = Array.from({ length: 37 }, (_, i) => i + 1);
    const issues = findIssues(
      buildWeave({ ...base, lengthwise: { threads: 39, sections: [section] } }),
    );
    expect(issues.some((i) => i.kind === "shed")).toBe(true);
  });

  it("keeps picks on their own threads when the warp changes", () => {
    const base = letteringDoc();
    const flips = (d: BandDoc) => d.lengthwise?.sections[1].flips;
    const wide = reconcile(setDraftWidth(base, 43), base);
    expect(wide.lengthwise?.threads).toBe(43);
    expect(flips(wide)).toEqual(flips(base));
    expect(flips(reconcile(setDraftWidth(wide, 39), wide))).toEqual(
      flips(base),
    );
    const mirrored = reconcile({ ...base, useMirror: true }, base);
    expect(flips(mirrored)).toEqual(flips(base));
    expect(
      flips(reconcile({ ...mirrored, useMirror: false }, mirrored)),
    ).toEqual(flips(base));
    // A repeat added before the word pushes it along by two threads
    const repeated = reconcile(
      { ...base, repeaters: [{ start: 0, length: 2, count: 2 }] },
      base,
    );
    expect(flips(repeated)).toEqual(
      flips(base)?.map((f) => f.map((t) => t + 2)),
    );
  });

  it("leaves out stacked repeats that would freeze the app", () => {
    const doc = {
      ...blankDoc("basic"),
      repeaters: [2, 4, 6].map((length) => ({ start: 0, length, count: 30 })),
    };
    expect(buildWarps(doc).length).toBeLessThanOrEqual(2000);
    expect(doc.repeaters.map((r) => repeaterProblem(doc, r) !== null)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("reopens the widest band it can write out", () => {
    const doc = {
      ...setDraftWidth(blankDoc("basic"), 20),
      repeaters: [{ start: 0, length: 20, count: 60 }],
      useMirror: true,
    };
    const out = writeOutMirror(doc);
    expect(draftWidth(out)).toBe(2399);
    expect(() => parsePattern(json(serializePattern(out, [])))).not.toThrow();
  });
});

describe("surface", () => {
  it("matches the plain-weave hexagon", () => {
    const surface = buildSurface(buildWeave(preset("Ladder")));
    const float = surface.floats(0, 1).find((f) => f.warp === 2 && f.y0 > -1);
    expect([float?.x0, float?.x1]).toEqual([1, 2]);
    expect((float?.y1 ?? 0) - (float?.y0 ?? 0)).toBeCloseTo(2.5);
  });

  it.each(["Ladder", "Traditional", "Circles and Ovals"])(
    "covers %s with thread, apart from the scalloped edge",
    (name) => {
      const surface = buildSurface(buildWeave(preset(name)));
      for (let y = 0.1; y < surface.length; y += 0.4)
        for (let x = 0.55; x < surface.width - 0.55; x += 0.3)
          expect(surface.threadAt(x, y)).not.toBeNull();
    },
  );
});

describe("library", () => {
  it("has unique slugs that resolve", () => {
    const slugs = presetPatterns.map((p) => slugify(p.name));
    expect(new Set(slugs).size).toBe(presetPatterns.length);
    for (const s of slugs) expect(findPreset(s)).toBeTruthy();
  });

  it("links a source for every credit", () => {
    for (const p of presetPatterns) {
      if (p.credit) expect(p.sourceUrl).toMatch(/^https?:/);
      if (p.creditTitle) expect(p.credit).toContain(p.creditTitle);
    }
  });

  it("has no two identical bands", () => {
    const key = (p: (typeof presetPatterns)[number]) =>
      buildWarps(presetToDoc(p))
        .map((w) => w.color?.hex)
        .join();
    expect(new Set(presetPatterns.map(key)).size).toBe(presetPatterns.length);
  });
});
