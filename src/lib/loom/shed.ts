import {
  distanceTo,
  EYE,
  FRONT_LIFT,
  HAND_X,
  LOOSE_X,
  type Path,
  PEGS,
  pointAt,
  SHED,
} from "@/lib/loom/geometry";
import { clamp } from "@/lib/loom/maths";

/** The gap between the two layers of threads, which the shuttle goes through. */
export class Shed {
  /** Where it starts to open: the last row, or the edge of a strip. */
  apex = 0;
  /** Its middle, as a share of the way up at the hand. */
  middle = 0;
  /** The same for threads lifted in front of the heddles. */
  frontMiddle = 0;
  /** Where the cloth ends and the two sets of threads part. */
  fell = 0;
  /** The heddles' hold, as a place on the open threads and a height above it. */
  readonly eye = { s: 0, up: 0, hand: 0 };

  constructor(private readonly heddles: boolean) {}

  findEye(open: Path) {
    const { eye } = this;
    eye.s = distanceTo(open, EYE[0]);
    // Straight out from the open threads, which slope there
    const p = pointAt(open, eye.s);
    eye.up = (EYE[0] - p.x) * p.nx + (EYE[1] - p.y) * p.ny;
    eye.s += (EYE[0] - p.x) * p.ny - (EYE[1] - p.y) * p.nx;
    eye.hand = distanceTo(open, HAND_X);
    if (!this.heddles) eye.up = 0;
  }

  /** Height of the heddled threads above the open ones, all at rest. */
  riseAt(s: number) {
    const { fell, eye } = this;
    return s < eye.s
      ? eye.up * clamp((s - fell) / (eye.s - fell))
      : eye.up * clamp((eye.hand - s) / (eye.hand - eye.s));
  }

  /** The middle of the gap that the shuttle goes through. */
  middleAt(open: Path, s: number) {
    const front = this.frontMiddle
      ? this.frontMiddle * FRONT_LIFT * this.tentAt(open, s, LOOSE_X[0])
      : 0;
    return (
      this.riseAt(s) / 2 + this.middle * SHED * this.tentAt(open, s) + front
    );
  }

  /** How far open the gap is, up to 1 where the hand or heddle at `x` lifts. */
  tentAt(path: Path, s: number, x = HAND_X) {
    const { apex } = this;
    const hand = distanceTo(path, x);
    const top = distanceTo(path, PEGS.topRear[0] - 0.5);
    const a = (s - apex) / (hand - apex);
    const b = (top - s) / (top - hand);
    // Threads curve a little over the hand
    return Math.max(0, (a + b - Math.sqrt((a - b) ** 2 + 0.015)) / 2);
  }
}
