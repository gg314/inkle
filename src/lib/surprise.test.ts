import { describe, expect, it } from "vitest";
import { ALL_COLORS } from "@/assets/presets";
import { surpriseRows } from "@/lib/surprise";

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe("surprise bands", () => {
  it.each([0, 1, 2, 60])("works with %i colors to choose from", (count) => {
    const mine = count ? ALL_COLORS.slice(0, count) : ALL_COLORS;
    for (let seed = 1; seed < 80; seed++) {
      const [h, u] = surpriseRows(mine, seeded(seed));
      const threads = h.colors.map((c, i) => c ?? u.colors[i]);
      expect(threads.every(Boolean)).toBe(true);
      // Heddled at both edges, and the same from either side
      expect(threads.length % 4).toBe(1);
      expect(threads.map((c) => c?.name)).toEqual(
        threads.map((c) => c?.name).reverse(),
      );
      if (count > 1)
        expect(new Set(threads.map((c) => c?.hex)).size).toBeGreaterThan(1);
    }
  });
});
