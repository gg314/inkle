import {
  Ends,
  STARTER_POINTS,
  WHISKER_POINTS,
  WHISKERS,
} from "@/lib/loom/ends";
import {
  buildPath,
  distanceTo,
  EYE,
  FELL,
  FRONT_LIFT,
  HAND_X,
  HEDDLED_ROUTE,
  INCH,
  LOOSE_X,
  OPEN_ROUTE,
  type Path,
  PEG_RADIUS,
  PEGS,
  type Place,
  pointAt,
  SHED,
  TABLE,
  TENSION,
  THICK,
} from "@/lib/loom/geometry";
import { HEDDLE_POINTS, Heddles, heldBy, outOfPlace } from "@/lib/loom/heddles";
import { LIFTER_POINTS, layLooseHeddles } from "@/lib/loom/loose-heddles";
import { clamp, ease, mix, part, within } from "@/lib/loom/maths";
import {
  BEAT,
  ENTER,
  EYE_ALONG,
  LEAVE,
  type Lift,
  PASS,
  progress,
  restLift,
  type Script,
  type Span,
} from "@/lib/loom/script";
import { Shed } from "@/lib/loom/shed";

/*
 * Where everything is at a given moment. It depends on the time alone, so the
 * animation can be played, reversed or jumped through without drifting.
 *
 * Yarn is written as rows of points: x, y, z and the distance along the yarn,
 * which places its twist. Yarn that is not there yet has all its points in one
 * spot. `m` is a distance along the warp itself, and `s` a distance around the
 * loom; they part ways once the band is pulled along.
 */
export const WEFT_POINTS = 1000;

/**
 * `bulk` is its thickness with yarn wound on. The notches are cut to `floor`
 * from the middle, and are twice `mouth` wide.
 */
export const SHUTTLE = {
  length: 12.9,
  width: 4.24,
  thick: 0.5,
  bulk: 0.86,
  floor: 3.7,
  mouth: 0.6,
  yarn: 0.085,
};
/** How far from the last row the shuttle stops when it beats. */
const PRESSED = 0.4;
/** A flat stick with pointed ends, for picking up threads. */
export const STICK = { width: 1.1, thick: 0.2 };
export const stickLength = (s: Script) => s.threads * s.pitch + 7;
export const STRIP = { width: 1.7, thick: 0.12, at: [3.6, 6] };
/** The ball of yarn is carried past the ends of the pegs. */
const BALL_Z = 16;
/** The top of the base, which slopes up from its front end. */
const baseTop = (x: number) => (2 + clamp(x / (4.6 * INCH))) * INCH;

export type Pose = {
  tension: number;
  /** How far the band has been pulled along. */
  shift: number;
  warp: Float32Array;
  heddles: Float32Array;
  weft: Float32Array;
  starter: Float32Array;
  whiskers: Float32Array;
  /** Krokbragd's loose heddles, and the knot around each bundle. */
  lifters: Float32Array;
  ties: { size: number; x: number; y: number; z: number }[];
  knots: { x: number; y: number; z: number; size: number }[];
  heddleKnots: { x: number; y: number; z: number; size: number }[];
  ball: {
    x: number;
    y: number;
    z: number;
    size: number;
    thread: number;
    turn: number;
  };
  shuttle: Board & { left: number; yaw: number };
  strips: Board[];
  /** For picking up threads by hand. */
  stick: Board;
  /** Rows pressed into place so far. */
  rows: number;
};
export type Board = {
  shown: boolean;
  x: number;
  y: number;
  z: number;
  angle: number;
};

/** A row where threads pass over and under: a weft, or an edge of a strip. */
type Node = { m: number; over: Int8Array; amp: number };

type Route = {
  path: Path;
  count: number;
  x: Float32Array;
  y: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  m: Float32Array;
  tent: Float32Array;
  /** The same for threads lifted in front of the heddles. */
  front: Float32Array;
  a: Int16Array;
  wa: Float32Array;
  wb: Float32Array;
  narrow: Float32Array;
  /** Half the gap that whatever is in it needs here. */
  room: Float32Array;
  /** How high the heddles hold their threads above the open ones. */
  rise: Float32Array;
  /** How far a thread can be moved away from there. */
  free: Float32Array;
};

export class Loom {
  readonly rings: number;
  readonly pose: Pose;
  private readonly open: Route;
  private readonly held: Route;
  private readonly spare: Route;
  private readonly unheld: Route;
  private paths: {
    tension: number;
    open: Path;
    held: Path;
    free: Path;
  } | null = null;
  private readonly beat: Span[];
  private readonly lock: number[];
  private readonly nodes: Node[] = [];
  private readonly samples: number[] = [];
  readonly lift: Lift;
  private readonly rest: Lift;
  /** How far each thread has been picked in this row. */
  private readonly picked: Float32Array;
  readonly yarn: number;
  readonly shed: Shed;
  private readonly heddles: Heddles;
  private readonly ends: Ends;
  /** Rings in use. The ones after them are all in one spot. */
  used = 0;
  /** What each thread was last laid out for. */
  private readonly laid: Float64Array;
  private atRest = false;
  private restTension = 0;

