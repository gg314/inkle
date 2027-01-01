import type { Surface } from "@/lib/geometry";
import type { BandView } from "@/lib/render-band";
import { FRAGMENT, VERTEX } from "@/lib/yarn-shader";

/*
 * One GPU context shared by every preview on the page: browsers allow only a
 * few, and the gallery shows dozens of bands. Each picture is drawn here and
 * then copied to its own canvas.
 */
type Band = {
  threads: WebGLTexture;
  lifts: WebGLTexture;
  picks: WebGLTexture;
  first: WebGLTexture;
  /** Row of `lifts` for each distinct opening. */
  rows: Map<boolean[], number>;
};

type Renderer = {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  uniform: (name: string) => WebGLUniformLocation | null;
  bands: Map<Surface, Band>;
  max: number;
};

let renderer: Renderer | null | undefined;

function create(): Renderer | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (import.meta.env.DEV) {
      const log = gl.getShaderInfoLog(shader);
      if (log) console.error(log);
    }
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a hook
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const uniform = (name: string) => {
    if (!uniforms.has(name))
      uniforms.set(name, gl.getUniformLocation(program, name));
    return uniforms.get(name) ?? null;
  };
  ["uThreads", "uLifts", "uPicks", "uFirst"].forEach((name, i) => {
    gl.uniform1i(uniform(name), i);
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    // Start again on the next picture
    e.preventDefault();
    renderer = undefined;
  });
  return {
    gl,
    canvas,
    uniform,
    bands: new Map(),
    max: Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)),
  };
}

function getRenderer() {
  if (renderer === undefined) {
    try {
      renderer = create();
    } catch {
      renderer = null;
    }
  }
  return renderer;
}

export const canRenderYarn = () => getRenderer() !== null;

const linear = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as [
    number,
    number,
    number,
  ];
};
/** How far the selvedge pulls in, in thread widths. */
const TUCK = 0.24;
const SPREAD = 0.17;

const UNDYED = "#e9e4d8";

function upload(
  gl: WebGL2RenderingContext,
  unit: number,
  texture: WebGLTexture,
  width: number,
  height: number,
  data: Float32Array,
) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA32F,
    width,
    height,
    0,
    gl.RGBA,
    gl.FLOAT,
    data,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function bandFor(r: Renderer, surface: Surface): Band {
  const known = r.bands.get(surface);
  if (known) {
    r.bands.delete(surface);
    r.bands.set(surface, known);
    return known;
  }
  const { gl } = r;
  const { warps, picks } = surface.weave;
  const n = warps.length;
  const xs = surface.centers;

  const threads = new Float32Array(n * 4);
  warps.forEach((w, i) => {
    threads.set([...linear(w.color?.hex ?? UNDYED), xs[i]], i * 4);
  });

  const rows = new Map<boolean[], number>();
  for (let p = 0; p < picks.length; p++) {
    const lift = surface.liftAt(p);
    if (lift && !rows.has(lift) && rows.size < r.max) rows.set(lift, rows.size);
  }
  const lifts = new Float32Array(n * rows.size * 4);
  for (const [lift, row] of rows) {
    const room = surface.roomFor(lift);
    for (let i = 0; i < n; i++) {
      let [left, right] = lift[i] ? room[i] : [xs[i] - 0.5, xs[i] + 0.5];
      // The weft turns around the edge thread and draws it in when it is
      // down; the raised thread beside it moves out into the space
      if (i === 0 && !lift[0]) {
        left += TUCK;
        right += TUCK;
      } else if (i === 1 && !lift[0]) left -= SPREAD;
      if (i === n - 1 && !lift[n - 1]) {
        left -= TUCK;
        right -= TUCK;
      } else if (i === n - 2 && !lift[n - 1]) right += SPREAD;
      // Cords press into each other, so each is a little wider than its room
      lifts.set(
        [lift[i] ? 1 : -1, (left + right) / 2, ((right - left) / 2) * 1.12],
        (row * n + i) * 4,
      );
    }
  }

  const cells = Math.ceil(surface.width * 2) + 3;
  const first = new Float32Array(cells * 4);
  for (let c = 0, i = 0; c < cells; c++) {
    while (i < n - 1 && xs[i] < c / 2 - 1.05) i++;
    first[c * 4] = i;
  }

  const band: Band = {
    threads: gl.createTexture(),
    lifts: gl.createTexture(),
    picks: gl.createTexture(),
    first: gl.createTexture(),
    rows,
  };
  upload(gl, 0, band.threads, n, 1, threads);
  upload(gl, 1, band.lifts, n, rows.size, lifts);
  upload(gl, 3, band.first, cells, 1, first);
  r.bands.set(surface, band);
  for (const [old, b] of r.bands) {
    if (r.bands.size <= 80) break;
    for (const t of [b.threads, b.lifts, b.picks, b.first]) gl.deleteTexture(t);
    r.bands.delete(old);
  }
  return band;
}

