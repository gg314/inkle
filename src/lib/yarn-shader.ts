/*
 * Draws the band as real yarn. Every thread is a round, two-ply cord that
 * travels up over the weft and back down under it; at each pixel the highest
 * thread wins, and light falls on the surface that results. Nothing is drawn
 * as an outline: the shapes of a warp-faced band come from cords crossing.
 *
 * Units are thread widths. `x` runs across the band, `y` along it.
 */
export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uThreads; // per thread: rgb, center x
uniform sampler2D uLifts;   // per thread and opening: up, center x, half width
uniform sampler2D uPicks;   // per visible pick: start y, opening
uniform sampler2D uFirst;   // per half unit of x: first thread that can reach it

uniform int uThreadCount;
uniform int uPickCount;
uniform vec2 uSize;      // device px
uniform float uUnit;     // device px per thread width
uniform vec2 uOrigin;    // device px of x = 0, y = 0
uniform bool uVertical;
uniform float uWidth;    // band width
uniform vec2 uRange;     // band ends along y, or a huge range
uniform vec3 uWeft;
uniform int uSamples;    // per side
uniform float uShadow;

out vec4 outColor;

const float LIFT = 0.36;   // how far a thread rises above the weft
const float DEPTH = 0.6;  // half the thickness of a cord
const float PI = 3.14159265;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float pickStart(int p) { return texelFetch(uPicks, ivec2(p, 0), 0).r; }

/** Pick under y, and how to blend its opening with the nearer neighbor. */
void locate(float y, out int a, out int b, out float t) {
  int lo = 0, hi = uPickCount - 1;
  for (int i = 0; i < 12 && lo < hi; i++) {
    int mid = (lo + hi + 1) / 2;
    if (pickStart(mid) <= y) lo = mid; else hi = mid - 1;
  }
  float c = 0.5 * (pickStart(lo) + pickStart(lo + 1));
  if (y < c) {
    a = max(0, lo - 1); b = lo;
    t = a == b ? 1.0 : (y - 0.5 * (pickStart(a) + pickStart(a + 1))) /
      (c - 0.5 * (pickStart(a) + pickStart(a + 1)));
  } else {
    a = lo; b = min(uPickCount - 1, lo + 1);
    t = a == b ? 0.0 : (y - c) / (0.5 * (pickStart(b) + pickStart(b + 1)) - c);
  }
}

struct Cord { float z; float side; float center; float half_; float up; };

/** Height of one thread at a point; z = -9 where it is not. */
Cord cord(int i, float x, float y, int a, int b, float t) {
  vec4 la = texelFetch(uLifts, ivec2(i, int(texelFetch(uPicks, ivec2(a, 0), 0).g)), 0);
  vec4 lb = texelFetch(uLifts, ivec2(i, int(texelFetch(uPicks, ivec2(b, 0), 0).g)), 0);
  // A cord lingers on top of the weft and crosses between picks quickly
  float s = 0.5 - 0.5 * cos(PI * t);
  Cord c;
  c.up = mix(la.r, lb.r, s);
  float ease = smoothstep(0.1, 0.9, t);
  c.center = mix(la.g, lb.g, ease);
  c.half_ = mix(la.b, lb.b, ease);
  // No two floats lie quite alike: some are plumper, some sit off center
  vec2 where = vec2(float(i) * 1.37, y * 0.55);
  float lean = noise(where) - 0.5;
  float plump = noise(where + 31.7) - 0.5;
  c.center += lean * 0.13;
  c.half_ *= 1.0 + plump * 0.16;
  c.side = (x - c.center) / c.half_;
  // Only the silhouette is fuzzy; fraying the middle would scratch the light
  if (uUnit > 14.0 && abs(c.side) > 0.8) {
    float fuzz = noise(vec2(y * 11.0 + x * 5.0, float(i) * 3.1)) - 0.5;
    c.side *= 1.0 + fuzz * 0.06 * smoothstep(0.8, 1.0, abs(c.side));
  }
  c.z = abs(c.side) >= 1.0
    ? -9.0
    : LIFT * c.up + plump * 0.16 + DEPTH * sqrt(1.0 - c.side * c.side);
  return c;
}

