import type { Float, Surface } from "@/lib/geometry";

export type Orientation = "vertical" | "horizontal";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const EMPTY = "#f4f2ee";

/** Path of a float in band coordinates: x along the band, y across it. */
function trace(ctx: Ctx, f: Float, px: number) {
  ctx.beginPath();
  f.points.forEach(([x, y], i) => {
    if (i) ctx.lineTo(y * px, x * px);
    else ctx.moveTo(y * px, x * px);
  });
  ctx.closePath();
}

const shadings = new Map<string, HTMLCanvasElement>();

/**
 * Light and twist for one float shape, as a see-through image. A band has only
 * a handful of shapes, so drawing each once is far cheaper than thousands of
 * gradients.
 */
function shading(f: Float, px: number): HTMLCanvasElement {
  const key = `${px}:${f.points
    .map(([x, y]) => `${(x - f.x0).toFixed(2)},${(y - f.y0).toFixed(2)}`)
    .join(" ")}`;
  const known = shadings.get(key);
  if (known) return known;
  const width = (f.y1 - f.y0) * px;
  const height = (f.x1 - f.x0) * px;
  const image = document.createElement("canvas");
  image.width = Math.ceil(width) + 1;
  image.height = Math.ceil(height) + 1;
  const ctx = image.getContext("2d");
  if (ctx) {
    ctx.beginPath();
    f.points.forEach(([x, y], i) => {
      if (i) ctx.lineTo((y - f.y0) * px, (x - f.x0) * px);
      else ctx.moveTo((y - f.y0) * px, (x - f.x0) * px);
    });
    ctx.clip();
    if (px >= 7) {
      ctx.strokeStyle = "rgba(0,0,0,.13)";
      ctx.lineWidth = px * 0.09;
      ctx.beginPath();
      for (let x = -px; x < width; x += px * 0.55) {
        ctx.moveTo(x, height);
        ctx.lineTo(x + px * 0.75, 0);
      }
      ctx.stroke();
    }
    // Light across the thread, then shadow where it dives under the weft
    const round = ctx.createLinearGradient(0, 0, 0, height);
    round.addColorStop(0, "rgba(0,0,0,.34)");
    round.addColorStop(0.24, "rgba(0,0,0,.05)");
    round.addColorStop(0.42, "rgba(255,255,255,.24)");
    round.addColorStop(0.62, "rgba(255,255,255,.03)");
    round.addColorStop(1, "rgba(0,0,0,.4)");
    ctx.fillStyle = round;
    ctx.fillRect(0, 0, image.width, image.height);
    const dive = Math.min(0.45, (px * 0.75) / width);
    const ends = ctx.createLinearGradient(0, 0, width, 0);
    ends.addColorStop(0, "rgba(0,0,0,.42)");
    ends.addColorStop(dive, "rgba(0,0,0,0)");
    ends.addColorStop(1 - dive, "rgba(0,0,0,0)");
    ends.addColorStop(1, "rgba(0,0,0,.42)");
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, image.width, image.height);
  }
  if (shadings.size > 600) shadings.clear();
  shadings.set(key, image);
  return image;
}

/** Draw floats as rounded yarn. Very small bands skip the shading. */
export function drawFloats(
  ctx: Ctx,
  floats: Float[],
  px: number,
  shade: boolean,
) {
  const rounded = shade && px >= 2.5;
  for (const f of floats) {
    trace(ctx, f, px);
    ctx.fillStyle = f.hex ?? EMPTY;
    ctx.fill();
    // Same-color hairline closes antialiasing gaps between neighbors
    ctx.strokeStyle = f.hex ?? "#d8d4cc";
    ctx.lineWidth = f.hex ? 0.6 : 1;
    ctx.stroke();
    if (rounded) ctx.drawImage(shading(f, px), f.y0 * px, f.x0 * px);
  }
}

export type BandView = {
  surface: Surface;
  weft: string;
  /** Finite bands show their length; endless ones fill the view. */
  endless: boolean;
  orientation: Orientation;
  shade: boolean;
  /** Size of one thread in CSS pixels. */
  px: number;
  /** CSS position of the band's edge across the view. */
  across: number;
  /** CSS position of pick 1, measured along the direction of weaving. */
  along: number;
  width: number;
  height: number;
  dpr: number;
  shadow?: boolean;
};

const tiles = new WeakMap<Surface, Map<string, HTMLCanvasElement>>();

