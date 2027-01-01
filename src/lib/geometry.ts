import { liftPlan, SAME_SHED, unchangedShare, type Weave } from "@/lib/weave";

/*
 * Shape of the woven surface, shared by the screen and the PDF.
 * Units: one thread width. `x` runs across the band, `y` along it (pick 1 at 0).
 * A float is one thread on top for one or more picks in a row.
 */
export type Float = {
  warp: number;
  hex: string | null;
  points: [number, number][];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

export type Surface = {
  width: number;
  /** Length of the picks, or of one cycle when endless. */
  length: number;
  floats: (from: number, to: number) => Float[];
  /** Thread on top at a point, or null where the weft shows. */
  threadAt: (x: number, y: number) => number | null;
  pickAt: (y: number) => number;
  pickStart: (pick: number) => number;
  /** For the yarn renderer: the threads, and how each pick opens them. */
  weave: Weave;
  centers: number[];
  liftAt: (pick: number) => boolean[] | undefined;
  /** Room of each raised thread, as [left, right]. */
  roomFor: (lift: boolean[]) => [number, number][];
};

const PITCH = { basic: 1.875, krokbragd: 2.68 };

export function buildSurface(weave: Weave): Surface {
  const plan = liftPlan(weave);
  const count = plan.length;
  const n = weave.warps.length;
  const pitch = PITCH[weave.mode];

  // Thread centers across the band
  let shedOne = 0;
  const xs = weave.warps.map((w, i) => {
    if (weave.mode === "basic") return i / 2 + 0.5;
    if (w.row === 0) return shedOne++ + 0.5;
    return shedOne;
  });
  const width =
    weave.mode === "basic" ? (n + 1) / 2 : Math.max(shedOne, xs[n - 1] ?? 1);

  const at = (p: number) =>
    weave.endless ? plan[((p % count) + count) % count] : plan[p];

  // Picks that share an opening pack together, as they would on the loom
  const starts = [0];
  for (let p = 0; p < count; p++) {
    const prev = weave.endless || p > 0 ? at(p - 1) : undefined;
    const squash = prev && unchangedShare(prev, plan[p]) > SAME_SHED;
    starts.push(starts[p] + pitch * (squash ? 0.45 : 1));
  }
  const length = starts[count];
  const startOf = (p: number) =>
    weave.endless
      ? Math.floor(p / count) * length + starts[((p % count) + count) % count]
      : starts[Math.min(count, Math.max(0, p))];
  const pickAt = (y: number) => {
    const turns = weave.endless ? Math.floor(y / length) : 0;
    const rest = y - turns * length;
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= rest) lo = mid;
      else hi = mid - 1;
    }
    return turns * count + lo;
  };

  // Room each raised thread has, set by its raised neighbours
  const spans = new Map<boolean[], [number, number][]>();
  const spanFor = (up: boolean[]) => {
    let result = spans.get(up);
    if (result) return result;
    result = Array(n);
    const raised = up.flatMap((u, i) => (u ? [i] : []));
    raised.forEach((i, k) => {
      const reach = (j: number | undefined) =>
        j === undefined ? 0.5 : Math.min(0.8, Math.abs(xs[j] - xs[i]) / 2);
      (result as [number, number][])[i] = [
        xs[i] - reach(raised[k - 1]),
        xs[i] + reach(raised[k + 1]),
      ];
    });
    spans.set(up, result);
    return result;
  };

  const floats = (from: number, to: number) => {
    const first = pickAt(from) - 1;
    const last = pickAt(to) + 1;
    const lo = weave.endless ? first : Math.max(0, first);
    const hi = weave.endless ? last : Math.min(count - 1, last);
    const out: Float[] = [];
    for (let i = 0; i < n; i++) {
      let p = lo;
      // Begin at the true start of a float already under way
      const limit = lo - count;
      while (p > limit && at(p)?.[i] && at(p - 1)?.[i]) p--;
      while (p <= hi) {
        if (!at(p)?.[i]) {
          p++;
          continue;
        }
        let end = p;
        while (at(end + 1)?.[i] && end - p < count) end++;
        out.push(shape(i, p, end));
        p = end + 1;
      }
    }
    return out;
  };

  const shape = (i: number, a: number, b: number): Float => {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    let x0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    for (let p = a; p <= b; p++) {
      const y = startOf(p);
      const h = startOf(p + 1) - y;
      const [l, r] = spanFor(at(p))[i];
      x0 = Math.min(x0, l);
      x1 = Math.max(x1, r);
      left.push([l, y + h / 6], [l, y + (5 * h) / 6]);
      right.push([r, y + h / 6], [r, y + (5 * h) / 6]);
    }
    const startH = startOf(a + 1) - startOf(a);
    const endH = startOf(b + 1) - startOf(b);
    const y0 = startOf(a) - startH / 6;
    const y1 = startOf(b + 1) + endH / 6;
    return {
      warp: i,
      hex: weave.warps[i].color?.hex ?? null,
      points: [[xs[i], y0], ...right, [xs[i], y1], ...left.reverse()],
      x0,
      x1,
      y0,
      y1,
    };
  };

  return {
    width,
    length,
    floats,
    pickAt,
    pickStart: startOf,
    weave,
    centers: xs,
    liftAt: at,
    roomFor: spanFor,
    threadAt: (x, y) => {
      const up = at(pickAt(y));
      if (!up) return null;
      const span = spanFor(up);
      const hit = span.findIndex((s) => s && x >= s[0] && x < s[1]);
      return hit < 0 ? null : hit;
    },
  };
}
