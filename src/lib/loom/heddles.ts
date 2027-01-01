import {
  distanceTo,
  EYE,
  type Path,
  PEG_LENGTH,
  PEG_RADIUS,
  PEGS,
  type Point,
  pointAt,
  TABLE,
} from "@/lib/loom/geometry";
import { ease, mix, part } from "@/lib/loom/maths";
import type { Pose } from "@/lib/loom/pose";
import { progress, type Script } from "@/lib/loom/script";

export const HEDDLE_POINTS = 76;
/** A heddle's length from the peg, and half its width at the bottom. */
const HEDDLE = 13.5;
const HEDDLE_END = 0.42;
/** Until it is needed it lies on the table, x and z, in front of the loom. */
const PILE: Point = [36, 19.5];
/** Its knot is this far down one side. */
const KNOT_AT = 0.86;

/** The weaver pulls the thread this far down, to where the heddle can reach. */
const MET = 0.8;
/** After that the folded heddle pulls it down the rest of the way. */
export const heldBy = (f: number) =>
  MET * ease(part(f, 0.02, 0.24)) + (1 - MET) * ease(part(f, 0.36, 0.6));

/** As far as a heddle can be from the peg's tip and still be slipped over it. */
const REACH = 2.5;
/** The free end is held this far past the tip before it goes on the peg. */
const PAST = 1.2;
/**
 * A thread is wound near the tip of the pegs, where its heddle can be slipped
 * over the end. Then the two slide along to their place. This is how far out of
 * place the thread at `z` is, `f` being how far its heddle has been folded.
 */
export const outOfPlace = (z: number, f: number) =>
  Math.max(0, PEG_LENGTH - REACH - z) * (1 - ease(part(f, 0.74, 1)));

/** The loops of string on the heddle peg, each folded over a thread. */
export class Heddles {
  /** What each was last laid out for. */
  private readonly hung: Float64Array;
  private hungTension = 0;

  constructor(private readonly script: Script) {
    this.hung = new Float64Array(script.heddled.length).fill(-1);
  }