  constructor(readonly script: Script) {
    const { threads, heddled, picks, pitch } = script;
    this.yarn = pitch / 2;
    this.shed = new Shed(heddled.length > 0);
    this.heddles = new Heddles(script);
    this.ends = new Ends(script);
    const most = buildPath(HEDDLED_ROUTE, { held: 1 }).arc.length;
    this.rings = most + 6 * (picks.length + 6) + 8;
    const route = (): Route => ({
      path: buildPath(OPEN_ROUTE),
      count: 0,
      x: new Float32Array(this.rings),
      y: new Float32Array(this.rings),
      nx: new Float32Array(this.rings),
      ny: new Float32Array(this.rings),
      m: new Float32Array(this.rings),
      tent: new Float32Array(this.rings),
      front: new Float32Array(this.rings),
      a: new Int16Array(this.rings),
      wa: new Float32Array(this.rings),
      wb: new Float32Array(this.rings),
      narrow: new Float32Array(this.rings),
      room: new Float32Array(this.rings),
      rise: new Float32Array(this.rings),
      free: new Float32Array(this.rings),
    });
    this.open = route();
    this.held = route();
    this.spare = route();
    this.unheld = route();
    this.lift = new Float32Array(3 * threads);
    this.rest = restLift(script.heddleOf);
    this.picked = new Float32Array(threads);
    this.laid = new Float64Array(threads).fill(-1);
    const board = (): Board => ({ shown: false, x: 0, y: 0, z: 0, angle: 0 });
    this.pose = {
      tension: TENSION.warping,
      shift: 0,
      warp: new Float32Array(threads * this.rings * 4),
      heddles: new Float32Array(heddled.length * HEDDLE_POINTS * 4),
      weft: new Float32Array(WEFT_POINTS * 4),
      starter: new Float32Array(STARTER_POINTS * 4),
      whiskers: new Float32Array((threads + 1) * WHISKERS * WHISKER_POINTS * 4),
      lifters: new Float32Array(script.lifters.length * LIFTER_POINTS * 4),
      ties: [0, 1].map(() => ({ size: 0, x: 0, y: 0, z: 0 })),
      knots: Array.from({ length: threads + 1 }, () => ({
        x: 0,
        y: 0,
        z: 0,
        size: 0,
      })),
      heddleKnots: heddled.map(() => ({ x: 0, y: 0, z: 0, size: 0 })),
      ball: { x: 0, y: 0, z: 0, size: 0, thread: 0, turn: 0 },
      // Only the layer on the wood, which stays
      shuttle: { ...board(), left: 0.55, yaw: 0 },
      strips: [board(), board()],
      stick: board(),
      rows: 0,
    };

    // A row is held once the next gap opens, then pressed in
    this.lock = [1, 2, ...picks.map((_, p) => p + 3)];
    // The next row's shuttle does that, and the last one is pressed at the end
    const { start } = script.woven;
    const last = { start: start + 0.7, end: start + 1.1 };
    const follow = (p: number, a: number, b: number) =>
      p < picks.length - 1 ? within(picks[p + 1], a, b) : last;
    this.beat = picks.map((_, p) => follow(p, ...BEAT));
  }

  private pathsFor(tension: number) {
    if (this.paths?.tension !== tension) {
      const yarn = this.yarn;
      this.paths = {
        tension,
        open: buildPath(OPEN_ROUTE, { tension, yarn }),
        held: buildPath(HEDDLED_ROUTE, { tension, yarn, held: 1 }),
        free: buildPath(HEDDLED_ROUTE, { tension, yarn }),
      };
    }
    return this.paths;
  }