/** The highest surface at a point: a thread, the weft (-1) or nothing (-2). */
int top(vec2 p, out Cord best, out int a, out int b, out float t) {
  locate(p.y, a, b, t);
  best.z = -9.0;
  int found = -2;
  if (p.x > -1.0 && p.x < uWidth + 1.0) {
    int first = int(texelFetch(uFirst, ivec2(int(max(0.0, p.x) * 2.0), 0), 0).r);
    for (int k = 0; k < 9; k++) {
      int i = first + k;
      if (i >= uThreadCount) break;
      Cord c = cord(i, p.x, p.y, a, b, t);
      if (c.z > best.z) { best = c; found = i; }
    }
    // The weft lies between, and turns around the outermost threads
    int near = t < 0.5 ? a : b;
    float mid = 0.5 * (pickStart(near) + pickStart(near + 1));
    float across = clamp(p.x, 0.52, uWidth - 0.52);
    vec2 d = vec2(p.x - across, p.y - mid) / 0.36;
    float r = dot(d, d);
    if (r < 1.0) {
      float z = 0.36 * sqrt(1.0 - r) - 0.04;
      if (z > best.z) {
        best.z = z; best.side = d.y; best.center = mid; best.half_ = 0.36; best.up = 0.0;
        found = -1;
      }
    }
  }
  return found;
}

float surface(vec2 p) {
  Cord c; int a, b; float t;
  return top(p, c, a, b, t) == -2 ? -1.1 : c.z;
}

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }

