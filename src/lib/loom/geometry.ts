/*
 * The loom from the site's own plans (public/inkle-loom-plans.pdf), seen from
 * its open side. x runs from the weaver to the back, y is up from the bottom of
 * the base, and the pegs point toward +z. The plans are in inches and everything
 * here is in centimeters. The four pegs that only make the warp longer are left
 * out.
 */
export type Point = [x: number, y: number];

export const INCH = 2.54;
/** The base and arms are cut from 3/4 inch board. */
export const THICK = 0.75 * INCH;
/** The feet lift the base this far off the table. */
export const TABLE = -0.5 * INCH;

/** Both arms lean 10 degrees away from each other. */
const LEAN = Math.PI / 18;
/** Where the arms' middles would meet the bottom of the base. */
const FRONT_FOOT = 25.5 - (14.84 + 12.3) / 2 + 3 * Math.tan(LEAN);
const REAR_FOOT = 25.5 - (4.13 + 1.59) / 2 - 3 * Math.tan(LEAN);
export const ARMS = [
  { foot: FRONT_FOOT * INCH, lean: LEAN },
  { foot: REAR_FOOT * INCH, lean: -LEAN },
];
/** Holes are measured along the arm from the corner of its slanted end. */
const hole = (foot: number, way: 1 | -1, along: number): Point => {
  const up = along - 1.25 * Math.tan(LEAN);
  return [
    (foot + way * up * Math.sin(LEAN)) * INCH,
    up * Math.cos(LEAN) * INCH,
  ];
};

/** The slot, between the middles of its round ends. */
export const SLOT = { from: 7.5 * INCH, to: 12.5 * INCH, y: 1.5 * INCH };

export const PEGS = {
  start: [1 * INCH, 1 * INCH],
  tension: [10.5 * INCH, SLOT.y],
  bottom: [24.5 * INCH, 1 * INCH],
  topFront: hole(FRONT_FOOT, -1, 5 + 6.32),
  heddle: hole(FRONT_FOOT, -1, 5),
  topRear: hole(REAR_FOOT, 1, 5 + 6.32),
} satisfies Record<string, Point>;
export type PegName = keyof typeof PEGS;

export const PEG_RADIUS = 0.5 * INCH;
/** Pegs are 6 inches long, the first part of it inside the wood. */
export const PEG_LENGTH = 6 * INCH - THICK;
export const TENSION_RADIUS = 1.6;
/** The tension peg slides in a slot: toward the weaver is tighter. */
export const TENSION = { tight: 24.4, warping: 26.6, loose: 30.8 };
/**
 * Where a heddle holds its thread, above the open threads. It lies where the
 * heddle pulls straight against both halves of the thread.
 */
export const EYE: Point = [24.4, 15.4];
/** The hand moves the open threads here, behind the heddles. */
export const HAND_X = 35;
/** How far the hand moves them, clear of the pegs above and below. */
export const SHED = 8;
/** Pushed down they go less far, or they would meet the heddle peg. */
export const PUSH = 0.27;
/**
 * Krokbragd's loose heddles: one set right in front of the heddles on the peg
 * and one behind them. The front set lifts from there, and less far.
 */
export const LOOSE_X = [23.2, HAND_X] as const;
export const FRONT_LIFT = 5;
/** From the front of the start peg, along the warp, to the first weft. */
export const FELL = 7.1;
/** The last row leaves this much room before the heddles. */
export const ROOM = 8;

type Turn = { peg: PegName; way: 1 | -1 };
const over = (peg: PegName): Turn => ({ peg, way: 1 });
const under = (peg: PegName): Turn => ({ peg, way: -1 });

/** Once around the loom, turning over or under each peg. */
const REST = [over("topRear"), under("tension"), over("bottom")];
export const HEDDLED_ROUTE: Turn[] = [over("start"), over("topFront"), ...REST];
export const OPEN_ROUTE: Turn[] = [over("start"), ...REST];

const radius = (peg: PegName) =>
  peg === "tension" ? TENSION_RADIUS : PEG_RADIUS;

/** Where a taut thread leaves one round and meets the next. */
function tangent(
  a: Point,
  ra: number,
  wa: number,
  b: Point,
  rb: number,
  wb: number,
): [Point, Point] {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.hypot(dx, dy);
  const [ux, uy] = [dx / d, dy / d];
  const k = (wa * ra - wb * rb) / d;
  const h = Math.sqrt(1 - k * k);
  const [nx, ny] = [ux * k - uy * h, uy * k + ux * h];
  return [
    [a[0] + wa * ra * nx, a[1] + wa * ra * ny],
    [b[0] + wb * rb * nx, b[1] + wb * rb * ny],
  ];
}

/** A stretch of the path, with how many samples it is given. */
type Piece = { at: (u: number) => Point; steps: number; round?: boolean };

const line = (a: Point, b: Point, steps: number): Piece => ({
  at: (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u],
  steps,
});
/** Part of a peg, from one angle to another. Clockwise is `way` 1. */
const arc = (
  c: Point,
  r: number,
  from: number,
  to: number,
  way: number,
  steps: number,
): Piece => {
  const full = 2 * Math.PI;
  const sweep = ((((from - to) * way) % full) + full) % full;
  return {
    at: (u) => {
      const a = from - way * sweep * u;
      return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
    },
    steps,
    round: true,
  };
};