  at(t: number): Pose {
    const { script, pose } = this;
    const { tighten, loosen, retighten, slide, row, picks } = script;
    let tension = mix(
      TENSION.warping,
      TENSION.tight,
      ease(part(progress(t, tighten), 0.42, 0.9)),
    );
    const slack =
      ease(part(progress(t, loosen), 0.3, 0.9)) *
      (1 - ease(part(progress(t, retighten), 0.2, 0.75)));
    tension = mix(tension, TENSION.loose, slack);
    pose.tension = tension;
    this.slack = slack;
    pose.shift =
      row * (picks.length - 1) * ease(part(progress(t, slide), 0.05, 0.95));
    const paths = this.pathsFor(tension);

    // --- What has gone in so far
    const clear = progress(t, script.clear);
    const { nodes, samples, lock } = this;
    const { sheds } = script;
    nodes.length = 0;
    const amp = this.yarn;
    let fell = 1.9;
    const locked = (i: number) => {
      const s = sheds[lock[i]];
      return s ? ease(part(progress(t, s), 0.5, 0.85)) : 0;
    };
    const isLocked = (i: number) => {
      const s = sheds[lock[i]];
      return s !== undefined && t >= (s.start + s.end) / 2;
    };
    script.strips.forEach((_, i) => {
      if (!isLocked(i)) return;
      const m = STRIP.at[i];
      const lifted = (amp + STRIP.thick / 2) * locked(i) * (1 - ease(clear));
      const over = script.over[i];
      nodes.push(
        { m: m - STRIP.width / 2 + 0.1, over, amp: lifted },
        { m: m + STRIP.width / 2 - 0.1, over, amp: lifted },
      );
      fell = mix(fell, m + STRIP.width / 2, locked(i));
    });
    let rows = 0;
    let narrowest = 0;
    this.widths.length = 0;

    for (let p = 0; p < picks.length && isLocked(p + 2); p++) {
      const m = this.weftAt(p, t);
      nodes.push({ m, over: script.over[p], amp: amp * locked(p + 2) });
      fell = mix(fell, m, locked(p + 2));
      rows++;
      const pressed = ease(progress(t, this.beat[p]));
      narrowest = mix(narrowest, 1 - 0.66 ** (p + 1), pressed);
      this.widths.push([m, narrowest]);
    }
    // Drawing in the band pulls the threads before it together as well
    const first = this.widths[0]?.[1] ?? 0;
    this.widths.unshift(
      [2, 0],
      [STRIP.at[0], first * 0.5],
      [STRIP.at[1], first * 0.9],
    );
    pose.rows = rows;
    this.shed.fell = Math.max(1.9, fell - pose.shift);
    this.shed.findEye(paths.open);

    // --- How the threads are lifted
    const index = lastBegun(sheds, t);
    const now = sheds[index];
    const change = now ? ease(progress(t, now)) : 0;
    const before = sheds[index - 1]?.lift;
    // Threads picked by hand wait for their turn
    const hand = now?.hand;
    const picked = this.picked.fill(1);
    for (const { threads, span } of hand?.pairs ?? [])
      for (const i of threads)
        picked[i] = ease(part(progress(t, span), 0, 0.6));
    let [low, high] = [0, 0];
    for (let i = 0; i < this.lift.length; i++) {
      const end = (now?.lift ?? this.rest)[i];
      const d = mix(
        (before ?? this.rest)[i],
        hand ? mix(hand.base[i], end, picked[i % script.threads]) : end,
        change,
      );
      this.lift[i] = d;
      if (i >= script.threads) continue;
      low = Math.min(low, d);
      high = Math.max(high, d);
    }
    let front = 0;
    for (const { thread, set, on } of script.lifters) {
      // Picked up a little while its loop goes around it
      const u = progress(t, on);
      if (u > 0 && u < 1) {
        const pick =
          ease(part(u, 0.12, 0.35)) * (1 - ease(part(u, 0.65, 0.95)));
        if (set) this.lift[thread] += 0.16 * pick;
        else this.lift[2 * script.threads + thread] += 0.62 * pick;
      }
      front = Math.max(front, this.lift[2 * script.threads + thread]);
    }
    const middle = (low + high) / 2;
    // The gap opens where the cloth ends, and moves on smoothly with each row
    const apex = fell;
    Object.assign(this.shed, { apex, middle, frontMiddle: front / 2 });

    // --- Boards in the gap
    const last = nodes.length ? nodes[nodes.length - 1].m : apex;
    const board = this.placeBoards(t, clear);
    this.stretch(paths.open, board, middle);

    // --- The runs of yarn, one for each way around the loom
    samples.length = 0;
    nodes.forEach((n, i) => {
      if (i === 0) for (let k = 4; k > 0; k--) samples.push(n.m - k * 0.12);
      const next = nodes[i + 1]?.m ?? n.m + row;
      for (let k = 0; k < 6; k++) samples.push(mix(n.m, next, k / 6));
    });
    if (nodes.length) samples.push(last + row, last + row * 1.5);
    const lay = (route: Route, path: Path) =>
      this.layRoute(route, path, apex, slack);
    lay(this.open, paths.open);
    lay(this.held, paths.held);
    lay(this.unheld, paths.free);

    this.layWarp(t, middle);
    this.heddles.lay(t, paths.free, pose);
    // Boards sit between the layers
    const sit = (b: Board, s: number) => {
      const p = pointAt(paths.open, s);
      const off = this.shed.middleAt(paths.open, s);
      b.x = p.x + p.nx * off;
      b.y = p.y + p.ny * off - this.droop(s);
      const q = pointAt(paths.open, s + 0.5);
      const more = this.shed.middleAt(paths.open, s + 0.5);
      const y = q.y + q.ny * more - this.droop(s + 0.5);
      b.angle = Math.atan2(y - b.y, q.x + q.nx * more - b.x);
    };
    sit(pose.shuttle, this.shuttleS);
    this.placeStick(t);
    if (pose.stick.shown) sit(pose.stick, this.passS(index - 2));
    // Put down on the table while the band is moved
    const away = clamp((t - script.woven.end) / 1.7);
    const down = ease(part(away, 0.35, 1));
    pose.shuttle.yaw = 0;
    if (away > 0) {
      const { shuttle } = pose;
      // Its yarn leads off the end nearest the band
      const from = picks.length % 2 ? 1 : -1;
      shuttle.yaw = (-from * down * Math.PI) / 2;
      // Clear of the tension peg, which slides back behind it
      shuttle.x = mix(shuttle.x, 18, down);
      shuttle.y =
        mix(shuttle.y, TABLE + 0.5, down) + Math.sin(Math.PI * down) * 2;
      shuttle.z = mix(shuttle.z, script.center + 15, ease(part(away, 0, 0.6)));
      shuttle.angle *= 1 - down;
    }
    pose.strips.forEach((b, i) => {
      sit(b, this.stripS[i] - pose.shift);
    });
    this.layWeft(t, paths.open);
    this.ends.lay(t, paths.open, pose);
    layLooseHeddles(t, paths.open, this);
    return pose;
  }

  /** 1 on the start peg and 0 clear of it. */
  private onStart(s: number) {
    return ease((4.2 - Math.abs(s)) / 1.5);
  }

  /** A loose warp hangs a little on its way up from the start peg. */
  droop(s: number) {
    const u = (s - 2.4) / (EYE_ALONG - 2.4);
    return u > 0 && u < 1 ? this.slack * 0.9 * Math.sin(Math.PI * u) : 0;
  }
  private slack = 0;

  readonly widths: [m: number, narrow: number][] = [];
  private shuttleS = 0;
  private readonly stripS = [0, 0];