  lay(t: number, free: Path, pose: Pose) {
    const { script } = this;
    const { heddled, z: across, hang, off, put: back, fold, pitch } = script;
    const out = pose.heddles;
    const [cx, cy] = PEGS.heddle;
    const r = PEG_RADIUS + 0.05;
    const s0 = distanceTo(free, EYE[0]);
    const over = pointAt(free, s0);
    const side = Math.min(0.07, pitch * 0.4);
    const same = this.hungTension === pose.tension;
    this.hungTension = pose.tension;
    heddled.forEach((thread, h) => {
      // Moves only while it is put on or taken off, and while it is folded
      const now =
        progress(t, hang[h]) +
        progress(t, off[h]) +
        progress(t, back[h]) +
        progress(t, fold[h]);
      if (same && now === this.hung[h]) return;
      this.hung[h] = now;
      let o = h * HEDDLE_POINTS * 4;
      // From the pile on the table to the end of the peg, and then along it
      const on =
        t < off[h].start
          ? progress(t, hang[h])
          : t < back[h].start
            ? 1 - progress(t, off[h])
            : progress(t, back[h]);
      const lying = 1 - ease(part(on, 0, 0.6));
      const slid = ease(part(on, 0.5, 1));
      const wild = (k: number) => Math.sin((h + 1) * 78.233 * k);
      const pile = [
        PILE[0] + 2.6 * wild(1),
        TABLE + 0.12 + 0.025 * (heddled.length - 1 - h),
        PILE[1] + 1.1 * wild(2),
      ];
      const tip = (Math.PI / 2) * Math.min(1, lying * 1.35);
      const [tipC, tipS] = [Math.cos(tip), Math.sin(tip)];
      const yaw = 0.45 * wild(3) * lying;
      const [yawC, yawS] = [Math.cos(yaw), Math.sin(yaw)];
      /** Lays the hanging loop down flat, its free end toward the viewer. */
      const carry = ([x, y, z]: number[]) => {
        if (lying === 0) {
          // Too long to hang free, so the end rests on the table
          const over = Math.max(0, TABLE + 0.06 - y);
          return [x, y + over, z + over];
        }
        const [dx, dy, dz] = [x - cx, y - cy, z - zPeg];
        const flat = dz * tipC - dy * tipS;
        return [
          mix(cx, pile[0], lying) + dx * yawC + flat * yawS,
          Math.max(
            TABLE + 0.06,
            mix(cy, pile[1], lying) + dy * tipC + dz * tipS,
          ),
          mix(zPeg, pile[2], lying) + flat * yawC - dx * yawS,
        ];
      };
      const put = (x: number, y: number, z: number, w: number) => {
        [out[o], out[o + 1], out[o + 2]] = carry([x, y, z]);
        out[o + 3] = w;
        o += 4;
      };
      const knot = pose.heddleKnots[h];
      knot.size = 1;
      const f = progress(t, fold[h]);
      const up = ease(part(f, 0.05, 0.32));
      const down = ease(part(f, 0.32, 0.62));
      const slip = ease(part(f, 0.6, 0.76));
      // No two loops of string hang quite alike
      const own = (k: number) => Math.sin((h + 1) * 12.9898 * k) * (1 - up);
      const lean = 0.22 * own(1) + 0.7 * Math.sin(slid * 11) * (1 - slid) ** 2;
      const twist = pitch * 0.3 * own(2);
      const long = HEDDLE + 0.3 * own(3);
      // Slid on from the open end of the peg, the string trailing behind.
      // It hangs beside its thread, on the wood's side once that is there.
      const apart = outOfPlace(across[thread], f);
      const zThread = across[thread] + (t < back[h].start ? 0 : apart);
      const gap =
        Math.min(0.5, pitch * 0.5 + apart * 0.2) * (1 - part(f, 0.74, 1));
      const zPeg =
        zThread +
        (t < back[h].start ? pitch * 0.5 : -gap) +
        (1 - slid) * PEG_LENGTH;
      const trail = 1.6 * Math.sin(Math.PI * slid);

      // The free end swings up on the wood's side of the thread, over it, down
      // past the tip of the peg, and then onto it
      const met = mix(over.y, EYE[1], MET);
      const crest = [over.x + 0.2, met + 3];
      const reach = Math.hypot(crest[0] - cx, crest[1] - cy);
      const top = Math.atan2(crest[1] - cy, crest[0] - cx);
      const angle = mix(Math.PI * 1.5, top, up);
      const far = mix(long, reach, up);
      const pull = heldBy(f);
      // Starts out straight and settles onto the thread as it bends
      const settle = ease(down * 5);
      const level = (met + 0.12 - cy) / (crest[1] - cy);
      const tx = mix(
        mix(cx, crest[0], level),
        mix(over.x, EYE[0], pull),
        settle,
      );
      const ty = mix(over.y, EYE[1], pull) + 0.12;
      const bent = (a: number, b: number, c: number) =>
        mix(mix(a, b, down), mix(b, c, down), down);
      const ex =
        down > 0 ? bent(crest[0], crest[0], cx) : cx + Math.cos(angle) * far;
      const ey =
        down > 0
          ? bent(crest[1], crest[1] + 1, cy)
          : cy + Math.sin(angle) * far;
      const past = Math.max(PEG_LENGTH, zThread) + PAST;
      const ez = mix(bent(zPeg, past + 1, past), zThread + gap, slip);
      const tz = mix(mix(zPeg, ez, level), zThread, settle);
      // How much of the loop is on the peg's side of the thread
      const near = Math.hypot(tx - cx, ty - cy);
      const rest = Math.hypot(ex - tx, ey - ty);
      const g = down > 0 ? near / (near + rest) : 1;
      const sag = 1.4 * Math.sin(Math.PI * up);
      const limp = Math.min(0.8, rest * 0.2) * Math.sin(Math.PI * down);
      /** The middle of the loop, from the peg to the free end. */
      const middle = (u: number): Point => {
        if (u < g && down > 0) return [mix(cx, tx, u / g), mix(cy, ty, u / g)];
        const v = down > 0 ? (u - g) / (1 - g) : u;
        const [ax, ay] = down > 0 ? [tx, ty] : [cx, cy];
        const bow = 4 * v * (1 - v);
        return [
          mix(ax, ex, v) + lean * u * u - bow * limp,
          mix(ay, ey, v) - bow * (sag + limp * 0.5),
        ];
      };
      const taut = ease(part(up, 0, 0.35));
      const hook = Math.max(0.12, ease(part(down, 0.3, 0.85)) * r);
      const nip = mix(mix(r, hook, g), 0.05, settle);
      /** Half its width: a long drop shape, until it is pulled tight. */
      const width = (u: number) =>
        mix(
          mix(r, HEDDLE_END, ease(u)),
          u < g || g === 1
            ? mix(r, g === 1 ? hook : nip, u / g)
            : mix(nip, hook, (u - g) / (1 - g)),
          taut,
        );
      const end = width(1);
      const beside = (u: number) =>
        down === 0
          ? zPeg
          : u < g
            ? mix(zPeg, tz, u / g)
            : mix(tz, ez, (u - g) / (1 - g));
      const two = ease(down * 4) * pitch * 0.45;
      const depth = (u: number, sign: number) =>
        beside(u) +
        trail * u * u +
        (side * taut + twist) *
          sign *
          Math.min(1, u / 0.3, mix(1, (1 - u) / 0.3, ease(down * 4))) +
        two * (u - 0.5);
      /** A point on one side of the loop, and the way out from it. */
      const edge = (u: number, sign: number) => {
        const a = middle(Math.max(0, u - 0.02));
        const b = middle(Math.min(1, u + 0.02));
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (-(b[1] - a[1]) / l) * sign;
        const ny = ((b[0] - a[0]) / l) * sign;
        const [x, y] = middle(u);
        const w = width(u);
        return { x: x + nx * w, y: y + ny * w, z: depth(u, sign), nx, ny };
      };
      let last: number[] | null = null;
      let along = 0;
      const lay = (x: number, y: number, z: number) => {
        if (last) along += Math.hypot(x - last[0], y - last[1], z - last[2]);
        last = [x, y, z];
        put(x, y, z, along);
      };
      /** Around one end of the loop, from one side to the other. */
      const wrap = (u: number, radius: number, steps: number) => {
        const [x, y] = middle(u);
        const q = middle(u ? 0.98 : 0.02);
        const back = Math.atan2(y - q[1], x - q[0]);
        for (let k = 1; k <= steps; k++) {
          const v = k / (steps + 1);
          const a = back + Math.PI * (0.5 - v);
          lay(
            x + Math.cos(a) * radius,
            y + Math.sin(a) * radius,
            mix(depth(u, u ? 1 : -1), depth(u, u ? -1 : 1), v),
          );
        }
      };
      const tie = edge(KNOT_AT, 1);
      /** The cut ends stick out of the knot and droop. */
      const tail = (k: number, way: number) => {
        const v = k / 4;
        const reach = 0.75 + 0.15 * Math.sin(h * 7.3 + way);
        lay(
          tie.x + tie.nx * v * reach * 0.6 + way * 0.16 * v,
          tie.y + tie.ny * v * reach * 0.6 - v * v * reach * 0.75,
          tie.z + way * v * pitch * 0.3,
        );
      };
      const leg = (from: number, to: number, steps: number, sign: number) => {
        for (let k = 0; k <= steps; k++) {
          const e = edge(mix(from, to, k / steps), sign);
          lay(e.x, e.y, e.z);
        }
      };
      for (let k = 4; k > 0; k--) tail(k, 1);
      leg(KNOT_AT, 1, 4, 1);
      wrap(1, end, 8);
      // A point right on the thread keeps the bend there sharp
      const bend = down > 0 ? g : 0.5;
      leg(1, bend, 10, -1);
      leg(bend, 0, 10, -1);
      wrap(0, r, 9);
      const first = Math.min(bend, KNOT_AT);
      leg(0, first, 10, 1);
      leg(first, KNOT_AT, 8, 1);
      for (let k = 1; k <= 4; k++) tail(k, -1);
      for (; o < (h + 1) * HEDDLE_POINTS * 4; o++) out[o] = out[o - 4];
      [knot.x, knot.y, knot.z] = carry([tie.x, tie.y, tie.z]);
    });
  }
}