export type Path = {
  /** x, y pairs. The last point meets the first. */
  points: Float32Array;
  /** Distance along the thread at each point. */
  arc: Float32Array;
  length: number;
  /** Where the thread meets and leaves each peg, starting with the start peg. */
  pegs: { meet: number; leave: number }[];
};

const ROUND = 8;
/** Points on the stretch the weaver works on. */
const FRONT = 72;

/** Angle on the start peg, facing the weaver, where threads begin and end. */
const SEAM = Math.PI * 1.08;

/**
 * The thread's path around the loom, `yarn` being half its thickness.
 * `held` is how far its heddle has pulled it down, from 0 to 1.
 */
export function buildPath(
  route: Turn[],
  { tension = TENSION.warping, held = 0, yarn = 0 } = {},
): Path {
  const at = (peg: PegName): Point =>
    peg === "tension" ? [tension, PEGS.tension[1]] : PEGS[peg];
  const r = (peg: PegName) => radius(peg) + yarn;
  const next = (i: number) => route[(i + 1) % route.length];
  const spans = route.map((a, i) => {
    const b = next(i);
    return tangent(at(a.peg), r(a.peg), a.way, at(b.peg), r(b.peg), b.way);
  });
  const angle = (peg: PegName, p: Point) =>
    Math.atan2(p[1] - at(peg)[1], p[0] - at(peg)[0]);

  // Up from the start peg, by way of the heddle if there is one
  let [leave, meet] = spans[0];
  let bend: Point | null = null;
  if (held > 0 && route[1].peg === "topFront") {
    const x = EYE[0];
    const free =
      leave[1] + ((x - leave[0]) * (meet[1] - leave[1])) / (meet[0] - leave[0]);
    bend = [x, free + (EYE[1] - free) * held];
    leave = tangent(at("start"), r("start"), 1, bend, 0, 1)[0];
    meet = tangent(bend, 0, 1, at("topFront"), r("topFront"), 1)[1];
  }
  const pieces: Piece[] = [
    arc(at("start"), r("start"), SEAM, angle("start", leave), 1, 6),
  ];
  if (bend) pieces.push(line(leave, bend, FRONT), line(bend, meet, 14));
  else pieces.push(line(leave, meet, FRONT + 14));
  for (let i = 1; i < route.length; i++) {
    const { peg, way } = route[i];
    const came = i === 1 ? meet : spans[i - 1][1];
    const left = spans[i][0];
    pieces.push(
      arc(at(peg), r(peg), angle(peg, came), angle(peg, left), way, ROUND),
      line(left, spans[i][1], i === route.length - 1 ? 16 : 3),
    );
  }
  const back = spans[route.length - 1][1];
  pieces.push(arc(at("start"), r("start"), angle("start", back), SEAM, 1, 5));

  const count = 1 + pieces.reduce((n, p) => n + p.steps, 0);
  const points = new Float32Array(count * 2);
  const along = new Float32Array(count);
  let i = 0;
  let total = 0;
  const put = ([x, y]: Point) => {
    points[2 * i] = x;
    points[2 * i + 1] = y;
    if (i) total += Math.hypot(x - points[2 * i - 2], y - points[2 * i - 1]);
    along[i++] = total;
  };
  put(pieces[0].at(0));
  const pegs: Path["pegs"] = [];
  for (const piece of pieces) {
    const meet = total;
    for (let k = 1; k <= piece.steps; k++) put(piece.at(k / piece.steps));
    if (piece.round) pegs.push({ meet, leave: total });
  }
  // The first and last pieces are two parts of the turn around the start peg
  const last = pegs.pop();
  if (last) pegs[0].meet = last.meet - total;
  return { points, arc: along, length: total, pegs };
}

export type Place = { x: number; y: number; nx: number; ny: number };

/** The point a given distance along a path, and the way out from the loom. */
export function pointAt(path: Path, s: number): Place {
  const { arc: along, points } = path;
  let [lo, hi] = [0, along.length - 1];
  // Past either end is back around the loom
  const d = ((s % path.length) + path.length) % path.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (along[mid] <= d) lo = mid;
    else hi = mid;
  }
  const u = (d - along[lo]) / (along[hi] - along[lo] || 1);
  const dx = points[2 * hi] - points[2 * lo];
  const dy = points[2 * hi + 1] - points[2 * lo + 1];
  const l = Math.hypot(dx, dy) || 1;
  return {
    x: points[2 * lo] + dx * u,
    y: points[2 * lo + 1] + dy * u,
    nx: -dy / l,
    ny: dx / l,
  };
}

/** Distance along the front run at which a path has come this far back. */
export function distanceTo(path: Path, x: number): number {
  const { arc: along, points } = path;
  for (let i = 1; i < along.length; i++) {
    const [a, b] = [points[2 * i - 2], points[2 * i]];
    if (b >= x && b > a)
      return along[i - 1] + ((along[i] - along[i - 1]) * (x - a)) / (b - a);
  }
  return path.length;
}

/** Space between neighboring threads on the pegs. */
export const threadPitch = (threads: number) => Math.min(0.17, 9 / threads);
/** The first thread lies closest to the frame. */
export const threadZ = (
  i: number,
  threads: number,
  pitch = threadPitch(threads),
) => 0.7 + (i + 0.5) * pitch;