/** One cycle of an endless band, drawn once and then repeated as an image. */
function cycleTile(v: BandView): HTMLCanvasElement {
  const key = `${v.px * v.dpr}|${v.shade}|${v.weft}`;
  let bySize = tiles.get(v.surface);
  if (!bySize) {
    bySize = new Map();
    tiles.set(v.surface, bySize);
  }
  const cached = bySize.get(key);
  if (cached) return cached;
  const px = v.px * v.dpr;
  const { surface } = v;
  // Several cycles per tile keep whole-pixel rounding invisible
  const cycles = Math.min(
    16,
    Math.max(1, Math.ceil(64 / (surface.length * px))),
  );
  const length = surface.length * cycles;
  const tile = document.createElement("canvas");
  tile.width = Math.max(1, Math.round(length * px));
  tile.height = Math.max(1, Math.ceil(surface.width * px));
  const ctx = tile.getContext("2d");
  if (ctx) {
    ctx.scale(tile.width / (length * px), 1);
    drawWeft(ctx, v.weft, 0, length, surface.width, px);
    drawFloats(ctx, surface.floats(0, length), px, v.shade);
  }
  if (bySize.size > 3) bySize.clear();
  bySize.set(key, tile);
  return tile;
}

function drawWeft(
  ctx: Ctx,
  weft: string,
  from: number,
  to: number,
  width: number,
  px: number,
) {
  ctx.fillStyle = weft;
  ctx.fillRect(from * px, 0.3 * px, (to - from) * px, (width - 0.6) * px);
  ctx.fillStyle = "rgba(0,0,0,.28)";
  ctx.fillRect(from * px, 0.3 * px, (to - from) * px, (width - 0.6) * px);
}

/** Length of a cached piece of a finite band, in device pixels. */
const STRIP = 512;
const strips = new WeakMap<Surface, Map<string, HTMLCanvasElement>>();

/** Piece `index` of a finite band. Scrolling then only copies images. */
function strip(v: BandView, index: number): HTMLCanvasElement {
  const px = v.px * v.dpr;
  const key = `${px}|${v.shade}|${v.weft}|${index}`;
  let cache = strips.get(v.surface);
  if (!cache) {
    cache = new Map();
    strips.set(v.surface, cache);
  }
  let image = cache.get(key);
  if (image) {
    // Move to the back of the queue
    cache.delete(key);
    cache.set(key, image);
    return image;
  }
  image = document.createElement("canvas");
  image.width = STRIP;
  image.height = Math.max(1, Math.ceil(v.surface.width * px));
  const ctx = image.getContext("2d");
  if (ctx) {
    const from = (index * STRIP) / px;
    const to = Math.min(v.surface.length, ((index + 1) * STRIP) / px);
    ctx.translate(-index * STRIP, 0);
    drawWeft(ctx, v.weft, from, to, v.surface.width, px);
    drawFloats(ctx, v.surface.floats(from, to), px, v.shade);
  }
  cache.set(key, image);
  for (const old of cache.keys()) {
    if (cache.size <= 16) break;
    cache.delete(old);
  }
  return image;
}

/** Paint the visible part of a band. Pick 1 is at the left, or the bottom. */
export function paintBand(ctx: CanvasRenderingContext2D, v: BandView) {
  const { surface, px, dpr } = v;
  const vertical = v.orientation === "vertical";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, v.width, v.height);
  // Band coordinates: x along, y across. Vertical is a quarter turn, not a flip
  if (vertical) ctx.transform(0, -1, 1, 0, 0, v.height);
  const view = vertical ? v.height : v.width;
  const bandPx = surface.width * px;
  const from = v.endless ? 0 : Math.max(0, v.along);
  const to = v.endless ? view : Math.min(view, v.along + surface.length * px);
  if (to <= from) return;

  if (v.shadow) {
    ctx.save();
    ctx.shadowColor = "rgba(30,15,5,.55)";
    ctx.shadowBlur = 14 * dpr;
    ctx.shadowOffsetY = 3 * dpr;
    ctx.fillStyle = v.weft;
    const over = v.endless ? 30 : 0;
    ctx.fillRect(
      from - over,
      v.across + px * 0.4,
      to - from + 2 * over,
      bandPx - px * 0.8,
    );
    ctx.restore();
  }
  ctx.save();
  if (v.endless) {
    const tile = cycleTile(v);
    const w = tile.width / dpr;
    const h = tile.height / dpr;
    const offset = ((v.along % w) + w) % w;
    ctx.imageSmoothingEnabled = false;
    const y = Math.round(v.across * dpr) / dpr;
    for (let x = offset - w; x < view; x += w) ctx.drawImage(tile, x, y, w, h);
  } else {
    const start = Math.round(v.along * dpr);
    const y = Math.round(v.across * dpr) / dpr;
    const first = Math.max(0, Math.floor((from * dpr - start) / STRIP));
    const last = Math.floor((to * dpr - start - 1) / STRIP);
    for (let i = first; i <= last; i++) {
      const image = strip(v, i);
      ctx.drawImage(
        image,
        (start + i * STRIP) / dpr,
        y,
        STRIP / dpr,
        image.height / dpr,
      );
    }
  }
  ctx.restore();
}
