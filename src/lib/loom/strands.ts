import * as THREE from "three";

/*
 * Many lengths of yarn drawn in one go. Each row of the texture holds one
 * yarn's points (x, y, z, distance along it). The vertex shader makes the half
 * of the yarn that faces the viewer, and the fragment shader rounds it off and
 * twists its plies. It patches three's own material, so lights and shadows just work.
 */
const VERTEX = /* glsl */ `
uniform sampler2D uPoints;
uniform float uCount;
attribute vec2 aRing;
attribute float aRow;
attribute float aRadius;
attribute vec3 aTint;
varying vec3 vTint;
varying vec3 vSide;
varying vec3 vAlong;
varying vec2 vYarn;
varying float vRadius;
vec3 yarnPoint;
vec3 yarnSide;
void yarn() {
  int i = int(aRing.x);
  int row = int(aRow);
  int last = int(uCount) - 1;
  vec4 p = texelFetch(uPoints, ivec2(i, row), 0);
  vec3 a = texelFetch(uPoints, ivec2(max(i - 1, 0), row), 0).xyz;
  vec3 b = texelFetch(uPoints, ivec2(min(i + 1, last), row), 0).xyz;
  vec3 along = b - a;
  along = dot(along, along) < 1e-9 ? vec3(1., 0., 0.) : normalize(along);
  vec3 view = isOrthographic
    ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])
    : normalize(cameraPosition - p.xyz);
  vec3 side = cross(along, view);
  side = dot(side, side) < 1e-7 ? vec3(0., 0., 1.) : normalize(side);
  vec3 front = normalize(cross(side, along));
  if (dot(front, view) < 0.) front = -front;
  yarnSide = side * aRing.y + front * sqrt(max(0., 1. - aRing.y * aRing.y));
  yarnPoint = p.xyz + yarnSide * aRadius;
  vSide = side;
  vAlong = along;
  vTint = aTint;
  vRadius = aRadius;
  vYarn = vec2(aRing.y, p.w / aRadius + aRow * 7.3);
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vTint;
varying vec3 vSide;
varying vec3 vAlong;
varying vec2 vYarn;
varying float vRadius;
uniform float uTwist;
`;

const SHADE = /* glsl */ `
{
  float across = clamp(vYarn.x, -1., 1.);
  vec3 along = normalize(vAlong);
  vec3 side = normalize(vSide);
  vec3 front = normalize(cross(side, along));
  if ((viewMatrix * vec4(front, 0.)).z < 0.) front = -front;
  vec3 round = side * across + front * sqrt(max(0., 1. - across * across));
  // Plies wind around the yarn, and fade out when they get too small to see
  vec3 ref = abs(along.z) > .8 ? vec3(1., 0., 0.) : vec3(0., 0., 1.);
  vec3 u = normalize(cross(along, ref));
  vec3 v = cross(along, u);
  float around = atan(dot(round, v), dot(round, u));
  float turn = 2. * around + vYarn.y * uTwist;
  float seen = 1. - smoothstep(.6, 2., fwidth(vYarn.y * uTwist));
  vec3 lean = normalize(cross(along, round) + along * .5);
  normal = normalize((viewMatrix * vec4(round + lean * sin(turn) * .45 * seen, 0.)).xyz);
  float groove = smoothstep(-1., -.2, cos(turn));
  float hairs = .95 + .05 * sin(turn * 6. + 3. * sin(vYarn.y * 1.7));
  float shade = mix(1., (.62 + .38 * groove) * hairs, seen);
  shade *= .45 + .55 * sqrt(max(0., 1. - across * across));
  diffuseColor.rgb *= vTint * shade;
}
`;

/** Corners of the half round, from one side to the other. */
const ACROSS = [-1, -0.7, 0, 0.7, 1];

export class Strands {
  readonly mesh: THREE.Mesh;
  private readonly texture: THREE.DataTexture;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly depth: THREE.MeshDepthMaterial;
  /** What the graphics card has now. Nothing yet, and NaN equals nothing. */
  private readonly sent: Float32Array;

  constructor(
    private readonly data: Float32Array,
    private readonly count: number,
    private readonly points: number,
    colors: string[],
    radius: number,
    twist = 0.62,
  ) {
    this.sent = new Float32Array(data.length).fill(Number.NaN);
    this.texture = new THREE.DataTexture(
      data as Float32Array<ArrayBuffer>,
      points,
      count,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    const ring: number[] = [];
    const index: number[] = [];
    const n = ACROSS.length;
    for (let i = 0; i < points; i++) {
      for (const x of ACROSS) ring.push(i, x);
      for (let k = 1; i && k < n; k++) {
        const a = n * i + k;
        index.push(a - n - 1, a - 1, a - n, a - n, a - 1, a);
      }
    }
    const { geometry } = this;
    geometry.instanceCount = count;
    geometry.setIndex(index);
    const attribute = (name: string, values: number[], size: number) =>
      geometry.setAttribute(
        name,
        new THREE.BufferAttribute(new Float32Array(values), size),
      );
    attribute("position", Array(points * n * 3).fill(0), 3);
    attribute("aRing", ring, 2);
    const each = (name: string, values: number[], size: number) =>
      geometry.setAttribute(
        name,
        new THREE.InstancedBufferAttribute(new Float32Array(values), size),
      );
    const rows = Array.from({ length: count }, (_, i) => i);
    const color = new THREE.Color();
    each("aRow", rows, 1);
    each("aRadius", Array(count).fill(radius), 1);
    each(
      "aTint",
      rows.flatMap((i) => color.set(colors[i % colors.length]).toArray()),
      3,
    );
    const uniforms = {
      uPoints: { value: this.texture },
      uCount: { value: points },
      uTwist: { value: twist },
    };
    const patch = (material: THREE.Material, shaded: boolean) => {
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader =
          VERTEX +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            "yarn(); vec3 transformed = yarnPoint;",
          );
        if (!shaded) return;
        shader.vertexShader = shader.vertexShader.replace(
          "#include <beginnormal_vertex>",
          "yarn(); vec3 objectNormal = yarnSide;",
        );
        shader.fragmentShader =
          FRAGMENT +
          shader.fragmentShader.replace(
            "#include <normal_fragment_maps>",
            SHADE,
          );
      };
    };
    const side = THREE.DoubleSide;
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.9, side });
    this.depth = new THREE.MeshDepthMaterial({ side });
    patch(this.material, true);
    patch(this.depth, false);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  /** Call after changing the points. Sends only the yarns that moved. */
  update(used = this.points) {
    const { data, sent, count, texture } = this;
    const wide = this.points * 4;
    const moved: number[] = [];
    for (let i = 0; i < count; i++) {
      const end = (i + 1) * wide;
      let o = i * wide;
      while (o < end && data[o] === sent[o]) o++;
      if (o < end) moved.push(i);
    }
    // Rings past the end of the yarn are all in one spot
    this.geometry.setDrawRange(0, (used - 1) * (ACROSS.length - 1) * 6);
    if (!moved.length) return;
    texture.clearUpdateRanges();
    if (moved.length > count / 2) sent.set(data);
    else
      for (const i of moved) {
        sent.set(data.subarray(i * wide, (i + 1) * wide), i * wide);
        texture.addUpdateRange(i * wide, wide);
      }
    texture.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.depth.dispose();
    this.texture.dispose();
  }
}
