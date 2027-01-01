import { describe, expect, it } from "vitest";
import {
  buildPath,
  distanceTo,
  EYE,
  HEDDLED_ROUTE,
  OPEN_ROUTE,
  type Path,
  PEG_LENGTH,
  PEG_RADIUS,
  PEGS,
  type PegName,
  pointAt,
  TENSION,
  TENSION_RADIUS,
  threadPitch,
  threadZ,
} from "@/lib/loom/geometry";

const heddled = buildPath(HEDDLED_ROUTE, { held: 1 });
const open = buildPath(OPEN_ROUTE);

/** Height of the front run above a peg: the part between weaver and back. */
const heightAt = (path: Path, x: number) => {
  for (let i = 1; i < path.arc.length; i++) {
    const [a, b] = [path.points[2 * i - 2], path.points[2 * i]];
    if (a <= x && b >= x) return path.points[2 * i - 1];
  }
  throw new Error("not reached");
};

describe("the path around the loom", () => {
  it.each([
    ["heddled", heddled],
    ["open", open],
    [
      "heddled, tight",
      buildPath(HEDDLED_ROUTE, { held: 1, tension: TENSION.tight }),
    ],
    ["open, loose", buildPath(OPEN_ROUTE, { tension: TENSION.loose })],
  ])("never cuts through a peg: %s", (name, path) => {
    const tension = name.includes("tight")
      ? TENSION.tight
      : name.includes("loose")
        ? TENSION.loose
        : TENSION.warping;
    for (const [peg, [px, py]] of Object.entries(PEGS)) {
      const isTension = (peg as PegName) === "tension";
      const r = isTension ? TENSION_RADIUS : PEG_RADIUS;
      const x = isTension ? tension : px;
      for (let i = 0; i < path.arc.length; i++) {
        const d = Math.hypot(
          path.points[2 * i] - x,
          path.points[2 * i + 1] - py,
        );
        expect(d, `${name} at ${peg}`).toBeGreaterThan(r - 0.02);
      }
    }
  });

  it("ends where it began, with no jumps", () => {
    for (const path of [heddled, open]) {
      const { points } = path;
      expect(points[0]).toBeCloseTo(points[points.length - 2], 3);
      expect(points[1]).toBeCloseTo(points[points.length - 1], 3);
      for (let i = 1; i < path.arc.length; i++)
        expect(path.arc[i]).toBeGreaterThan(path.arc[i - 1]);
    }
  });

  it("parts only at the top front peg", () => {
    const { topFront, heddle } = PEGS;
    expect(heightAt(heddled, topFront[0])).toBeGreaterThan(topFront[1]);
    const y = heightAt(open, topFront[0]);
    expect(y).toBeLessThan(topFront[1] - PEG_RADIUS);
    expect(y).toBeGreaterThan(heddle[1] + PEG_RADIUS);
  });

  it("holds the heddled thread above the open ones", () => {
    const gap = heightAt(heddled, EYE[0]) - heightAt(open, EYE[0]);
    expect(gap).toBeGreaterThan(1.5);
    expect(gap).toBeLessThan(3);
  });

  it("tightens as the tension peg comes forward", () => {
    const length = (tension: number) =>
      buildPath(OPEN_ROUTE, { tension }).length;
    expect(length(TENSION.tight)).toBeGreaterThan(length(TENSION.warping));
    expect(length(TENSION.warping)).toBeGreaterThan(length(TENSION.loose));
  });

  it("finds points along the way", () => {
    expect(pointAt(open, 0).x).toBeCloseTo(open.points[0]);
    expect(pointAt(open, open.length + 5).x).toBeCloseTo(pointAt(open, 5).x, 3);
    const up = pointAt(open, distanceTo(open, 30));
    expect(up.x).toBeCloseTo(30, 3);
    expect(up.ny).toBeGreaterThan(0.8);
  });

  it("keeps every thread on the pegs", () => {
    for (const n of [2, 43, 99, 400]) {
      expect(threadZ(0, n)).toBeGreaterThan(threadPitch(n) / 2);
      expect(threadZ(n - 1, n)).toBeLessThan(PEG_LENGTH);
    }
  });
});
