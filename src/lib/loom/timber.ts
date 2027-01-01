import * as THREE from "three";

/**
 * Beech, worked out from where a point lies inside the plank, so the grain runs
 * lengthwise on every face and the ends show rings. `grain` is the lengthwise
 * axis of the part before it is moved; `seed` picks another piece of the tree.
 */
export function timber(
  grain: "x" | "y" | "z",
  seed: number,
  roughness = 0.6,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: "#c8ad90",
    roughness,
  });
  const axes = { x: "p.zyx", y: "p.xzy", z: "p.xyz" }[grain];
  material.customProgramCacheKey = () => `timber-${grain}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSeed = { value: seed };
    shader.vertexShader = `varying vec3 vWood;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvWood = position;",
    )}`;
    shader.fragmentShader = `
varying vec3 vWood;
uniform float uSeed;
float wHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float wNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
${shader.fragmentShader.replace(
  "#include <map_fragment>",
  `{
  vec3 p = vWood;
  // Lengthwise is z from here on
  p = ${axes} + vec3(uSeed * 3.7, uSeed * 1.9, uSeed * 11.);
  float px = max(length(fwidth(p.xy)), 1e-4);
  float wave = wNoise(vec3(p.xy * .22, p.z * .035)) * 2.6;
  // Growth rings around a heart well outside the plank
  float r = length(p.xy - vec2(uSeed * 3.7 - 7., uSeed * 1.9 - 9.)) * 1.7 + wave;
  float ring = fract(r);
  ring = smoothstep(0., .75, ring) * (1. - smoothstep(.86, 1., ring));
  ring = mix(.45, ring, 1. - smoothstep(.25, .8, px * 1.7));
  float fibre = wNoise(vec3(p.xy * 9., p.z * .35));
  float fine = wNoise(vec3(p.xy * 26., p.z * .9));
  // Short dark flecks, the mark of beech
  float fleck = smoothstep(.77, .9, wNoise(vec3(p.xy * 15., p.z * 1.7) + 40.)) * (1. - smoothstep(.05, .16, px));
  float board = wNoise(vec3(p.xy * .12, p.z * .02) + 9.);
  vec3 tone = mix(vec3(1.05, 1.045, 1.03), vec3(.86, .79, .71), ring * .55);
  tone *= 1. + (fibre - .5) * .12 * (1. - smoothstep(.08, .3, px)) + (fine - .5) * .1 * (1. - smoothstep(.03, .1, px)) + (board - .5) * .12;
  diffuseColor.rgb *= mix(tone, tone * vec3(.72, .6, .5), fleck * .6);
}`,
)}`;
  };
  return material;
}

/** Yarn too small for real plies: diagonal twist drawn once, along u, around v. */
export function plied(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const image = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const w = 0.5 + 0.5 * Math.cos(((x + y) / 64) * 2 * Math.PI);
      const v = 255 * (0.6 + 0.4 * Math.min(1, w * 1.8));
      image.data.set([v, v, v, 255], 4 * (64 * y + x));
    }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

class Path3 extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly f: (u: number, out: THREE.Vector3) => void) {
    super();
  }
  getPoint(u: number, out = new THREE.Vector3()) {
    this.f(u, out);
    return out;
  }
  // Even in u already, and much quicker than measuring
  getPointAt(u: number, out?: THREE.Vector3) {
    return this.getPoint(u, out);
  }
  getTangentAt(u: number, out?: THREE.Vector3) {
    return this.getTangent(u, out);
  }
}

/** A hand-wound ball: bundles of turns side by side, each bundle at a new slant. */
export function yarnBall(radius: number, yarn: number): THREE.BufferGeometry {
  const BUNDLES = 11;
  const TURNS = 7;
  const turns = BUNDLES * TURNS;
  const axes = Array.from({ length: BUNDLES + 1 }, (_, i) => {
    // Spread evenly over half the directions, in a jumbled order
    const k = (i * 7) % (BUNDLES + 1);
    const y = (k + 0.5) / (BUNDLES + 1);
    const a = k * 2.399963;
    const s = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
  });
  const [n, u, v] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  const curve = new Path3((t, out) => {
    const at = t * turns * 0.99999;
    const b = Math.floor(at / TURNS);
    const inside = at / TURNS - b;
    const w = THREE.MathUtils.smoothstep(inside, 0.88, 1);
    n.copy(axes[b])
      .lerp(axes[b + 1], w)
      .normalize();
    u.set(0, 0, 1).cross(n).normalize();
    v.crossVectors(n, u);
    const a = at * 2 * Math.PI;
    const side = (inside - 0.5) * TURNS * yarn * 2 * (1 - w);
    const r = radius + yarn * (0.2 + (b / BUNDLES) * 1.5);
    const flat = Math.sqrt(Math.max(0, r * r - side * side));
    out
      .set(0, 0, 0)
      .addScaledVector(u, Math.cos(a) * flat)
      .addScaledVector(v, Math.sin(a) * flat)
      .addScaledVector(n, side);
  });
  const g = new THREE.TubeGeometry(curve, turns * 28, yarn, 6);
  scaleU(g, (turns * 2 * Math.PI * radius) / (yarn * 7));
  return g;
}

/** Turns of yarn on a full shuttle: a layer on the wood, then one on top. */
const INNER = 11;
const OUTER = 8;
export const TURNS = INNER + OUTER;
const TURN_STEPS = 44;
/** Index entries for each turn, to draw only the ones still wound on. */
export const TURN_SIZE = TURN_STEPS * 6 * 6;

/**
 * Yarn wound lengthwise on a flat shuttle: along one face, through the notch,
 * back along the other face and through the other notch. `floor` is how far the
 * bottom of each notch is from the middle, and `mouth` half its width.
 */
export function woundYarn(
  { floor, mouth, thick }: { floor: number; mouth: number; thick: number },
  yarn: number,
): THREE.BufferGeometry {
  const lane = (turn: number) =>
    turn < INNER
      ? (turn - (INNER - 1) / 2) * 1.9
      : (turn - INNER - (OUTER - 1) / 2) * -1.9;
  const curve = new Path3((t, out) => {
    const at = Math.min(t * TURNS, TURNS - 1e-6);
    const turn = Math.floor(at);
    const u = at - turn;
    // Over to the next lane on the way back
    const next = Math.min(TURNS - 1, turn + 1);
    const over = THREE.MathUtils.smoothstep(u, 0.55, 0.95);
    const across = THREE.MathUtils.lerp(lane(turn), lane(next), over) * yarn;
    const layer = THREE.MathUtils.lerp(
      turn < INNER ? 0 : 1,
      next < INNER ? 0 : 1,
      over,
    );
    const high = thick / 2 + yarn * (1 + 1.7 * layer);
    // Along a face, then half a turn around the bottom of the notch
    const half = u < 0.5 ? 1 : -1;
    const v = (u % 0.5) * 2;
    const BEND = 0.14;
    let z = half * THREE.MathUtils.lerp(-floor, floor, v / (1 - BEND));
    let y = half * high;
    if (v > 1 - BEND) {
      const a = (Math.PI * (v - 1 + BEND)) / BEND;
      z = half * (floor + Math.sin(a) * yarn * (1 + 1.7 * layer));
      y = half * high * Math.cos(a);
    }
    // Side by side along the wood, gathered to fit through the notch
    const widest = ((INNER - 1) / 2) * 1.9 * yarn;
    const near = Math.min(1, Math.abs(z) / floor) ** 4;
    const x = across * THREE.MathUtils.lerp(1, (mouth - yarn) / widest, near);
    out.set(x, y, z);
  });
  const g = new THREE.TubeGeometry(curve, TURNS * TURN_STEPS, yarn, 6);
  // Not a whole number of twists, or they would line up from turn to turn
  scaleU(g, TURNS * (Math.round((4 * floor) / (yarn * 7)) + 0.618));
  return g;
}

function scaleU(g: THREE.BufferGeometry, k: number) {
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * k);
}
