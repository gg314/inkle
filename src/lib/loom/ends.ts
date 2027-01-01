import { type Path, PEGS, pointAt, THICK } from "@/lib/loom/geometry";
import { ease, mix, part } from "@/lib/loom/maths";
import type { Pose } from "@/lib/loom/pose";
import { progress, type Script } from "@/lib/loom/script";

export const STARTER_POINTS = 13;
/** Cut ends that stick out of each knot. */
export const WHISKERS = 2;
export const WHISKER_POINTS = 6;
/** On the end of the base, level with the start peg. */
export const SCREW_Y = PEGS.start[1];

/** The first end on its screw, and the knots at the start peg. */
export class Ends {
  /** What each knot was last laid out for. */
  private readonly tied: Float64Array;
  private tiedAt = "";

  constructor(private readonly script: Script) {
    this.tied = new Float64Array(script.threads + 1).fill(-1);
  }

  lay(t: number, open: Path, pose: Pose) {
    const { script } = this;
    const { threads, z: across, tie, join, wind } = script;
    const seam = pointAt(open, -pose.shift);
    const began = t >= wind[0].start;
    const over = ease(part(progress(t, join), 0.3, 0.75));
    // From the screw around the corner of the beam, and later across the knots
    const a = [seam.x, seam.y, across[0]];
    const b = [
      mix(-0.25, seam.x, over),
      mix(SCREW_Y + 0.1, seam.y, over),
      mix(0.15, across[0], over),
    ];
    const c = [
      mix(-0.4, seam.x, over) - Math.sin(Math.PI * over) * 1.5,
      mix(SCREW_Y, seam.y, over),
      mix(-THICK / 2, across[threads - 1], over),
    ];
    const half = (STARTER_POINTS - 1) / 2;
    for (let k = 0; k < STARTER_POINTS; k++) {
      const u = began ? k / half : 0;
      const [p, q, v] = u < 1 ? [a, b, u] : [b, c, u - 1];
      const bow = Math.sin((Math.PI * u) / 2) * 0.3 * over;
      pose.starter[4 * k] = mix(p[0], q[0], v) + seam.nx * bow;
      pose.starter[4 * k + 1] = mix(p[1], q[1], v) + seam.ny * bow;
      pose.starter[4 * k + 2] = mix(p[2], q[2], v);
      pose.starter[4 * k + 3] = u * 2;
    }

    const spot = `${pose.shift} ${pose.tension}`;
    const same = this.tiedAt === spot;
    this.tiedAt = spot;
    for (let i = 0; i <= threads; i++) {
      let o = i * WHISKERS * WHISKER_POINTS * 4;
      const span = i === threads ? join : tie[i];
      const size = span
        ? ease(
            part(
              progress(t, span),
              i === threads ? 0.7 : 0.45,
              i === threads ? 0.95 : 0.8,
            ),
          )
        : 0;
      if (same && size === this.tied[i]) continue;
      this.tied[i] = size;
      const z = across[Math.min(i, threads - 1)];
      const knot = pose.knots[i];
      knot.x = seam.x + seam.nx * 0.04;
      knot.y = seam.y + seam.ny * 0.04;
      knot.z = z;
      knot.size = size;
      for (let q = 0; q < WHISKERS; q++) {
        // The same tuft every time, but each one different
        const wild = Math.sin(i * 12.9898 + q * 78.233) * 43758.5453;
        const turn = wild - Math.floor(wild);
        const long = (0.9 + turn * 0.7) * size;
        const lean = (q ? 1 : -1) * (0.35 + turn * 0.5);
        for (let k = 0; k < WHISKER_POINTS; k++) {
          const u = (k / (WHISKER_POINTS - 1)) * long;
          const out = u * 0.8;
          pose.whiskers[o++] =
            knot.x + seam.nx * out - seam.ny * lean * u * 0.4;
          pose.whiskers[o++] =
            knot.y + seam.ny * out + seam.nx * lean * u * 0.4 - u * u * 0.35;
          pose.whiskers[o++] = z + lean * u * 0.35;
          pose.whiskers[o++] = u;
        }
      }
    }
  }
}