/**
 * Draw a band as yarn onto a 2D canvas that is already the right size.
 * `quality` is the samples per side of each pixel. False if there is no GPU.
 */
export function renderYarn(
  target: CanvasRenderingContext2D,
  v: BandView,
  quality: number,
  /** Below 1 draws fewer pixels and stretches them, for slow machines. */
  scale = 1,
): boolean {
  const r = getRenderer();
  if (!r) return false;
  const { gl, canvas, uniform } = r;
  const { surface } = v;
  const dpr = v.dpr * scale;
  const width = Math.min(r.max, Math.round(v.width * dpr));
  const height = Math.min(r.max, Math.round(v.height * dpr));
  if (surface.weave.warps.length > r.max) return false;
  const vertical = v.orientation === "vertical";
  const band = bandFor(r, surface);

  // Only the picks in view, measured from a nearby origin to stay precise
  const run = vertical ? v.height : v.width;
  const from = -v.along / v.px;
  const to = (run - v.along) / v.px;
  const total = surface.weave.picks.length;
  let p0 = surface.pickAt(from) - 2;
  let p1 = surface.pickAt(to) + 3;
  if (!v.endless) {
    p0 = Math.min(total - 1, Math.max(0, p0));
    p1 = Math.min(total, Math.max(p0 + 1, p1));
  }
  p1 = Math.min(p1, p0 + r.max - 2);
  const zero = Math.floor(surface.pickStart(p0) / 1024) * 1024;
  const count = Math.max(1, p1 - p0);
  const picks = new Float32Array((count + 1) * 4);
  for (let i = 0; i <= count; i++) {
    const lift = surface.liftAt(
      Math.min(p0 + i, v.endless ? p0 + i : total - 1),
    );
    picks[i * 4] = surface.pickStart(p0 + i) - zero;
    picks[i * 4 + 1] = (lift && band.rows.get(lift)) ?? 0;
  }

  if (canvas.width < width || canvas.height < height) {
    canvas.width = Math.max(canvas.width, width);
    canvas.height = Math.max(canvas.height, height);
  }
  const bind = (unit: number, texture: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  };
  bind(0, band.threads);
  bind(1, band.lifts);
  upload(gl, 2, band.picks, count + 1, 1, picks);
  bind(3, band.first);

  const top = canvas.height - height;
  gl.viewport(0, top, width, height);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, top, width, height);
  gl.uniform1i(uniform("uThreadCount"), surface.weave.warps.length);
  gl.uniform1i(uniform("uPickCount"), count);
  gl.uniform2f(uniform("uSize"), width, canvas.height);
  const unit = v.px * dpr;
  gl.uniform1f(uniform("uUnit"), unit);
  const along = (v.along + zero * v.px) * dpr;
  gl.uniform2f(
    uniform("uOrigin"),
    v.across * dpr,
    vertical ? height - along : along,
  );
  gl.uniform1i(uniform("uVertical"), vertical ? 1 : 0);
  gl.uniform1f(uniform("uWidth"), surface.width);
  gl.uniform2f(
    uniform("uRange"),
    v.endless ? -1e6 : -zero,
    v.endless ? 1e6 : surface.length - zero,
  );
  gl.uniform3f(uniform("uWeft"), ...linear(v.weft));
  gl.uniform1i(uniform("uSamples"), quality);
  gl.uniform1f(uniform("uShadow"), v.shadow ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  target.setTransform(1, 0, 0, 1, 0, 0);
  target.clearRect(0, 0, target.canvas.width, target.canvas.height);
  const { width: w, height: h } = target.canvas;
  target.drawImage(canvas, 0, 0, width, height, 0, 0, w, h);
  // Do not hold on to the memory of one large export
  if (width * height > 12e6) {
    canvas.width = 1;
    canvas.height = 1;
  }
  return true;
}