vec4 shade(vec2 p, vec3 light) {
  Cord c; int a, b; float t;
  int id = p.y < uRange.x || p.y > uRange.y ? -2 : top(p, c, a, b, t);
  if (id == -2) {
    // Soft shadow on the table, falling away from the light
    vec2 q = p + light.xy * 0.75;
    float dx = max(max(0.3 - q.x, q.x - uWidth + 0.3), 0.0);
    float dy = max(max(uRange.x - q.y, q.y - uRange.y), 0.0);
    float d = length(vec2(dx, dy));
    float near = exp(-d * 1.9) * 0.62 + exp(-d * 0.55) * 0.2;
    return vec4(0.05, 0.025, 0.01, near * uShadow);
  }

  // Detail smaller than a couple of pixels turns to noise, so let it fade
  float plyFade = smoothstep(4.0, 12.0, uUnit);
  float fluffFade = smoothstep(5.0, 16.0, uUnit);
  float fiberFade = smoothstep(9.0, 28.0, uUnit);

  vec3 base = id >= 0 ? texelFetch(uThreads, ivec2(id, 0), 0).rgb : uWeft;
  float seed = id >= 0 ? float(id) * 7.31 : 3.7;
  // (along the cord, around the cord)
  float run = id >= 0 ? p.y : p.x;
  float around = asin(clamp(c.side, -1.0, 1.0));

  // Normal of the bare cord: round across, sloping where it dives
  float e = 0.02;
  float slope = 0.0;
  if (id >= 0) {
    int a2, b2; float t2;
    locate(p.y + e, a2, b2, t2);
    Cord n = cord(id, p.x, p.y + e, a2, b2, t2);
    if (n.z > -8.0) slope = clamp((n.z - c.z) / e, -1.6, 1.6)
      * (1.0 - smoothstep(0.78, 0.9, abs(c.side)));
  }
  float tilt = clamp(c.side / sqrt(max(0.05, 1.0 - c.side * c.side)), -2.6, 2.6) * DEPTH / c.half_;

  // Two plies wound around each other, each a bundle of fine fibers
  float wander = (noise(vec2(run * 0.8, seed)) - 0.5) * 1.5;
  float wind = run * 4.3 - around * 2.3 + seed + wander;
  float lobe = abs(cos(wind));            // 1 on the crown of a ply, 0 in the groove
  float dLobe = -sin(wind) * sign(cos(wind));
  float groove = 1.0 - smoothstep(0.0, 0.75, lobe);
  // Fibers follow the ply, splay a little, and never line up perfectly
  float drift = noise(vec2(run * 0.9 + seed, around * 0.8)) * 2.2;
  // Measured along and across the fibers of a ply
  vec2 f = vec2(run * 0.9 + around * 0.7, around * 7.0 - run * 6.0 + drift + seed * 3.0);
  // Finer strands come into view as you move closer
  float close = smoothstep(26.0, 70.0, uUnit);
  float fiber = noise(f * vec2(1.3, 2.2)) * 0.5
    + noise(f * vec2(1.9, 5.3) + 9.0) * mix(0.5, 0.3, close)
    + noise(f * vec2(2.7, 12.0) + 21.0) * 0.2 * close - 0.5;
  vec2 g = f + vec2(0.0, 0.08);
  float fiber2 = noise(g * vec2(1.3, 2.2)) * 0.5
    + noise(g * vec2(1.9, 5.3) + 9.0) * mix(0.5, 0.3, close)
    + noise(g * vec2(2.7, 12.0) + 21.0) * 0.2 * close - 0.5;
  float grain = (fiber2 - fiber) * 3.0 * fiberFade;
  // Coarser lumps, still visible when the single fibers are not
  float fluff = noise(vec2(run * 5.0 + seed, around * 3.1 - run * 2.0)) - 0.5;
  float fluff2 = noise(vec2(run * 5.0 + seed + 0.3, around * 3.1 - run * 2.0 + 0.3)) - 0.5;
  float lump = (fluff2 - fluff) * 0.9 * fluffFade;

  float bumpAlong = dLobe * 0.62 * plyFade + lump;
  float bumpAcross = -dLobe * 0.52 * plyFade + grain + lump;
  vec3 n = id >= 0
    ? normalize(vec3(tilt * 0.8 - bumpAcross, -slope * 0.9 - bumpAlong, 1.0))
    : normalize(vec3(-bumpAlong, tilt * 0.8 - bumpAcross, 1.0));

  // Light: a window up to the left, fill from the room
  float sun = dot(n, light);
  float wrapped = max(0.0, (sun + 0.35) / 1.35);
  float sky = 0.5 + 0.5 * n.z;

  // Shadow from neighbors standing higher toward the light
  float block = 0.0;
  for (int k = 1; k <= 3; k++) {
    float d = float(k) * 0.17;
    float h = surface(p + light.xy / max(0.4, length(light.xy)) * d);
    block = max(block, (h - c.z - d * 0.85) * (1.25 - 0.25 * float(k)));
  }
  float shadow = 1.0 - 0.62 * smoothstep(0.0, 0.34, block);

  // Crevices between cords gather darkness
  float open = smoothstep(0.12, 0.88, c.z);
  float edge = 1.0 - pow(abs(c.side), 5.0) * 0.55;
  // Nothing stands beside the outermost cords to keep the light off
  float rim = 1.0 - smoothstep(0.35, 1.3, min(p.x, uWidth - p.x));
  open = max(open, 0.75 * rim);
  if (id < 0) open = 0.6;
  float ao = mix(0.13, 1.0, open) * edge * (1.0 - 0.5 * groove * groove * plyFade);

  // Dye never takes evenly, and plies differ a little
  float dye = 1.0 + (noise(vec2(run * 0.9, seed * 1.7)) - 0.5) * 0.16
    + (hash(vec2(seed, 4.0)) - 0.5) * 0.07
    + fluff * 0.16 * fluffFade
    + fiber * 0.62 * fiberFade;
  vec3 albedo = base * dye;
  // Even black yarn reflects a little; without this it has no shape
  albedo = albedo * 0.965 + 0.012;

  vec3 key = vec3(1.0, 0.95, 0.87) * 1.3 * wrapped * shadow;
  vec3 fill = vec3(0.86, 0.93, 1.0) * 0.34 * sky;
  vec3 lit = albedo * (key + fill) * ao;
  // Light that bounced inside a crevice takes on more of the color
  lit = mix(lit * mix(vec3(1.0), albedo / max(0.08, max(albedo.r, max(albedo.g, albedo.b))), 0.45), lit, open);

  // Cotton has a broad, silky sheen that breaks up along the fibers
  vec3 halfway = normalize(light + vec3(0.0, 0.0, 1.0));
  float gloss = pow(max(0.0, dot(n, halfway)), 22.0);
  lit += vec3(1.0, 0.97, 0.92) * gloss * 0.035 * shadow * ao * (0.75 + fiber * 1.4 * fiberFade);

  // Loose fibers wander over the surface and catch the light
  float hairs = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 q = p * vec2(1.5 + fk * 0.5, 1.1 + fk * 0.3) + vec2(fk * 17.0, fk * 5.0);
    float line = abs(noise(q + noise(q * 1.7) * 0.9) - 0.5);
    float width = 0.0035 + 0.35 / uUnit * 0.012;
    hairs += (1.0 - smoothstep(width * 0.4, width * 1.6, line))
      * smoothstep(0.5, 0.75, noise(q * 1.9 + 40.0));
  }
  lit = mix(lit, base * 0.75 + 0.16, min(1.0, hairs) * 0.42 * fiberFade * shadow);

  // Cloth in a photograph is never as pure as a paint chip
  float gray = dot(lit, vec3(0.2126, 0.7152, 0.0722));
  lit = mix(vec3(gray), lit, 0.9);

  return vec4(lit, 1.0);
}

void main() {
  // Fixed to the band, across the twist, so the plies always catch it
  vec3 light = normalize(vec3(-0.6, 0.52, 0.74));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < uSamples; i++)
    for (int j = 0; j < uSamples; j++) {
      vec2 at = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y)
        + (vec2(i, j) + 0.5) / float(uSamples) - 0.5;
      vec2 p = uVertical
        ? vec2(at.x - uOrigin.x, uOrigin.y - at.y) / uUnit
        : vec2(at.y - uOrigin.x, at.x - uOrigin.y) / uUnit;
      vec4 s = shade(p, light);
      sum += vec4(s.rgb * s.a, s.a);
    }
  sum /= float(uSamples * uSamples);
  vec3 c = sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(c * sum.a, sum.a);
}`;