  /** Where the shuttle crosses, clear of the last row. */
  private passS(p: number) {
    return FELL + Math.max(0, p) * this.script.row + 5.5;
  }

  /** The row being woven and how far along it is. */
  private weaving(t: number) {
    const { picks } = this.script;
    const p = lastBegun(picks, t);
    return { p, u: p < 0 ? 0 : progress(t, picks[p]) };
  }

  /** Where a row leaves the band, straight on its way to the resting shuttle. */
  private exitAt(p: number, t: number, half: number): number {
    const home = FELL + p * this.script.row;
    const edge = this.passS(p) - SHUTTLE.width / 2 - SHUTTLE.yarn;
    const share = (2 * half) / (half + this.outside);
    return mix(mix(home, edge, share), home, ease(progress(t, this.beat[p])));
  }

  /** Where the warp crosses over a row: half of the way along it. */
  private weftAt(p: number, t: number): number {
    const home = FELL + p * this.script.row;
    const { wovenZ, threads } = this.script;
    const half = (wovenZ[threads - 1] - wovenZ[0]) / 2;
    return (home + this.exitAt(p, t, half)) / 2;
  }

  /** How far to the side the shuttle rests between rows. */
  private get outside() {
    const { threads, pitch } = this.script;
    return (threads * pitch) / 2 + SHUTTLE.length / 2 + 1.5;
  }

  /**
   * Half the gap along the open threads, pulled straight over whatever is in
   * it: corners as [place, height above the middle].
   */
  private readonly gap: [s: number, high: number][] = [];

  private stretch(open: Path, board: Loom["board"], middle: number) {
    const { gap, shed, lift, script } = this;
    const { threads, heddleOf } = script;
    gap.length = 0;
    if (!board) return;
    // The threads nearest to the middle, where the heddles hold them
    const { eye } = shed;
    const tent = SHED * shed.tentAt(open, eye.s);
    const front = shed.frontMiddle
      ? FRONT_LIFT * shed.tentAt(open, eye.s, LOOSE_X[0])
      : 0;
    const center = shed.middleAt(open, eye.s);
    let nearest = Infinity;
    for (let i = 0; i < threads; i++) {
      const lifted = lift[2 * threads + i];
      const above = lift[i] + lifted > middle + shed.frontMiddle;
      const high =
        heddleOf[i] >= 0
          ? eye.up
          : lift[threads + i] * eye.up + lift[i] * tent + lifted * front;
      nearest = Math.min(nearest, above ? high - center : center - high);
    }
    const from = shed.apex - this.pose.shift;
    const corners: [number, number][] = [
      [from, 0],
      ...board.edge
        .map(([x, high]): [number, number] => [board.s + x, high + this.yarn])
        .filter(([x]) => x > from + 0.02 && x < eye.s),
      [eye.s, Math.max(0, nearest)],
    ];
    for (const c of corners) {
      // Leave out corners that a straight thread would pass above
      while (gap.length > 1) {
        const [a, b] = [gap[gap.length - 2], gap[gap.length - 1]];
        const line = mix(a[1], c[1], (b[0] - a[0]) / (c[0] - a[0]));
        if (b[1] > line) break;
        gap.pop();
      }
      gap.push(c);
    }
  }

  private roomAt(s: number): number {
    const { gap } = this;
    for (let k = 1; k < gap.length; k++) {
      const [a, b] = [gap[k - 1], gap[k]];
      if (s >= a[0] && s <= b[0])
        return mix(a[1], b[1], (s - a[0]) / (b[0] - a[0]));
    }
    return 0;
  }

  /** Slides in as far as the threads have been picked, and then out again. */
  private placeStick(t: number) {
    const { script, pose } = this;
    const { hands, z, wovenZ, threads, pitch, center } = script;
    const p = hands.findIndex((h) => h && t >= h.span.start && t < h.span.end);
    const hand = hands[p];
    pose.stick.shown = !!hand;
    if (!hand) return;
    const side = p % 2 ? 1 : -1;
    const half = (threads * pitch) / 2;
    const edge = center + side * (half + 0.4);
    // Between the threads on the pegs and in the cloth
    const past = (i: number) => (z[i] + wovenZ[i]) / 2 - side * pitch;
    let tip = mix(
      edge + side * 14,
      edge,
      ease(part(t, hand.span.start, hand.pairs[0].span.start)),
    );
    hand.pairs.forEach(({ threads: pair, span }, k) => {
      const far = k === hand.pairs.length - 1;
      const to = far
        ? center - side * (half + 0.8)
        : past(side > 0 ? pair[0] : pair[pair.length - 1]);
      tip = mix(tip, to, ease(part(progress(t, span), 0.5, 1)));
    });
    tip = mix(tip, edge + side * 14, ease(progress(t, hand.out)));
    pose.stick.z = tip + (side * stickLength(script)) / 2;
  }

