import { buildSurface } from "@/lib/geometry";
import {
  buildPath,
  distanceTo,
  EYE,
  FELL,
  OPEN_ROUTE,
  type PegName,
  PUSH,
  ROOM,
  threadPitch,
  threadZ,
} from "@/lib/loom/geometry";
import { liftPlan, type Weave } from "@/lib/weave";

/*
 * What happens, and when. Times are seconds at normal speed. The script says
 * when each thing starts and ends; pose.ts works out where everything is.
 */
export type StageId = "heddles" | "warp" | "weave" | "advance";
export type Span = { start: number; end: number };
export type Shot =
  | "whole"
  | "heddles"
  | "sets"
  | "wind"
  | "front"
  | "fold"
  | "shed"
  | "loose"
  | "loop"
  | "loops"
  | "sheds"
  | "weave"
  | "cloth"
  | "tension";
export type Step = Span & {
  /** The peg that the caption names. */
  peg?: PegName;
  stage: StageId;
  kind:
    | "look"
    | "hang"
    | "off"
    | "put"
    | "wind"
    | "rest"
    | "fold"
    | "tie"
    | "join"
    | "tighten"
    | "loop"
    | "drape"
    | "shed"
    | "strip"
    | "handpick"
    | "pick"
    | "clear"
    | "loosen"
    | "slide"
    | "retighten";
  /** Which thread, heddle or row. */
  index: number;
  shot: Shot;
  /** Words in <em> are weaving terms, where they first come up. */
  caption: string;
};
export type Stage = Span & {
  id: StageId;
  label: string;
  /** What to say on stopping here. Without it, playing goes on. */
  done: string;
};

/**
 * How far each thread is moved, from -PUSH (pushed down) to 1 (lifted). Then,
 * for each thread again, 1 if it is up at the height that the heddles hold.
 * Then 1 if it is lifted by the loose heddles in front of those.
 */
export type Lift = Float32Array;

/** Threads picked up or pushed down by hand, before a row's shuttle goes in. */
export type HandPick = {
  /** The threads as the heddles alone would have them. */
  base: Lift;
  /** One pair after another, starting at the side where the stick comes in. */
  pairs: { threads: number[]; span: Span }[];
  /** The whole step, and the end of it, when the stick is drawn out again. */
  span: Span;
  out: Span;
};

export type Script = {
  weave: Weave;
  threads: number;
  colors: string[];
  heddled: number[];
  /** Which heddle each thread has, or -1. */
  heddleOf: number[];
  pitch: number;
  /** Across the pegs. */
  z: Float32Array;
  /** Across the finished band. */
  wovenZ: Float32Array;
  center: number;
  /** Distance between woven rows. */
  row: number;
  steps: Step[];
  stages: Stage[];
  duration: number;
  /** Each heddle is tried on the peg, taken off, and put on with its thread. */
  hang: Span[];
  off: Span[];
  put: Span[];
  wind: Span[];
  /** From this thread on they all go on together. */
  together: number;
  /** When the first of those begins, or would if they went one by one. */
  steady: number;
  /** By heddle, not by thread. */
  fold: Span[];
  /** A knot before this thread, or null when the yarn carries on. */
  tie: (Span | null)[];
  join: Span;
  tighten: Span;
  /** Krokbragd's extra heddles: which thread is held by which set. */
  lifters: { thread: number; set: number; on: Span }[];
  /** Each set of loose heddles is held up, to say what it is for. */
  raise: Span[];
  /** Each set of loose heddles is tied in a bundle and draped to the side. */
  drape: Span[];
  strips: Span[];
  picks: Span[];
  sheds: (Span & { lift: Lift; hand?: HandPick })[];
  /** Per row, if it has threads to pick. */
  hands: (HandPick | null)[];
  /** Per row: 1 for each thread over the weft, -1 under it. */
  over: Int8Array[];
  /** A look at the cloth once every row is in. */
  woven: Span;
  clear: Span;
  loosen: Span;
  slide: Span;
  retighten: Span;
};

