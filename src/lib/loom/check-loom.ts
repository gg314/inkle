// Shared by the tests, which run side by side, one pattern each
import { describe, expect, it } from "vitest";
import { findPreset } from "@/assets/presets";
import { presetToDoc } from "@/lib/document";
import {
  buildPath,
  FELL,
  OPEN_ROUTE,
  PEG_LENGTH,
  PEG_RADIUS,
  PEGS,
  TENSION_RADIUS,
} from "@/lib/loom/geometry";
import { HEDDLE_POINTS } from "@/lib/loom/heddles";
import { mix } from "@/lib/loom/maths";
import { Loom, SHUTTLE } from "@/lib/loom/pose";
import { buildScript, CHANGE, PASS } from "@/lib/loom/script";
import { buildWeave } from "@/lib/weave";
import type { PresetPattern } from "@/types/inkle";

export const loomFor = (slug: string) =>
  new Loom(
    buildScript(buildWeave(presetToDoc(findPreset(slug) as PresetPattern))),
  );

/** Runs through the animation at even steps. */
function moments(loom: Loom, count: number) {
  return Array.from(
    { length: count + 1 },
    (_, i) => (i / count) * loom.script.duration,
  );
}

export const checkLoom = (slug: string, loom = loomFor(slug)) =>
  describe(`${slug} on the loom`, () => {
    const { script, rings } = loom;

    it("never has yarn inside a peg", () => {
      const worst = { depth: 0, peg: "", t: 0, thread: 0 };
      for (const t of moments(loom, 160)) {
        const { warp, tension } = loom.at(t);
        for (const [peg, [x, y]] of Object.entries(PEGS)) {
          const [px, r] =
            peg === "tension" ? [tension, TENSION_RADIUS] : [x, PEG_RADIUS];
          for (let o = 0; o < warp.length; o += 4) {
            if (warp[o + 2] > PEG_LENGTH || Math.abs(warp[o] - px) > r)
              continue;
            const depth = r - Math.hypot(warp[o] - px, warp[o + 1] - y);
            if (depth > worst.depth)
              Object.assign(worst, {
                depth,
                peg,
                t,
                thread: Math.floor(o / 4 / rings),
              });
          }
        }
      }
      expect(worst.depth, JSON.stringify(worst)).toBeLessThan(0.05);
    });

    it("slips each heddle over the tip of the peg, not through it", () => {
      const [x, y] = PEGS.heddle;
      const worst = { depth: 0, f: 0, heddle: 0 };
      const { fold } = script;
      const some = [0, 1, 2, fold.length >> 1, fold.length - 1];
      for (const h of new Set(some.filter((h) => fold[h])))
        for (let k = 0; k <= 80; k++) {
          const f = k / 80;
          const { heddles } = loom.at(mix(fold[h].start, fold[h].end, f));
          const from = h * HEDDLE_POINTS * 4;
          for (let o = from; o < from + HEDDLE_POINTS * 4 - 4; o += 4)
            for (const u of [0, 0.25, 0.5, 0.75]) {
              const [px, py, pz] = [0, 1, 2].map((c) =>
                mix(heddles[o + c], heddles[o + 4 + c], u),
              );
              if (pz > PEG_LENGTH) continue;
              const depth = PEG_RADIUS - Math.hypot(px - x, py - y);
              if (depth > worst.depth)
                Object.assign(worst, { depth, f, heddle: h });
            }
        }
      expect(worst.depth, JSON.stringify(worst)).toBeLessThan(0.1);
    });

    it("leads the shuttle's yarn past every peg", () => {
      let worst = PEG_RADIUS;
      const from = script.picks[0].start;
      for (let k = 0; k <= 300; k++) {
        const t = mix(from, script.duration, k / 300);
        const { weft, tension } = loom.at(t);
        for (let o = 0; o < weft.length; o += 4) {
          if (weft[o + 2] > PEG_LENGTH || weft[o + 2] < 0) continue;
          for (const [peg, [x, y]] of Object.entries(PEGS)) {
            const slides = peg === "tension";
            const r = slides ? TENSION_RADIUS : PEG_RADIUS;
            const d = Math.hypot(
              weft[o] - (slides ? tension : x),
              weft[o + 1] - y,
            );
            worst = Math.min(worst, d - r);
          }
        }
      }
      expect(worst).toBeGreaterThan(-0.05);
    });

    it("moves without jumps", () => {
      // Where each thread is at even distances along itself
      const COUNT = 100;
      const apart = buildPath(OPEN_ROUTE).length / (COUNT + 1);
      const read = (t: number) => {
        const { warp } = loom.at(t);
        const out: number[] = [];
        for (let i = 0; i < script.threads; i += 3) {
          let j = 0;
          const row = i * rings * 4;
          for (let k = 1; k <= COUNT; k++) {
            const m = k * apart;
            while (j < rings - 2 && warp[row + 4 * (j + 1) + 3] < m) j++;
            const [a, b] = [row + 4 * j, row + 4 * j + 4];
            const u = Math.min(
              1,
              Math.max(0, (m - warp[a + 3]) / (warp[b + 3] - warp[a + 3] || 1)),
            );
            for (let k = 0; k < 3; k++)
              out.push(warp[a + k] + (warp[b + k] - warp[a + k]) * u);
          }
        }
        return out;
      };
      const step = 1 / 240;
      const worst = { jump: 0, t: 0, kind: "", thread: 0, m: 0 };
      // Around every start and end, which is where things could snap
      const edges = script.steps.flatMap((s) => [
        s.start,
        s.start + (s.end - s.start) * 0.5,
        s.start + (s.end - s.start) * 0.24,
      ]);
      const chosen = edges.filter(
        (_, i) => i % Math.ceil(edges.length / 260) === 0,
      );
      for (const t of chosen) {
        const kind = script.steps.findLast((s) => s.start <= t)?.kind ?? "";
        // Quick winding covers a lot of ground in a moment
        if (["wind", "rest", "tie"].includes(kind)) continue;
        const [a, b] = [read(t - step), read(t + step)];
        for (let i = 0; i < a.length; i += 3) {
          const jump = Math.hypot(
            a[i] - b[i],
            a[i + 1] - b[i + 1],
            a[i + 2] - b[i + 2],
          );
          if (jump > worst.jump)
            Object.assign(worst, {
              jump,
              t,
              kind,
              thread: 3 * Math.floor(i / 3 / COUNT),
              m: apart * (1 + ((i / 3) % COUNT)),
            });
        }
      }
      expect(worst.jump, JSON.stringify(worst)).toBeLessThan(0.6);
    });

    it("keeps the warp calm once the threads have changed", () => {
      const worst = { near: 0, far: 0, turn: 0, p: 0, u: 0 };
      for (const p of [1, 6, 7, script.picks.length - 1]) {
        const { start, end } = script.picks[p];
        const at = (u: number) => loom.at(start + (end - start) * u);
        const before = at(CHANGE).warp.slice();
        for (let u = CHANGE; u < 1; u += 0.02) {
          const { warp, weft } = at(u);
          // Points along the yarn shift as a row goes in, so compare heights
          for (let i = 0; i < script.threads; i++) {
            const row = i * rings * 4;
            const height = (a: Float32Array, x: number) => {
              let o = row;
              while (a[o + 4] < x) o += 4;
              const k = (x - a[o]) / (a[o + 4] - a[o] || 1);
              return a[o + 1] + (a[o + 5] - a[o + 1]) * k;
            };
            // Before the heddles it gives way to the shuttle, and no more
            const moved = (x: number) =>
              Math.abs(height(warp, x) - height(before, x));
            const near = Math.max(moved(19), moved(21.5));
            if (near > worst.near) Object.assign(worst, { near, p, u });
            if (script.heddleOf[i] < 0)
              worst.far = Math.max(worst.far, moved(32), moved(40));
          }
          // The yarn never doubles back on its way to the shuttle
          const points: number[][] = [];
          for (let o = 0; o < weft.length; o += 4) {
            const q = [...weft.subarray(o, o + 3)];
            const b = points.at(-1);
            if (!b || Math.hypot(...q.map((v, c) => v - b[c])) > 0.1)
              points.push(q);
          }
          for (let k = points.length - 12; k < points.length - 1; k++) {
            const [a, b, c] = points.slice(k - 1, k + 2);
            const [v, w] = [
              b.map((x, i) => x - a[i]),
              c.map((x, i) => x - b[i]),
            ];
            const cos =
              v.reduce((n, x, i) => n + x * w[i], 0) /
              Math.hypot(...v) /
              Math.hypot(...w);
            const turn =
              (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
            worst.turn = Math.max(worst.turn, turn);
          }
        }
      }
      const seen = JSON.stringify(worst);
      expect(worst.near, seen).toBeLessThan(0.6);
      expect(worst.far, seen).toBeLessThan(0.01);
      expect(worst.turn, seen).toBeLessThan(120);
    });

    it("passes the shuttle between the two layers", () => {
      for (let p = 0; p < 12; p++) {
        const { start, end } = script.picks[p];
        const t = start + (end - start) * ((PASS[0] + PASS[1]) / 2);
        const { warp, shuttle } = loom.at(t);
        const reach = SHUTTLE.length / 2 - 0.5;
        const c = Math.cos(shuttle.angle);
        const s = Math.sin(shuttle.angle);
        for (let i = 0; i < script.threads; i++) {
          for (let j = 0; j < rings; j++) {
            const o = 4 * (i * rings + j);
            const [dx, dy] = [warp[o] - shuttle.x, warp[o + 1] - shuttle.y];
            const along = dx * c + dy * s;
            const above = dy * c - dx * s;
            if (Math.abs(warp[o + 2] - shuttle.z) > reach) continue;
            if (Math.abs(along) > SHUTTLE.width / 2 - 0.2) continue;
            // The rest of the warp is well below
            if (Math.abs(above) > 3 || warp[o + 3] > 60) continue;
            const side = script.over[p][i];
            expect(above * side, `row ${p}, thread ${i}`).toBeGreaterThan(
              SHUTTLE.thick / 2 - 0.1,
            );
          }
        }
      }
    });

    it("shows each row's own threads on top of the cloth", () => {
      const { warp } = loom.at(script.woven.end);
      const at = (thread: number, m: number) => {
        let o = 4 * thread * rings;
        while (warp[o + 7] < m) o += 4;
        const u = (m - warp[o + 3]) / (warp[o + 7] - warp[o + 3] || 1);
        return [0, 1].map(
          (k) => warp[o + k] + (warp[o + 4 + k] - warp[o + k]) * u,
        );
      };
      for (let p = 2; p < 11; p++) {
        const m = FELL + p * script.row;
        const heights = Array.from({ length: script.threads }, (_, i) => {
          const [x, y] = at(i, m);
          // Straight out from the cloth, which leans back about 25 degrees
          return y * Math.cos(0.45) - x * Math.sin(0.45);
        });
        const up = heights.filter((_, i) => script.over[p][i] > 0);
        const down = heights.filter((_, i) => script.over[p][i] < 0);
        expect(Math.min(...up)).toBeGreaterThan(Math.max(...down));
      }
    });
  });