  private placeBoards(t: number, clear: number) {
    const { script, pose } = this;
    const { center, strips, threads, pitch } = script;
    const half = (threads * pitch) / 2;
    const { shuttle } = pose;
    let board: Loom["board"] = null;

    strips.forEach((span, i) => {
      const u = progress(t, span);
      const b = pose.strips[i];
      const away = half + 14;
      b.shown = u > 0 && clear < 1;
      b.z =
        0.15 +
        stripLength(script) / 2 +
        away * (1 - ease(part(u, 0, 0.5))) +
        away * 1.6 * ease(clear);
      this.stripS[i] = mix(EYE_ALONG - 11, STRIP.at[i], ease(part(u, 0.5, 1)));
      if (u > 0 && u < 1)
        board = {
          s: this.stripS[i],
          z: b.z,
          long: stripLength(script) / 2,
          edge: [-1, 1].map((k) => [(k * STRIP.width) / 2, STRIP.thick / 2]),
        };
    });

    const { p, u } = this.weaving(t);
    shuttle.shown = p >= 0;
    if (p >= 0) {
      const from = p % 2 === 0 ? 1 : -1;
      const out = this.outside;
      // The first time it goes straight through
      const enter = p ? ease(part(u, ...ENTER)) : 0;
      const pass = ease(part(u, ...PASS));
      // It beats clear of the base, which is in the way behind the band
      const inside = Math.max(center, SHUTTLE.length / 2 + 0.25);
      shuttle.z = mix(
        mix(center + from * out, inside, enter),
        center - from * out,
        pass,
      );
      const press = p ? ease(part(u, ...BEAT)) : 0;
      const leave = ease(part(u, ...LEAVE));
      const beaten = FELL + (p - 1) * script.row + SHUTTLE.width / 2 + PRESSED;
      this.shuttleS = mix(
        mix(this.passS(p - 1), beaten, press),
        this.passS(p),
        p === 0 ? 0 : leave,
      );
      // Its yarn is only in the way while the middle of it is in the band
      const under = ease(half + 0.8 - Math.abs(shuttle.z - center));
      this.sunk = press * (1 - leave) * under;
      if (t < script.woven.end) {
        const wood = SHUTTLE.thick / 2;
        const { width, yarn, bulk } = SHUTTLE;
        // Its beveled edge, with the yarn that leads over it, and what is wound
        const strand = mix(
          wood * 0.4,
          wood + 2 * yarn,
          1 - press * (1 - leave),
        );
        board = {
          s: this.shuttleS,
          z: shuttle.z,
          long: SHUTTLE.length / 2,
          edge: [
            [-width / 2, strand],
            [0.3 - width / 2, Math.max(wood, strand)],
            [-0.9, bulk / 2],
            [0.9, bulk / 2],
            [width / 2 - 0.3, wood],
          ],
        };
      }
      // It arrives with the first row and leaves with the last
      if (p === 0) shuttle.z += 40 * (1 - ease(part(u, 0.1, 0.5)));
    }
    this.board = board;
    return board as Loom["board"];
  }
  private board: {
    s: number;
    z: number;
    long: number;
    /** Its shape from the side: places from the middle, and half as thick. */
    edge: number[][];
  } | null = null;
  /** Up to 1 while its yarn is squeezed between the shuttle and the last row. */
  private sunk = 0;

  /** Everything about a route that its threads share, point by point. */
  private layRoute(route: Route, path: Path, apex: number, slack: number) {
    const { nodes, samples, widths } = this;
    const { shift } = this.pose;
    const { row } = this.script;
    const { arc, points, length } = path;
    route.path = path;
    const n = arc.length;
    // Start from the first point of the path that this yarn still covers
    let start = 0;
    while (start < n && arc[start] < length - shift) start++;
    if (shift === 0) start = 0;
    const eye = distanceTo(path, EYE[0]);
    const open = this.paths?.open ?? path;
    const hand = distanceTo(open, HAND_X);
    const loose = distanceTo(open, LOOSE_X[0]);
    const top = distanceTo(open, PEGS.topRear[0] - 0.5);
    const isOpen = path === open;
    const isHeld = path === this.paths?.held;
    const { fell } = this.shed;

    let j = 0;
    let node = -1;
    let width = 0;
    let c = 0;
    const put = (m: number, x: number, y: number, nx: number, ny: number) => {
      if (j >= this.rings) return;
      const s = m - shift;
      route.m[j] = m;
      // Heddled threads are measured from the open ones, which carry the cloth
      let at = s;
      if (isHeld && s > 0 && s < eye) {
        if (s > fell)
          at = fell + ((s - fell) * (this.shed.eye.s - fell)) / (eye - fell);
        const p = pointAt(open, at);
        [x, y, nx, ny] = [p.x, p.y, p.nx, p.ny];
      }
      const between = isOpen || (isHeld && s > 0 && s < eye);
      route.rise[j] = between ? this.shed.riseAt(at) : 0;
      // The gap: threads bend where the hand moves them
      const tent = (peak: number) => {
        if (!between || at <= apex - shift || at >= top) return 0;
        const a = (at - (apex - shift)) / (peak - (apex - shift));
        const b = (top - at) / (top - peak);
        return Math.max(0, (a + b - Math.sqrt((a - b) ** 2 + 0.015)) / 2);
      };
      route.tent[j] = tent(hand);
      route.front[j] = this.shed.frontMiddle ? tent(loose) : 0;
      // A heddled thread moved by hand stays where its heddle holds it
      route.free[j] = isHeld ? clamp((eye - s) / 7) : 1;
      if (slack > 0) y -= this.droop(s);
      // Cloth going around the start peg rests on it with its whole thickness
      const rest =
        this.onStart(s) * Math.max(route.wa[j - 1] ?? 0, route.wb[j - 1] ?? 0);
      route.x[j] = x + nx * rest;
      route.y[j] = y + ny * rest;
      route.nx[j] = nx;
      route.ny[j] = ny;
      // Over and under the rows on either side
      while (node + 1 < nodes.length && nodes[node + 1].m <= m) node++;
      const [p, q] = [nodes[node], nodes[node + 1]];
      route.a[j] = node;
      if (p && q) {
        const u = ease((m - p.m) / (q.m - p.m || 1));
        route.wa[j] = (1 - u) * p.amp;
        route.wb[j] = u * q.amp;
      } else {
        route.wa[j] = p ? (1 - ease((m - p.m) / (row * 0.9))) * p.amp : 0;
        route.wb[j] = q ? (1 - ease((q.m - m) / 0.5)) * q.amp : 0;
      }
      // The band is narrower than the warp
      while (width + 1 < widths.length && widths[width + 1][0] <= m) width++;
      const [m0, n0] = widths[width];
      const [m1, n1] = widths[width + 1] ?? [eye + shift, 0];
      route.narrow[j] =
        m < m0
          ? 0
          : m > m1 && width + 1 >= widths.length
            ? 0
            : mix(n0, n1, clamp((m - m0) / (m1 - m0 || 1)));
      route.room[j] = between ? this.roomAt(at) : 0;
      j++;
    };
    const sample = (m: number) => {
      const p = pointAt(path, m - shift);
      put(m, p.x, p.y, p.nx, p.ny);
    };
    sample(0);
    for (let k = 0; k < n; k++) {
      let i = start + k;
      let m = arc[i] + shift - length;
      if (i >= n) {
        i -= n;
        m = arc[i] + shift;
      } else if (shift === 0) m = arc[i];
      while (c < samples.length && samples[c] <= m) {
        if (samples[c] >= 0) sample(samples[c]);
        c++;
      }
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      const dx = points[2 * b] - points[2 * a];
      const dy = points[2 * b + 1] - points[2 * a + 1];
      const l = Math.hypot(dx, dy) || 1;
      put(m, points[2 * i], points[2 * i + 1], -dy / l, dx / l);
    }
    sample(length);
    route.count = j;
  }

