import {
  distanceTo,
  FRONT_LIFT,
  LOOSE_X,
  type Path,
  PEGS,
  pointAt,
  SHED,
  TABLE,
} from "@/lib/loom/geometry";
import { clamp, ease, mix, part } from "@/lib/loom/maths";
import type { Loom } from "@/lib/loom/pose";
import { progress } from "@/lib/loom/script";

/** A loose heddle, from its ends in the bundle around its thread and back. */
export const LIFTER_POINTS = 31;
/** Until they are needed the two sets lie on the table, here along it. */
const LOOSE_PILE = [22, 48];
/** Held up to be looked at, the loops hang from this high. */
const HELD_UP = 13;
/** How far in front of the loom, as for the other heddles. */
const PILE_Z = 19.5;

/**
 * Krokbragd's loose heddles. Each lies on the table, goes under its thread,
 * and is gathered with its set in a bundle, which is lifted to open the shed
 * and hangs over the side the rest of the time.
 */
export function layLooseHeddles(t: number, open: Path, loom: Loom) {
  const { script, pose, lift, shed } = loom;
  const { lifters, raise, drape, threads, z: across, wovenZ } = script;
  if (!lifters.length) return;
  const n = 2 * threads;
  const wide = across[threads - 1] - across[0];
  const HALF = (LIFTER_POINTS - 1) / 2;
  const TAIL = 3;
  const sets = LOOSE_X.map((x, set) => {
    const s = distanceTo(open, x);
    const p = pointAt(open, s);
    const y = p.y - loom.droop(s);
    const tent = SHED * shed.tentAt(open, s);
    const front = FRONT_LIFT * shed.tentAt(open, s, LOOSE_X[0]);
    const offset = (i: number) => (lift[i] * tent + lift[n + i] * front) * p.ny;
    const rise = shed.riseAt(s) * p.ny;
    // Draped loops lie over whatever is highest there
    let top = rise;
    let hand = 0;
    for (let i = 0; i < threads; i++) {
      top = Math.max(top, offset(i));
      const { sheds } = script.weave.warps[i];
      if (sheds.length === 1 && sheds[0] === set + 1)
        hand = Math.max(hand, set ? lift[i] / 0.9 : lift[n + i]);
    }
    const last = loom.widths[loom.widths.length - 1];
    const eye = shed.eye.s + pose.shift;
    const narrow =
      set || s > shed.eye.s
        ? 0
        : last[1] * clamp((eye - s - pose.shift) / (eye - last[0]));
    const down = progress(t, drape[set]);
    const raised = Math.max(clamp(hand), 1 - ease(part(down, 0.4, 1)));
    const edge = mix(across[threads - 1], wovenZ[threads - 1], narrow);
    const mid = (across[0] + across[threads - 1]) / 2;
    // Held above its threads, but the back one stays below the upper warp
    const up = y + Math.max(rise, hand * (set ? 0.9 * tent : front) * p.ny);
    const held = set
      ? Math.min(up + 3 + wide * 0.4, PEGS.topRear[1] + 0.2)
      : up + 3.5 + wide * 0.45;
    const swing = Math.sin(Math.PI * raised);
    const knot = [
      x + (set ? 0 : -1.4) * raised,
      mix(y + top - 5, held, raised),
      // Out past the edge before it drops
      mix(edge + 0.9, mid, raised ** 2) + swing * 1.5,
    ];
    const tie = pose.ties[set];
    tie.size = ease(part(down, 0.05, 0.3));
    [tie.x, tie.y, tie.z] = knot;
    return { x, y, top: y + top, offset, narrow, raised, edge, knot };
  });
  const shown = raise.map((span) => {
    const u = progress(t, span);
    return ease(part(u, 0.02, 0.32)) - ease(part(u, 0.72, 1));
  });
  const out = pose.lifters;
  lifters.forEach(({ thread, set, on }, h) => {
    const { x, y, top, offset, narrow, raised, edge, knot } = sets[set];
    const u = progress(t, on);
    const wild = (k: number) => Math.sin((h + 1) * 78.233 * k);
    const z = mix(across[thread], wovenZ[thread], narrow);
    const foot = y + offset(thread);
    const slack = 0.5 + 0.12 * (thread / threads) * wide + 0.3 * wild(1);
    const flat = 1 - raised;
    // Two bends on the way to the bundle, over the edge of the warp
    const bend = (v: number, over: number[]) => [
      mix(mix(x, knot[0], v), over[0], flat),
      mix(mix(foot, knot[1], v), over[1], flat),
      mix(mix(z, knot[2], v), over[2], flat),
    ];
    const c1 = bend(1 / 3, [
      x + 0.2 * wild(2),
      top + 1.5 + slack,
      mix(z, edge, 0.4),
    ]);
    const c2 = bend(2 / 3, [
      x + 0.5 * wild(3),
      top + 1.5 + slack,
      edge + 0.9 + 0.25 * wild(4),
    ]);
    const under = ease(part(u, 0, 0.45));
    const rising = ease(part(u, 0, 0.25));
    const gathered = ease(part(u, 0.5, 1));
    const through = top + 0.45;
    let o = h * LIFTER_POINTS * 4;
    for (let k = 0; k < LIFTER_POINTS; k++, o += 4) {
      const side = Math.sign(HALF - k);
      const from = Math.abs(HALF - k);
      // In place: down to the thread from the bundle, under it, and back up
      const v = Math.min(1, Math.max(0, from - 1) / (HALF - TAIL - 1));
      const w = 1 - v;
      const place = [0, 1, 2].map(
        (c) =>
          w ** 3 * [x, foot + loom.yarn, z][c] +
          3 * w * w * v * c1[c] +
          3 * w * v * v * c2[c] +
          v ** 3 * knot[c],
      );
      const open2 = Math.sin(Math.PI * v) * 0.16 + 0.03;
      place[0] += side * open2 * (1 + wild(5));
      place[2] += side * loom.yarn * w;
      if (k === HALF) place[1] = foot - loom.yarn;
      const tail = Math.max(0, from - (HALF - TAIL)) / TAIL;
      if (tail > 0) {
        // The ends stick out past the knot
        place[0] += tail * 0.45 * wild(6 + side);
        place[1] += tail * (1.5 + 0.3 * wild(8)) * (raised * 2 - 1);
        place[2] += tail * (0.3 + 0.35 * wild(9 + side));
      }
      if (u < 1) {
        // On the table, then straight under the picked-up thread
        const held = shown[set] ?? 0;
        const turn = (held * Math.PI) / 2;
        const lying = [
          LOOSE_PILE[set] + 1.6 * wild(10) + side * (0.08 + held * 0.1),
          TABLE +
            0.1 +
            0.02 * (h % 12) +
            held * (HELD_UP + 0.5 * wild(12)) -
            Math.sin(turn) * from * 0.55,
          PILE_Z + 0.6 * wild(11) + Math.cos(turn) * from * 0.55,
        ];
        const passing = [
          x + 0.05 * side,
          through,
          z + (side > 0 ? from * 0.6 : -from * 0.16),
        ];
        const before = [
          mix(lying[0], passing[0], rising),
          mix(lying[1], passing[1], rising),
          mix(lying[2] + 2 * rising, passing[2], under),
        ];
        for (let c = 0; c < 3; c++)
          place[c] = mix(before[c], place[c], gathered);
      }
      [out[o], out[o + 1], out[o + 2]] = place;
      out[o + 3] = k * 0.5;
    }
  });
}
