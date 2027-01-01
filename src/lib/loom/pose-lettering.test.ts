import { expect, it } from "vitest";
import { letteringDoc } from "@/lib/lettering";
import { checkLoom } from "@/lib/loom/check-loom";
import { Loom } from "@/lib/loom/pose";
import { buildScript } from "@/lib/loom/script";
import { buildWeave } from "@/lib/weave";

const loom = new Loom(buildScript(buildWeave(letteringDoc("", "HI"))));

it("has threads picked by hand", () => {
  expect(loom.script.weave.picks.some((p) => p.flips.length)).toBe(true);
});

checkLoom("lettering", loom);

it("picks one pair at a time, with the stick between the layers", () => {
  const { script, rings } = loom;
  const { hands, picks, over, threads } = script;
  const height = (thread: number, x: number) => {
    const { warp } = loom.pose;
    let o = 4 * thread * rings;
    while (warp[o + 4] < x) o += 4;
    const u = (x - warp[o]) / (warp[o + 4] - warp[o]);
    return warp[o + 1] + u * (warp[o + 5] - warp[o + 1]);
  };
  let rows = 0;
  hands.slice(0, 16).forEach((hand, p) => {
    if (!hand) return;
    rows++;
    expect(hand.span.end).toBeLessThan(picks[p].end);
    const heights = (t: number) => {
      loom.at(t);
      return over[p].map((_, i) => 100 * height(i, loom.pose.stick.x));
    };
    // Only the pair whose turn it is moves
    for (const { threads: pair, span } of hand.pairs) {
      const [a, b] = [heights(span.start), heights(span.end)];
      for (let i = 0; i < threads; i++)
        if (!pair.includes(i)) expect(Math.abs(a[i] - b[i])).toBeLessThan(2);
    }
    loom.at(hand.out.start);
    const { stick } = loom.pose;
    expect(stick.shown).toBe(true);
    for (let i = 0; i < threads; i++) {
      const above = (height(i, stick.x) - stick.y) * over[p][i];
      expect(above, `row ${p}, thread ${i}`).toBeGreaterThan(0.1);
    }
  });
  expect(rows).toBeGreaterThan(3);
});