export const NATURAL = "#ece5d6";
/** Rows seen from close by. For the rest, the whole shuttle is in view. */
const CLOSE_PICKS = 12;
/** Seconds for a row, once the first few have been explained. */
const PACE = 1.7;
/** As many as fit, but not so many that slow devices struggle. */
const MOST_PICKS = 64;

/**
 * Rows picked by hand, the first three and then the rest: seconds to open the
 * shed, for each pair, and at most for all of them.
 */
const HAND = [
  [1, 0.7, 11],
  [0.8, 0.5, 7],
  [0.6, 0.35, 5],
  [0.4, 0.16, 2.2],
] as const;

/** By this thread the idea is clear, and the rest can follow. */
const STEADY = 8;
/** Seconds for each thread and its heddle, when many go on together. */
const DRIFT = 2.8;
/** The first heddles are hung one by one, and the rest together. */
const HUNG = [1.7, 1.3, 1.1];

/** From the start peg to the heddles, along the warp. */
export const EYE_ALONG = distanceTo(buildPath(OPEN_ROUTE), EYE[0]);

const NONE: Span = { start: Infinity, end: Infinity };

/** Start a little before the first threads picked by hand, or nobody sees them. */
function fromPickUp(weave: Weave): Weave {
  const { picks } = weave;
  const first = picks.findIndex((p) => p.flips.length);
  const skip = 2 * Math.floor((first - 3) / 2);
  if (skip <= 0) return weave;
  return { ...weave, picks: [...picks.slice(skip), ...picks.slice(0, skip)] };
}

/** Nothing moved: only the heddled threads are up. */
export const restLift = (heddleOf: number[]): Lift =>
  Float32Array.from({ length: 3 * heddleOf.length }, (_, k) =>
    heddleOf[k - heddleOf.length] >= 0 ? 1 : 0,
  );