  /** How far a thread has been wound, or -1 before it begins. */
  private wound(i: number, t: number): number {
    const span = this.script.wind[i];
    if (!span || t < span.start) return -1;
    const u = progress(t, span);
    const slow = part(span.end - span.start, 0.8, 2);
    return mix(u, ease(u), slow);
  }

  /** When the yarn is cut behind a thread, if it is. */
  private cutAfter(i: number): Span | null {
    const { threads, together, steady, tie, join } = this.script;
    if (i + 1 >= threads) return join;
    if (i + 1 === together) return { start: steady, end: steady + 2 };
    return tie[i + 1];
  }

  private layWarp(t: number, middle: number) {
    const { script, pose, rings, lift, nodes, board } = this;
    const { threads, heddleOf, z: across, wovenZ, tie, fold } = script;
    const out = pose.warp;
    pose.ball.size = 0;
    this.used = Math.min(
      rings,
      1 + Math.max(this.open.count, this.held.count, this.unheld.count),
    );
    // Before weaving, a thread that is not being wound or folded stays put
    const rest =
      !nodes.length &&
      !board &&
      !pose.shift &&
      !this.slack &&
      lift.every((d, i) => d === this.rest[i]);
    const same = rest && this.atRest && this.restTension === pose.tension;
    this.atRest = rest;
    this.restTension = pose.tension;
    for (let i = 0; i < threads; i++) {
      let o = i * rings * 4;
      const done = this.wound(i, t);
      const h = heddleOf[i];
      let route = this.open;
      const folded = h >= 0 ? progress(t, fold[h]) : 1;
      if (h >= 0) {
        const f = heldBy(folded);
        if (f >= 1) route = this.held;
        else if (f <= 0) route = this.unheld;
        else {
          const path = buildPath(HEDDLED_ROUTE, {
            tension: pose.tension,
            yarn: this.yarn,
            held: f,
          });
          this.layRoute(this.spare, path, 1.9, 0);
          route = this.spare;
          this.used = Math.min(rings, Math.max(this.used, 1 + route.count));
        }
      }
      const { length } = route.path;
      const tip = done < 0 ? -1 : done * length;

      // The last stretch leads out to the ball, clear of the pegs
      let leadTip = tip;
      let pull = 1;
      if (done >= 1) {
        const next = i + 1 < threads ? this.wound(i + 1, t) : -1;
        const cut = this.cutAfter(i);
        if (cut) pull = 1 - ease(part(progress(t, cut), 0.05, 0.3));
        leadTip = length + Math.max(0, next) * length;
      }
      // Many at once cannot come from one ball
      if (i >= script.together) pull = 0;
      const fresh = i === 0 || tie[i] !== null;
      let from = leadFrom(route.path, done >= 1 ? leadTip - length : leadTip);
      if (done >= 1) from += length;
      if (fresh) from = Math.max(0, from);
      const leading = tip >= 0 && pull > 0 && from < length;

      const state =
        tip < 0
          ? 0
          : done < 1 || leading || (folded > 0 && folded < 1)
            ? -1
            : route === this.held
              ? 2
              : 1;
      if (same && state >= 0 && state === this.laid[i]) {
        if (tip >= 0) this.placeBall(t, i, done, route.path, tip);
        continue;
      }
      this.laid[i] = state;

      const zPeg = across[i];
      const apart = h >= 0 ? outOfPlace(zPeg, folded) : 0;
      const { pegs } = route.path;
      // Farthest out where the weaver pulls it down
      const [near, back] = [pegs[0].leave, pegs[2].meet];
      const crest = apart > 0 ? distanceTo(route.path, EYE[0]) : 0;
      const zNext = across[Math.min(i + 1, threads - 1)];
      const zWoven = wovenZ[i];
      const d = lift[i];
      const share = lift[threads + i];
      const lifted = lift[2 * threads + i];
      const above = d + lifted > middle + this.shed.frontMiddle;
      const { count } = route;
      let [px, py, pz, pm] = [0, 0, 0, 0];
      let stopped = tip < 0;
      if (stopped) {
        const p = pointAt(route.path, 0);
        [px, py, pz] = [p.x, p.y, zPeg];
      }
      for (let j = 0; j < rings; j++) {
        if (!stopped && j < count) {
          const m = route.m[j];
          let z = mix(zPeg, zWoven, route.narrow[j]);
          if (m > length - 1.6)
            z = mix(z, zNext, ease((m - length + 1.6) / 1.6));
          // Over the top front peg it is near the tip until it has its heddle
          if (apart > 0)
            z +=
              apart *
              clamp((m - near) / (crest - near)) *
              clamp((back - m) / (back - pegs[1].leave));
          const rise = route.rise[j];
          const own = h >= 0 ? rise : 0;
          let off =
            own +
            (share * rise +
              d * SHED * route.tent[j] +
              lifted * FRONT_LIFT * route.front[j] -
              own) *
              route.free[j];
          const a = route.a[j];
          if (a >= 0) off += route.wa[j] * nodes[a].over[i];
          if (a + 1 < nodes.length) off += route.wb[j] * nodes[a + 1].over[i];
          if (board && route.room[j] > 0) {
            const reach = ease(1 - (Math.abs(z - board.z) - board.long) / 1.5);
            if (reach > 0) {
              const center =
                rise / 2 +
                middle * SHED * route.tent[j] +
                this.shed.frontMiddle * FRONT_LIFT * route.front[j];
              const room = route.room[j];
              off = mix(
                off,
                above
                  ? Math.max(off, center + room)
                  : Math.min(off, center - room),
                reach,
              );
            }
          }
          let x = route.x[j] + route.nx[j] * off;
          let y = route.y[j] + route.ny[j] * off;
          let along = m;
          if (leading && m > from)
            z = mix(
              z,
              BALL_Z,
              pull *
                clamp(
                  (Math.min(m, tip) - from) / Math.max(0.01, leadTip - from),
                ),
            );
          if (m >= tip && done < 1) {
            // Cut off exactly where the ball is
            const u = m > pm ? clamp((tip - pm) / (m - pm)) : 1;
            if (j > 0) {
              x = mix(px, x, u);
              y = mix(py, y, u);
              z = mix(pz, z, u);
            }
            along = tip;
            stopped = true;
          }
          [px, py, pz, pm] = [x, y, z, along];
        }
        out[o++] = px;
        out[o++] = py;
        out[o++] = pz;
        out[o++] = pm;
      }
      if (tip >= 0) this.placeBall(t, i, done, route.path, tip);
    }
  }

