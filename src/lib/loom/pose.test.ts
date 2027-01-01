import { expect, it } from "vitest";
import { checkLoom, loomFor } from "@/lib/loom/check-loom";
import { buildScript, sameMoment } from "@/lib/loom/script";

checkLoom("arrowheads");

it("gives the same picture however you got there", () => {
  const loom = loomFor("arrowheads");
  const { duration } = loom.script;
  const first = Float32Array.from(loom.at(duration * 0.7).warp);
  loom.at(duration);
  loom.at(0);
  expect(loom.at(duration * 0.7).warp).toEqual(first);
});

it("winds a few threads by themselves and the rest together", () => {
  const weave = loomFor("arrowheads").script.weave;
  const quick = buildScript(weave);
  const slow = buildScript(weave, undefined, true);
  const { together, wind, fold, hang, join, steady, threads } = quick;
  expect(together).toBeLessThan(threads);
  expect(join.start - steady).toBeLessThan(9);
  expect(hang.at(-1)?.end).toBeLessThan(12);
  // Every thread is on, with its heddle, before the ends are tied
  for (const s of [...wind.slice(together), ...fold])
    expect(s.end).toBeLessThanOrEqual(join.start);
  // Stopping at each color needs them one by one
  expect(slow.together).toBe(threads);
  const colors = slow.colors.filter((c, i, all) => i && c !== all[i - 1]);
  expect(slow.steps.filter((s) => s.kind === "tie")).toHaveLength(
    colors.length,
  );
  for (const [a, b] of [
    [quick, slow],
    [slow, quick],
  ]) {
    expect(sameMoment(a, b, 5)).toBe(5);
    expect(sameMoment(a, b, a.steady + 1)).toBe(b.steady);
    expect(sameMoment(a, b, a.duration)).toBeCloseTo(b.duration);
  }
});

it("slides the yarn along each peg instead of snapping it into place", () => {
  const loom = loomFor("arrowheads");
  const { script, rings } = loom;
  let worst = 0;
  for (let i = 0; i < script.together; i++) {
    const row = (t: number) =>
      loom.at(t).warp.slice(i * rings * 4, (i + 1) * rings * 4);
    const { start, end } = script.wind[i];
    let before = row(start);
    for (let t = start + 1 / 60; t < end; t += 1 / 60) {
      const now = row(t);
      const tip = now[now.length - 1];
      // Next to the ball the yarn is still on its way
      for (let o = 0; o < now.length && now[o + 3] < tip - 6; o += 4)
        if (before[o + 3] === now[o + 3])
          worst = Math.max(worst, Math.abs(now[o + 2] - before[o + 2]));
      before = now;
    }
  }
  expect(worst).toBeLessThan(2.5);
});