export function buildScript(
  pattern: Weave,
  /** Yarn thicker than usual is easier to follow. */
  pitch = threadPitch(pattern.warps.length),
  /** Wind every thread by itself, to follow along or stop between them. */
  oneByOne = false,
): Script {
  const weave = fromPickUp(pattern);
  const threads = weave.warps.length;
  const colors = weave.warps.map((w) => w.color?.hex ?? NATURAL);
  const heddled = weave.warps.flatMap((w, i) => (w.row === 0 ? [i] : []));
  const heddleOf = weave.warps.map(() => -1);
  heddled.forEach((t, h) => {
    heddleOf[t] = h;
  });
  const z = Float32Array.from(weave.warps, (_, i) =>
    threadZ(i, threads, pitch),
  );
  const center = (z[0] + z[threads - 1]) / 2;
  const { centers } = buildSurface(weave);
  const middle = (centers[0] + centers[threads - 1]) / 2;
  const wovenZ = Float32Array.from(
    centers,
    // Pressed together, the threads lie closer than on the pegs
    (c) => center + (c - middle) * pitch * 0.92,
  );

  const row = pitch * (weave.mode === "basic" ? 1.875 : 2.3);
  const plan = liftPlan(weave);
  // Even, so the shuttle ends up on the open side
  const count = Math.min(
    MOST_PICKS,
    2 * Math.floor((EYE_ALONG - ROOM - FELL) / row / 2),
  );
  const pick = (p: number) => p % plan.length;
  const over = Array.from({ length: count }, (_, p) =>
    Int8Array.from(plan[pick(p)], (up) => (up ? 1 : -1)),
  );
  const liftFor = (p: number, ups = plan[pick(p)]): Lift => {
    // The heddled threads stay put, so the others go below or above them
    const { shed } = weave.picks[pick(p)];
    const [up, down] = shed === 0 ? [0, -PUSH] : [1, 0];
    const krokbragd = weave.mode === "krokbragd";
    return Float32Array.from({ length: 3 * threads }, (_, k) => {
      const i = k % threads;
      if (k >= 2 * threads) return krokbragd && shed === 1 && ups[i] ? 1 : 0;
      if (k < threads) {
        if (!ups[i]) return down;
        return krokbragd && shed ? (shed === 1 ? 0 : 0.9) : up;
      }
      // Threads picked up or pushed down by hand join the others there
      if (up === 0) return ups[i] ? 1 : 0;
      return heddleOf[i] >= 0 && !ups[i] ? 1 : 0;
    });
  };
  const rest = restLift(heddleOf);

  const steps: Step[] = [];
  const stages: Stage[] = [];
  let now = 0;
  let stage: StageId = "heddles";
  const add = (
    kind: Step["kind"],
    index: number,
    seconds: number,
    shot: Shot,
    caption: string,
    peg?: PegName,
  ): Span => {
    const span = { start: now, end: now + seconds };
    steps.push({ ...span, stage, kind, index, shot, caption, peg });
    now = span.end;
    return span;
  };
  const inStage = (
    id: StageId,
    label: string,
    done: string,
    run: () => void,
  ) => {
    stage = id;
    const start = now;
    run();
    stages.push({ id, label, done, start, end: now });
  };

  // --- Heddles
  const hang: Span[] = [];
  const off: Span[] = [];
  const raise: Span[] = [];
  inStage("heddles", "Heddles", "", () => {
    add("look", 0, 2.5, "whole", "An inkle loom, ready to set up.");
    const caption =
      heddled.length > 1
        ? `Prepare ${heddled.length} <em>heddles</em> (loops of string). Each will hold one thread.`
        : heddled.length
          ? "Prepare a <em>heddle</em> (a loop of string). It will hold one thread."
          : "Every thread in this pattern is unheddled, so there are no heddles to prepare.";
    HUNG.slice(0, heddled.length).forEach((seconds, h) => {
      const { start } = add("hang", h, seconds, "heddles", caption);
      hang.push({ start, end: start + seconds });
    });
    const others = heddled.length - hang.length;
    if (others > 0) {
      const spread = Math.min(2.6, 0.2 * (others - 1));
      const { start } = add(
        "hang",
        hang.length,
        spread + 2,
        "heddles",
        caption,
      );
      for (let k = 0; k < others; k++) {
        const from = start + (spread * k) / Math.max(1, others - 1);
        hang.push({ start: from, end: from + 2 });
      }
    }
    add("look", 1, 1.2, "heddles", caption);
    if (!heddled.length) return;
    // Off again, as each goes back on with its own thread
    const away = add("off", 0, 3.4, "heddles", caption);
    // The outermost leaves first
    heddled.forEach((_, h) => {
      const wait = 1.2 * (1 - (h + 1) / heddled.length);
      off.push({ start: away.start + wait, end: away.start + wait + 2 });
    });
    if (weave.mode !== "krokbragd") return;
    const edged = weave.warps.some((w) => w.sheds.length > 1);
    const these = (set: number) => {
      const { length } = weave.warps.filter((w) => w.sheds.includes(set));
      return length === 1 ? "This one" : `These ${length}`;
    };
    raise.push(
      add(
        "look",
        7,
        5,
        "sets",
        `Krokbragd also needs two sets of <em>loose heddles</em>. ${these(1)} will lift the U2 threads.`,
      ),
      add(
        "look",
        8,
        5,
        "sets",
        `${these(2)} will lift the U3 threads${edged ? " and the edges" : ""}. Both sets go on after the warp.`,
      ),
    );
  });

  // --- Warp
  const wind: Span[] = [];
  const put: Span[] = [];
  const fold: Span[] = [];
  const tie: (Span | null)[] = [];
  let join = NONE;
  let steadyAt = 0;
  const together = oneByOne || threads < STEADY + 3 ? threads : STEADY;
  let tighten = NONE;
  const lifters: Script["lifters"] = [];
  const drape: Span[] = [];
  const lock = "Slide the tension peg toward you and lock it.";
  const loose = `${lock} Now the loose heddles can go on.`;
  const warped = "The <em>warp</em> is on, and the loom is ready to weave.";
  // Krokbragd has more to do after the threads are tight
  const ready = weave.mode === "krokbragd" ? warped : `${lock} ${warped}`;
  inStage("warp", "Warp", ready, () => {
    const quickest = oneByOne
      ? Math.min(0.8, Math.max(0.16, 42 / threads))
      : 1.6;
    const firstUnheddled = heddleOf.indexOf(-1);
    let ties = 0;
    const steady =
      weave.mode === "krokbragd"
        ? "Carry on in the pattern's order: H1 over the top front peg with a heddle, then U2 or U3 under it without one."
        : "Carry on in the pattern's order: over the top front peg with a heddle, then under it without one.";
    colors.slice(0, together).forEach((color, i) => {
      if (i === STEADY) steadyAt = now;
      if (i > 0 && color !== colors[i - 1]) {
        ties++;
        tie.push(
          add(
            "tie",
            i,
            ties === 1 ? 3 : ties === 2 ? 2.4 : quickest * 0.35,
            ties <= 2 && i < 12 ? "front" : "wind",
            ties <= 2 || i < STEADY
              ? `Cut the yarn and tie on ${weave.warps[i].color?.name ?? "the next color"} at the start peg.`
              : steady,
            ties <= 2 || i < STEADY ? "start" : undefined,
          ),
        );
      } else tie.push(null);
      const h = heddleOf[i];
      const slow = quickest + (5.5 - quickest) * 0.55 ** i;
      wind.push(
        add(
          "wind",
          i,
          slow,
          "wind",
          i === 0
            ? "Fasten the end to the screw. A <em>heddled</em> thread goes over the top front peg, then around the rest."
            : i >= STEADY
              ? steady
              : h >= 0
                ? "A heddled thread goes over the top front peg, then around the rest."
                : i === firstUnheddled
                  ? "An <em>unheddled</em> thread goes under the top front peg, then around the rest."
                  : "An unheddled thread goes under the top front peg, then around the rest.",
          i < STEADY ? "topFront" : undefined,
        ),
      );
      if (h < 0) return;
      const caption =
        "Pull the thread down and pass the heddle over it. Slip the free end over the tip of the peg, then slide both into place.";
      if (h < 2) {
        put.push(
          add(
            "put",
            h,
            h ? 1.4 : 2,
            "fold",
            "Take a heddle and slide it on the lower front peg.",
            "heddle",
          ),
        );
        fold.push(add("fold", h, h ? 3.6 : 4.8, "fold", caption, "heddle"));
      } else {
        // Later ones are done by the time the thread is all the way around
        put.push({ start: now - slow, end: now - slow * 0.6 });
        fold.push({ start: now - slow * 0.6, end: now });
      }
    });
    if (together < threads) {
      const others = threads - together;
      const spread = Math.min(4.5, 0.15 * others);
      const { start } = add("rest", together, spread + DRIFT, "wind", steady);
      steadyAt = start;
      for (let i = together; i < threads; i++) {
        const from = start + (spread * (i - together)) / (others - 1);
        wind.push({ start: from, end: from + DRIFT });
        tie.push(
          colors[i] === colors[i - 1]
            ? null
            : { start: from, end: from + DRIFT / 2 },
        );
        if (heddleOf[i] < 0) continue;
        put.push({ start: from, end: from + DRIFT * 0.4 });
        fold.push({ start: from + DRIFT * 0.4, end: from + DRIFT });
      }
    }
    now += 0.5;
    join = add(
      "join",
      0,
      2.6,
      "front",
      "Take the first end off the screw and tie it to the last one.",
      "start",
    );
    tighten = add(
      "tighten",
      0,
      3.8,
      "tension",
      weave.mode === "krokbragd" ? loose : ready,
      "tension",
    );
    if (weave.mode === "krokbragd") {
      add("look", 6, 3.4, "loose", loose);
      const both = weave.warps.some((w) => w.sheds.length > 1);
      const around = [
        "Put a loose heddle on each U2 thread, in front of the peg heddles. It goes under the thread, with both ends above.",
        `Do the same for the U3 threads, behind the peg heddles.${both ? " The U2 threads in the edges get one here too." : ""}`,
      ];
      [0, 1].forEach((set) => {
        // The nearest first, where it is easiest to see
        const own = weave.warps
          .flatMap((w, i) => (w.sheds.includes(set + 1) ? [i] : []))
          .reverse();
        const first = add(
          "loop",
          2 * set,
          set ? 3.4 : 4.6,
          set ? "loops" : "loop",
          around[set],
        );
        const rest = add("loop", 2 * set + 1, 3.6, "loops", around[set]);
        own.forEach((thread, k) => {
          const start =
            rest.start + ((k - 1) / Math.max(1, own.length - 1)) * 2.3;
          lifters.push({
            thread,
            set,
            on: k ? { start, end: start + 1.3 } : first,
          });
        });
        drape.push(
          add(
            "drape",
            set,
            3.2,
            "loops",
            set
              ? "Tie these in a second bundle."
              : "Tie the ends in a bundle and drape it over the side.",
          ),
        );
      });
    }
    add("look", 2, 1.6, "whole", ready);
  });

  // --- Weaving
  const sheds: Script["sheds"] = [];
  const strips: Span[] = [];
  const picks: Span[] = [];
  const hands: Script["hands"] = [];
  let woven = NONE;
  /** The threads of a row are picked by hand, slowly the first few times. */
  const pickByHand = (p: number, shot: Shot): HandPick | null => {
    const { shed, flips } = weave.picks[pick(p)];
    if (!flips.length) return null;
    const sorted = [...flips].sort((a, b) => a - b);
    const pairs: number[][] = [];
    for (const t of sorted) {
      const last = pairs.at(-1);
      if (last?.length === 1 && last[0] === t - 1) last.push(t);
      else pairs.push([t]);
    }
    // The stick comes from the side where the shuttle is not
    if (p % 2) pairs.reverse();
    const [change, each, most] =
      HAND[Math.min(hands.filter(Boolean).length, 3)];
    const slot = Math.min(each, most / pairs.length);
    const seconds = change + slot * pairs.length + change;
    const span = add(
      "handpick",
      p,
      seconds,
      shot,
      hands.filter(Boolean).length < 3
        ? "Work a stick across the band, pair by pair: under the threads that should show, and over the rest."
        : "Every row of the pattern is picked by hand like this.",
    );
    return {
      base: liftFor(
        p,
        weave.warps.map((w) => w.sheds.includes(shed)),
      ),
      pairs: pairs.map((threads, k) => {
        const start = span.start + change + k * slot;
        return { threads, span: { start, end: start + slot } };
      }),
      span,
      out: { start: span.end - change, end: span.end },
    };
  };
  const view = lifters.length ? "loose" : "shed";
  const shed = (seconds: number, lift: Lift, caption: string) => {
    const span = add("shed", sheds.length, seconds + 0.7, view, caption);
    sheds.push({ start: span.start, end: span.start + seconds, lift });
  };
  inStage(
    "weave",
    "Weave",
    "The shed is now too small for the shuttle, so it is time to <em>advance</em> the band.",
    () => {
      const low = liftFor(0);
      const high = liftFor(1);
      const cardboard =
        "Slip in two strips of cardboard. They give the first row an edge to press against.";
      shed(
        1.4,
        low,
        weave.mode === "krokbragd"
          ? "Push the U2 and U3 threads down. The gap this opens is called a <em>shed</em>."
          : "Push the unheddled threads down. The gap this opens is called a <em>shed</em>.",
      );
      strips.push(add("strip", 0, 1.8, view, cardboard));
      shed(
        1.4,
        high,
        weave.mode === "krokbragd"
          ? "<em>Change sheds</em> by lifting the front bundle. Only the U2 threads rise."
          : "<em>Change sheds</em> by lifting the unheddled threads.",
      );
      strips.push(add("strip", 1, 1.8, view, cardboard));
      const full = "Keep weaving. Row by row, the pattern appears.";
      for (let p = 0; p < count; p++) {
        const seconds =
          p < 3 ? 5.5 : p < 5 ? (weave.mode === "krokbragd" ? 4.6 : 3.4) : PACE;
        const shot = p < 5 || p >= CLOSE_PICKS ? "weave" : "cloth";
        const hand = pickByHand(p, shot);
        hands.push(hand);
        // By then the threads have changed already
        const changed = hand ? seconds * CHANGE : 0;
        const step = add(
          "pick",
          p,
          seconds - changed,
          shot,
          p === 0
            ? "Pass the <em>shuttle</em> through and leave a tail."
            : p >= CLOSE_PICKS || (p >= 8 && !hand)
              ? full
              : p < 3
                ? "Change sheds, <em>beat</em> the last row down with the shuttle, then pass it on through."
                : p === 3 && weave.mode === "krokbragd"
                  ? "Lift the back bundle for the third shed. From here, repeat H1, U2, H1, U3."
                  : weave.picks[pick(p)].flips.length
                    ? "Then pass the shuttle through."
                    : "The shuttle's yarn, or <em>weft</em>, draws the threads together and hides between them.",
        );
        const start = step.start - changed;
        picks.push({ start, end: step.end });
        const from = hand?.span.start ?? start;
        sheds.push({
          start: from,
          end: hand?.pairs[0].span.start ?? start + seconds * CHANGE,
          lift: liftFor(p),
          ...(hand && { hand }),
        });
      }
      // Leave the last row pressed and the threads at rest
      woven = add("look", 3, 2.4, "cloth", full);
      sheds.push({ start: woven.start, end: woven.start + 0.7, lift: rest });
    },
  );

  // --- Moving the band along
  let clear = NONE;
  let loosen = NONE;
  let slide = NONE;
  let retighten = NONE;
  inStage("advance", "Advance", "", () => {
    const unlock =
      "Put the shuttle down, then unlock the tension peg and let it slide back.";
    const pull =
      "Pull the band toward you, around the start peg and under the loom. Then take out the cardboard.";
    const again =
      "Lock the tension peg again. Now there is room to weave more.";
    add("look", 5, 1.8, "weave", unlock, "tension");
    loosen = add("loosen", 0, 2, "weave", unlock, "tension");
    slide = add("slide", 0, 5, "weave", pull, "start");
    clear = add("clear", 0, 1.8, "weave", pull, "start");
    retighten = add("retighten", 0, 2, "weave", again, "tension");
    add("look", 4, 3, "whole", again);
  });

  return {
    weave,
    threads,
    colors,
    heddled,
    heddleOf,
    pitch,
    z,
    wovenZ,
    center,
    row,
    steps,
    stages,
    duration: now,
    hang,
    off,
    put,
    wind,
    together,
    steady: steadyAt,
    fold,
    tie,
    join,
    tighten,
    lifters,
    raise,
    drape,
    strips,
    picks,
    sheds,
    hands,
    over,
    woven,
    clear,
    loosen,
    slide,
    retighten,
  };
}

/** Parts of one row: the threads change, then the shuttle beats and passes. */
export const CHANGE = 0.22;
/** The shuttle slides in, beats the last row, and goes on through. */
export const ENTER = [0.22, 0.42] as const;
export const BEAT = [0.42, 0.53] as const;
export const LEAVE = [0.55, 0.68] as const;
export const PASS = [0.56, 0.96] as const;

export const progress = (t: number, { start, end }: Span) =>
  t <= start ? 0 : t >= end ? 1 : (t - start) / (end - start);

/** The same moment in another script for the same band. */
export function sameMoment(from: Script, to: Script, t: number): number {
  const at = from.stages.findLast((s) => s.start <= t) ?? from.stages[0];
  const start = to.stages.find((s) => s.id === at.id)?.start ?? 0;
  if (at.id !== "warp" || t < from.steady || !from.steady)
    return start + t - at.start;
  if (t >= from.join.start) return to.join.start + t - from.join.start;
  return to.steady;
}

/** The last step that has begun. */
export function stepAt(script: Script, t: number): number {
  let [lo, hi] = [0, script.steps.length - 1];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (script.steps[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
