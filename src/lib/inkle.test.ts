import { describe, expect, it } from "vitest";
import { ALL_COLORS, presetPatterns } from "@/assets/presets";
import { getKrokbragdOwner } from "@/lib/defaults";
import {
  colorFamilies,
  groupNonOverlappingRepeaters,
  mirrorData,
  repeat,
} from "@/lib/inkle";
import type { Repeater } from "@/types/inkle";

/** Straightforward recursive expansion, used as an oracle for repeat(). */
function expandNested(
  start: number,
  end: number,
  repeaters: Repeater[],
): number[] {
  const inside = repeaters.filter(
    (r) => r.start >= start && r.start + r.length <= end,
  );
  const outermost = inside.filter(
    (r) =>
      !inside.some(
        (o) =>
          o !== r &&
          o.start <= r.start &&
          o.start + o.length >= r.start + r.length,
      ),
  );
  const out: number[] = [];
  let i = start;
  while (i < end) {
    const r = outermost.find((o) => o.start === i);
    if (!r) {
      out.push(i++);
      continue;
    }
    const inner = expandNested(
      r.start,
      r.start + r.length,
      inside.filter((o) => o !== r),
    );
    for (let c = 0; c < r.count; c++) out.push(...inner);
    i = r.start + r.length;
  }
  return out;
}

describe("repeat", () => {
  const warps = Array.from({ length: 12 }, (_, i) => i);
  const run = (repeaters: Repeater[]) =>
    repeat(warps, groupNonOverlappingRepeaters(repeaters));

  it("returns the draft unchanged without repeaters", () => {
    expect(run([])).toEqual(warps);
  });

  it.each<[string, Repeater[]]>([
    ["one", [{ start: 2, length: 2, count: 3 }]],
    [
      "two side by side",
      [
        { start: 0, length: 2, count: 2 },
        { start: 4, length: 2, count: 3 },
      ],
    ],
    [
      "nested",
      [
        { start: 4, length: 2, count: 3 },
        { start: 2, length: 6, count: 2 },
      ],
    ],
    [
      "two nested in one",
      [
        { start: 2, length: 2, count: 2 },
        { start: 6, length: 2, count: 3 },
        { start: 0, length: 10, count: 2 },
      ],
    ],
    [
      "three levels deep",
      [
        { start: 4, length: 2, count: 2 },
        { start: 2, length: 6, count: 2 },
        { start: 0, length: 10, count: 2 },
      ],
    ],
  ])("expands %s", (_, repeaters) => {
    expect(run(repeaters)).toEqual(expandNested(0, warps.length, repeaters));
  });
});

describe("mirrorData", () => {
  it("reflects around the last warp without doubling it", () => {
    const c = (name: string) => ({ name, hex: "#000000", owned: true });
    const [a, b] = [c("a"), c("b")];
    const [row] = mirrorData([{ label: "H", colors: [a, null, b] }]);
    expect(row.colors).toEqual([a, null, b, null, a]);
  });
});

describe.each(presetPatterns)("preset: $name", (preset) => {
  const rowCount = preset.mode === "krokbragd" ? 3 : 2;

  it("threads every warp through exactly one row, in the right place", () => {
    const groups = groupNonOverlappingRepeaters(preset.repeaters);
    const rows = preset.band.map((r) => repeat(r.colors, groups));
    expect(rows).toHaveLength(rowCount);
    const warps = rows[0].length;
    for (let col = 0; col < warps; col++) {
      const filled = rows.flatMap((r, i) => (r[col] ? [i] : []));
      const owner =
        preset.mode === "krokbragd" ? getKrokbragdOwner(col, warps) : col % 2;
      expect(filled, `warp ${col + 1}`).toEqual([owner]);
    }
  });

  it("has repeaters that fit the draft and keep the rows alternating", () => {
    for (const r of preset.repeaters) {
      expect(r.length % rowCount).toBe(0);
      expect(r.start + r.length).toBeLessThanOrEqual(
        preset.band[0].colors.length,
      );
    }
  });
});

describe("everyday color names", () => {
  it.each([
    ["Goldenrod", "yellow"],
    ["Maize", "yellow"],
    ["Golden Yellow", "yellow"],
    ["French Rose", "pink"],
    ["Orchid Pink", "pink"],
    ["Cardinal Red", "red"],
    ["Burgundy", "red"],
    ["Pumpkin", "orange"],
    ["Fudge Brown", "brown"],
    ["Navy Blue", "blue"],
    ["Peacock", "teal"],
    ["Myrtle Green", "green"],
    ["Purple", "purple"],
    ["Cream", "white"],
    ["Black", "black"],
    ["Stone", "gray"],
  ])("finds %s under %s", (name, family) => {
    const color = ALL_COLORS.find((c) => c.name === name);
    expect(colorFamilies(color?.hex ?? "#123456")).toContain(family);
  });
});