  private placeBall(
    t: number,
    i: number,
    done: number,
    path: Path,
    tip: number,
  ) {
    const { script, pose } = this;
    if (i >= script.together) return;
    const { tie } = script;
    const { ball } = pose;
    const p = pointAt(path, tip);
    let away = 0;
    let size = 1;
    if (done >= 1) {
      const cut = this.cutAfter(i);
      if (cut) {
        const u = progress(t, cut);
        away = ease(part(u, 0.2, 0.45));
        size = 1 - away;
      }
    } else if (tie[i] || i === 0) size = ease(part(tip, 0, 6));
    Object.assign(ball, {
      x: p.x,
      y: p.y,
      z: BALL_Z + 0.9 + away * 10,
      size,
      thread: i,
      turn: (i * path.length + tip) / 3,
    });
  }

  private layWeft(t: number, open: Path) {
    const { script, pose } = this;
    const { threads, wovenZ, z: across, center } = script;
    const out = pose.weft;
    const { shift, shuttle } = pose;
    let o = 0;
    let w = 0;
    let last = [0, 0, 0];
    const push = (x: number, y: number, z: number) => {
      if (o >= WEFT_POINTS * 4) return;
      if (o) w += Math.hypot(x - last[0], y - last[1], z - last[2]);
      last = [x, y, z];
      out[o++] = x;
      out[o++] = y;
      out[o++] = z;
      out[o++] = w;
    };
    const place: { p: Place; off: number } = { p: pointAt(open, 0), off: 0 };
    const put = (m: number, z: number) => {
      const s = m - shift;
      place.p = pointAt(open, s);
      const on = this.onStart(s) * this.yarn;
      place.off = m > this.shed.apex ? this.shed.middleAt(open, s) : on;
      push(
        place.p.x + place.p.nx * place.off,
        place.p.y + place.p.ny * place.off - this.droop(s),
        z,
      );
    };
    const { p: current, u: along } = this.weaving(t);
    if (current >= 0) {
      const outer = this.yarn * 0.9;
      const halfPeg = (across[threads - 1] - across[0]) / 2 + outer;
      const halfWoven = (wovenZ[threads - 1] - wovenZ[0]) / 2 + outer;
      const eye = distanceTo(open, EYE[0]) + shift;
      const halfAt = (m: number) => {
        const { widths } = this;
        let k = widths.length - 1;
        while (k > 0 && widths[k][0] > m) k--;
        const [m0, n0] = widths[k];
        const [m1, n1] = widths[k + 1] ?? [eye, 0];
        const u = clamp((m - m0) / (m1 - m0 || 1));
        return mix(halfPeg, halfWoven, m < m0 ? 0 : mix(n0, n1, u));
      };
      const spot = (m: number, z: number) => {
        const s = m - shift;
        const p = pointAt(open, s);
        const off =
          m > this.shed.apex
            ? this.shed.middleAt(open, s)
            : this.onStart(s) * this.yarn;
        return [p.x + p.nx * off, p.y + p.ny * off - this.droop(s), z];
      };
      const { yarn, thick, width } = SHUTTLE;
      /** A point on the shuttle, halfway along it. */
      const onShuttle = (across: number, up: number) => {
        const [c, d] = [Math.cos(shuttle.angle), Math.sin(shuttle.angle)];
        const back = across * c - up * d;
        return [
          shuttle.x + back * Math.cos(shuttle.yaw),
          shuttle.y + across * d + up * c,
          shuttle.z - back * Math.sin(shuttle.yaw),
        ] as const;
      };
      // Its yarn always leads off the middle of the short edge
      const face = thick / 2 + yarn * 1.2;
      const up = mix(face, 0, this.sunk);
      const lead = [...onShuttle(-width / 2 - yarn, 0)];
      /** A straight stretch of yarn, lying on the base where that is higher. */
      const run = (a: number[], b: number[]) => {
        for (let k = 0; k <= 16; k++) {
          const [x, y, z] = a.map((v, c) => mix(v, b[c], k / 16));
          const over = ease((0.6 - z) / 0.6) * ease((z + THICK + 2.5) / 2.5);
          push(x, y + over * Math.max(0, baseTop(x) + 0.15 - y), z);
        }
      };

      for (let p = 0; p <= current; p++) {
        const from = p % 2 === 0 ? 1 : -1;
        const u = p === current ? along : 1;
        const home = FELL + p * script.row;
        const edge = halfAt(home);
        let start = spot(home, center + from * edge);
        if (p === 0) {
          // The tail comes in with the shuttle and is left at the edge
          const over = (center + edge - shuttle.z) / 4;
          if (current === 0 && over < 1) {
            const left = ease(over);
            start = [
              mix(lead[0], start[0], left),
              mix(lead[1], start[1], left),
              Math.max(shuttle.z, start[2]),
            ];
          }
          // Riding over the start peg it lies along it, and then hangs again
          const [px, py] = PEGS.start;
          const aside = Math.abs(start[0] - px) / PEG_RADIUS;
          const hang = start[1] > py ? ease(part(aside, 0.2, 1)) : 1;
          const lean = clamp((aside - 1) / 3);
          for (let k = 8; k > 0; k--) {
            const q = k / 8;
            const x = start[0] - 0.8 * q * lean;
            const y = Math.max(-0.95, start[1] - 7 * q * q * hang);
            // On the peg, not in it
            const d = Math.hypot(x - px, y - py) || 1;
            const out = Math.max(1, (PEG_RADIUS + this.yarn) / d);
            push(
              px + (x - px) * out,
              py + (y - py) * out,
              start[2] + 0.2 + 2.6 * q ** 0.6,
            );
          }
        } else {
          // Pulled snug, the yarn hugs the edge thread as it turns back
          const was = this.exitAt(p - 1, t, halfAt(home - script.row));
          const turn = ease(part(u, BEAT[1], PASS[0] + 0.2));
          const next = was + script.row * turn;
          for (let k = 1; k < 8; k++) {
            const a = (Math.PI * k) / 8;
            const m = mix(was, next, (1 - Math.cos(a)) / 2);
            put(
              m,
              center + from * (edge + Math.sin(a) * turn * this.yarn * 0.5),
            );
          }
          start = spot(next, center + from * edge);
        }
        const exit = this.exitAt(p, t, edge);
        if (p < current) {
          for (let k = 0; k <= 6; k++)
            put(mix(home, exit, k / 6), center + from * edge * (1 - k / 3));
          continue;
        }
        // On to the shuttle, in one line until this row is pressed in as well
        if (progress(t, this.beat[p]) > 0) {
          const leave = spot(exit, center - from * edge);
          run(start, leave);
          start = leave;
        }
        run(start, lead);
        for (const across of [0.05 - width / 2, 0.3 - width / 2, -0.8, -0.2])
          push(...onShuttle(across, up));
      }
    }
    while (o < out.length) {
      out[o++] = last[0];
      out[o++] = last[1];
      out[o++] = last[2];
      out[o++] = w;
    }
  }
}

/** Yarn runs straight to the ball from the last peg it has settled on. */
function leadFrom({ pegs, length }: Path, tip: number): number {
  // The start peg comes round again at the end
  if (tip > length + pegs[0].meet) return length + leadFromStart(tip - length);
  return leadFromStart(tip);

  function leadFromStart(tip: number) {
    let k = 0;
    while (k + 1 < pegs.length && pegs[k + 1].meet < tip) k++;
    const before = pegs[k - 1]?.leave ?? pegs[pegs.length - 1].leave - length;
    // Meeting a peg, the yarn slides in along it on the way to the next one.
    // From the start peg that is the same for every route, as one thread
    // leads into another there.
    const next = pegs[k + 1]?.meet ?? length + pegs[0].meet;
    const way = k ? 0.9 * (next - pegs[k].meet) : 30;
    return mix(before, pegs[k].leave, ease((tip - pegs[k].meet) / way));
  }
}

/** From the beam to just past the warp. */
export const stripLength = ({ z, threads }: Script) => z[threads - 1] + 3.4;

function lastBegun(spans: Span[], t: number): number {
  let [lo, hi] = [-1, spans.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (spans[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
