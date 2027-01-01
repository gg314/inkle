import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { carved } from "@/lib/loom/carved";
import {
  SCREW_Y,
  STARTER_POINTS,
  WHISKER_POINTS,
  WHISKERS,
} from "@/lib/loom/ends";
import {
  ARMS,
  INCH,
  PEG_LENGTH,
  PEG_RADIUS,
  PEGS,
  type PegName,
  type Point,
  SLOT,
  TABLE,
  TENSION_RADIUS,
  THICK,
} from "@/lib/loom/geometry";
import { HEDDLE_POINTS } from "@/lib/loom/heddles";
import { LIFTER_POINTS } from "@/lib/loom/loose-heddles";
import { ease } from "@/lib/loom/maths";
import {
  type Board,
  Loom,
  SHUTTLE,
  STICK,
  STRIP,
  stickLength,
  stripLength,
  WEFT_POINTS,
} from "@/lib/loom/pose";
import { type Script, type Shot, stepAt } from "@/lib/loom/script";
import { Strands } from "@/lib/loom/strands";
import {
  plied,
  TURN_SIZE,
  TURNS,
  timber,
  woundYarn,
  yarnBall,
} from "@/lib/loom/timber";

type View = { from: THREE.Vector3; to: THREE.Vector3 };
const view = (
  from: [number, number, number],
  to: [number, number, number],
) => ({
  from: new THREE.Vector3(...from),
  to: new THREE.Vector3(...to),
});

/** Where to look from. The open side of the loom faces +z. */
const SHOTS: Record<Shot, View> = {
  whole: view([-2, 42, 100], [32, 11, 5]),
  heddles: view([16, 24, 66], [33, 6, 10]),
  sets: view([22, 26, 88], [34.5, 6, 15]),
  wind: view([-6, 42, 90], [32, 12, 4]),
  front: view([-15, 14, 23], [4.5, 2.6, 4.5]),
  fold: view([-1, 30, 45], [26.5, 18, 3]),
  shed: view([-10, 18, 56], [21, 14, 4]),
  loose: view([-8, 30, 84], [28, 14, 5]),
  loop: view([9, 27, 34], [24.5, 16, 7]),
  loops: view([2, 33, 46], [27.5, 14.5, 5]),
  sheds: view([-9, 30, 54], [26.5, 15.5, 4]),
  weave: view([-30, 36, 21], [17, 7, 7.5]),
  cloth: view([-21, 33, 21], [15, 7.5, 5.5]),
  tension: view([8, 20, 50], [28, 6, 4]),
};
const MOVE = 1.6;
/** These show the whole loom, so they need its full width on narrow screens. */
const WIDE = new Set<Shot>(["sheds", "whole", "sets", "wind", "loose", "shed"]);
/** The peg being talked about. */
const NAMED = new THREE.Color("#e8874a");
/** The loose krokbragd heddles in front of the peg, and behind it. */
const LIFTER_COLORS = ["#2f6fa8", "#5a3a2c"];

/** The feet, 2 inches wide and 8 long. */
const FEET = [3 * INCH, 20.4 * INCH];
const FOOT_BACK = -THICK - INCH;
const FOOT_FRONT = FOOT_BACK + 8 * INCH;

export class LoomScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 600);
  readonly controls: OrbitControls;
  /** False once the viewer has turned the loom by hand. */
  following = true;
  /** Called with each new picture, to keep labels in place. */
  drawn = () => {};
  private readonly scene = new THREE.Scene();
  private readonly loom: Loom;
  private readonly strands: Record<
    "warp" | "heddles" | "weft" | "starter" | "whiskers" | "lifters",
    Strands
  >;
  private readonly tension = new THREE.Group();
  private readonly ball: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly shuttle = new THREE.Group();
  private readonly wound: THREE.Mesh;
  private readonly strips: THREE.Mesh[];
  private readonly stick: THREE.Mesh;
  private readonly ties: THREE.Mesh[];
  private readonly knots: THREE.InstancedMesh;
  private readonly heddleKnots: THREE.InstancedMesh;
  private readonly drop: (() => void)[] = [];
  private redraw = () => {};

  constructor(
    canvas: HTMLCanvasElement,
    private readonly script: Script,
    /** Called when the viewer moves the loom, which then needs drawing. */
    onTurn: () => void,
    /** Looks from here only, rather than following the work. */
    private readonly shot?: Shot,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    const { renderer, scene } = this;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    this.loom = new Loom(script);
    renderer.shadowMap.autoUpdate = false;

    // --- Light
    const room = new THREE.PMREMGenerator(renderer);
    const walls = new RoomEnvironment();
    const environment = room.fromScene(walls, 0.04);
    walls.dispose();
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.6;
    this.drop.push(() => {
      environment.dispose();
      room.dispose();
    });
    const sun = new THREE.DirectionalLight("#fff7ec", 3.1);
    sun.position.set(-12, 66, 40);
    sun.target.position.set(32, 5, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, {
      left: -48,
      right: 48,
      top: 34,
      bottom: -34,
      near: 10,
      far: 150,
    });
    this.drop.push(() => sun.dispose());
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);

    this.redraw = onTurn;
    this.build();
    const { pose, rings } = this.loom;
    const { threads, heddled, colors, pitch, weave } = script;
    const yarn = pitch / 2;
    this.strands = {
      warp: new Strands(pose.warp, threads, rings, colors, yarn * 1.04),
      heddles: new Strands(
        pose.heddles,
        heddled.length,
        HEDDLE_POINTS,
        ["#ebe2cc"],
        Math.min(0.055, pitch * 0.33),
        0.9,
      ),
      weft: new Strands(pose.weft, 1, WEFT_POINTS, [weave.weft], yarn * 1.04),
      starter: new Strands(
        pose.starter,
        1,
        STARTER_POINTS,
        [colors[0]],
        yarn * 1.04,
      ),
      whiskers: new Strands(
        pose.whiskers,
        (threads + 1) * WHISKERS,
        WHISKER_POINTS,
        // One end from the old color, one from the new
        Array.from({ length: threads + 1 }, (_, i) => [
          colors[(i + threads - 1) % threads],
          colors[i % threads],
        ]).flat(),
        yarn,
      ),
      lifters: new Strands(
        pose.lifters.length
          ? pose.lifters
          : new Float32Array(LIFTER_POINTS * 4),
        Math.max(1, script.lifters.length),
        LIFTER_POINTS,
        script.lifters.length
          ? script.lifters.map((l) => LIFTER_COLORS[l.set])
          : ["#fff"],
        Math.min(0.065, pitch * 0.38),
        0.9,
      ),
    };
    for (const s of Object.values(this.strands)) {
      scene.add(s.mesh);
      this.drop.push(() => s.dispose());
    }

    const material = (color: string, roughness = 0.9) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness });
      this.drop.push(() => m.dispose());
      return m;
    };
    const twist = plied();
    this.drop.push(() => twist.dispose());
    const yarnMaterial = (color: string) => {
      const m = material(color);
      m.map = twist;
      return m;
    };
    const solid = <T extends THREE.BufferGeometry>(geometry: T) => {
      this.drop.push(() => geometry.dispose());
      return geometry;
    };
    const cast = <T extends THREE.Mesh>(mesh: T) => {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      return mesh;
    };
    this.ball = cast(
      new THREE.Mesh(solid(yarnBall(1.5, 0.1)), yarnMaterial("#ffffff")),
    );
    scene.add(this.ball);
    const dot = solid(new THREE.SphereGeometry(1, 10, 8));
    this.knots = cast(
      new THREE.InstancedMesh(dot, material("#ffffff"), threads + 1),
    );
    this.heddleKnots = cast(
      new THREE.InstancedMesh(dot, material("#ebe2cc"), heddled.length),
    );
    const color = new THREE.Color();
    for (let i = 0; i <= threads; i++)
      this.knots.setColorAt(i, color.set(colors[i % threads]));
    scene.add(this.knots, this.heddleKnots);
    this.drop.push(() => {
      this.knots.dispose();
      this.heddleKnots.dispose();
    });

    // The shuttle: a beveled mahogany board, notched at both ends, with yarn
    // wound on it. Its short edge is on the cloth's side and beats the rows.
    const { length, width, thick, floor, mouth } = SHUTTLE;
    // The bevel makes it this much bigger all around
    const BEVEL = 0.26;
    const [l, w] = [length / 2 - BEVEL, width / 2 - BEVEL];
    const slot = mouth * 0.68 + BEVEL;
    const round = mouth + BEVEL;
    const hole = floor - BEVEL + round;
    const meets = Math.asin(slot / round);
    const shape = new THREE.Shape();
    /** One end, from the long edge to the short one or, at the other, back. */
    const corners: [number, number][] = [
      [w, l],
      [slot, l * 0.86],
      [-slot, l * 0.8],
      [-w, l * 0.67],
    ];
    /** Cuts across a corner, to round it off. */
    const corner = (
      [x, y]: number[],
      from: number[],
      to: number[],
      r = 0.16,
    ) => {
      const toward = ([a, b]: number[]) => {
        const d = Math.hypot(a - x, b - y);
        return [x + ((a - x) / d) * r, y + ((b - y) / d) * r] as const;
      };
      shape.lineTo(...toward(from));
      shape.quadraticCurveTo(x, y, ...toward(to));
    };
    const [a, b, c, d] = corners;
    const flip = ([x, y]: number[]) => [x, -y];
    shape.moveTo(w, 0);
    corner(a, [w, 0], b);
    corner(b, a, [slot, 0]);
    shape.absarc(
      0,
      hole,
      round,
      Math.PI / 2 - meets,
      Math.PI / 2 + meets,
      true,
    );
    corner(c, [-slot, 0], d);
    corner(d, c, [-w, 0]);
    corner(flip(d), [-w, 0], flip(c));
    corner(flip(c), flip(d), [-slot, 0]);
    shape.absarc(
      0,
      -hole,
      round,
      -Math.PI / 2 - meets,
      -Math.PI / 2 + meets,
      true,
    );
    corner(flip(b), [slot, 0], flip(a));
    corner(flip(a), flip(b), [w, 0]);
    const flat = solid(
      new THREE.ExtrudeGeometry(shape, {
        depth: thick * 0.24,
        bevelSize: BEVEL,
        bevelThickness: thick * 0.38,
        bevelSegments: 5,
        curveSegments: 20,
      }),
    );
    flat.translate(0, 0, -thick * 0.12).rotateX(Math.PI / 2);
    const mahogany = this.timber("z", 5, 0.42);
    mahogany.color.set("#75351f");
    this.shuttle.add(cast(new THREE.Mesh(flat, mahogany)));
    this.wound = cast(
      new THREE.Mesh(
        solid(woundYarn(SHUTTLE, SHUTTLE.yarn)),
        yarnMaterial(weave.weft),
      ),
    );
    this.shuttle.add(this.wound);
    scene.add(this.shuttle);
    // The pick-up stick, flat, with a point at each end
    const [long, broad] = [stickLength(script) / 2, STICK.width / 2];
    const stick = new THREE.Shape();
    stick.moveTo(-broad, -long + 1.4);
    stick.quadraticCurveTo(-broad, -long, 0, -long);
    stick.quadraticCurveTo(broad, -long, broad, -long + 1.4);
    stick.lineTo(broad, long - 1.4);
    stick.quadraticCurveTo(broad, long, 0, long);
    stick.quadraticCurveTo(-broad, long, -broad, long - 1.4);
    const blade = solid(
      new THREE.ExtrudeGeometry(stick, {
        depth: STICK.thick,
        bevelEnabled: false,
      }),
    );
    blade.translate(0, 0, -STICK.thick / 2).rotateX(Math.PI / 2);
    const walnut = this.timber("z", 8, 0.5);
    walnut.color.set("#8a6242");
    this.stick = cast(new THREE.Mesh(blade, walnut));
    scene.add(this.stick);
    const card = solid(
      new THREE.BoxGeometry(STRIP.width, STRIP.thick, stripLength(script)),
    );
    this.strips = [0, 1].map(() =>
      cast(new THREE.Mesh(card, material("#a89c8a", 1))),
    );
    scene.add(...this.strips);
    // The yarn that binds each bundle
    const bound = solid(
      new THREE.CapsuleGeometry(
        0.2 + 0.03 * Math.sqrt(script.lifters.length),
        0.35,
        6,
        14,
      ),
    );
    this.ties = LIFTER_COLORS.map(() =>
      cast(new THREE.Mesh(bound, material("#ebe2cc"))),
    );
    scene.add(...this.ties);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 200;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener("start", () => {
      this.following = false;
      onTurn();
    });
    this.controls.addEventListener("change", onTurn);
    this.drop.push(() => this.controls.dispose());
  }

  private timber(grain: "x" | "y" | "z", seed: number, roughness?: number) {
    const m = timber(grain, seed, roughness);
    this.drop.push(() => m.dispose());
    return m;
  }

  /** The loom itself. */
  private build() {
    const { scene, drop } = this;
    let piece = 10;
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D = scene,
    ) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      drop.push(() => geometry.dispose());
      return mesh;
    };
    /** A plank cut from its side view, with softened edges. */
    const EDGE = 0.08;
    const plank = (shape: THREE.Shape, z0: number, z1: number) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: z1 - z0 - 2 * EDGE,
        bevelSize: EDGE,
        bevelOffset: -EDGE,
        bevelThickness: EDGE,
        bevelSegments: 3,
        curveSegments: 12,
      });
      g.translate(0, 0, z0 + EDGE);
      return g;
    };
    const outline = (points: Point[]) =>
      new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));

    // The base: its front half is cut away where the arms are let in
    const [end, high, nose] = [25.5 * INCH, 3 * INCH, 2 * INCH];
    const taper = 4.6 * INCH;
    const half = 1.25 * INCH;
    const [front, rear] = ARMS;
    /** The edge of an arm at a given height. */
    const edge = (arm: typeof front, side: 1 | -1, y: number): Point => [
      arm.foot - y * Math.tan(arm.lean) + (side * half) / Math.cos(arm.lean),
      y,
    ];
    const r = (3 / 16) * INCH;
    /** Around one end of the slot, `way` being the side that it is on. */
    const slotEnd = (x: number, way: 1 | -1): Point[] =>
      Array.from({ length: 13 }, (_, k) => {
        const a = (Math.PI * k) / 12;
        return [x + way * r * Math.sin(a), SLOT.y + r * Math.cos(a)];
      });
    const back = outline([
      [0, 0],
      [end, 0],
      [end, high],
      [taper, high],
      [0, nose],
    ]);
    back.holes.push(
      new THREE.Path(
        [...slotEnd(SLOT.to, 1), ...slotEnd(SLOT.from, -1).reverse()].map(
          ([x, y]) => new THREE.Vector2(x, y),
        ),
      ),
    );
    // One board, so the grain runs on across the joints
    const board = this.timber("x", 1);
    add(plank(back, -THICK, -THICK / 2), board);
    const sign = carved("https://inkle.band", 1, () => this.redraw());
    drop.push(sign.dispose);
    // On the back, in the corner beside the peg and level with it
    sign.mesh.position.set(54.2, PEGS.bottom[1], -THICK - 0.004);
    sign.mesh.rotation.y = Math.PI;
    scene.add(sign.mesh);
    for (const points of [
      [
        [0, 0],
        edge(front, -1, 0),
        edge(front, -1, SLOT.y - r),
        ...slotEnd(SLOT.from, -1).reverse(),
        edge(front, -1, SLOT.y + r),
        edge(front, -1, high),
        [taper, high],
        [0, nose],
      ],
      [
        edge(front, 1, 0),
        edge(rear, -1, 0),
        edge(rear, -1, high),
        edge(front, 1, high),
      ],
      [edge(rear, 1, 0), [end, 0], [end, high], edge(rear, 1, high)],
    ] as Point[][])
      add(plank(outline(points), -THICK + 0.02, 0), board);
    for (const arm of ARMS) {
      const top = 12 * INCH;
      const points = [
        edge(arm, -1, 0),
        edge(arm, 1, 0),
        edge(arm, 1, top),
        edge(arm, -1, top),
      ];
      if (arm === front)
        points.push(
          edge(arm, -1, SLOT.y + r),
          ...slotEnd(SLOT.to, 1),
          edge(arm, -1, SLOT.y - r),
        );
      // Cut out upright and then leaned, so the grain leans with it
      const [c, s] = [Math.cos(arm.lean), Math.sin(arm.lean)];
      const upright = points.map(([x, y]): Point => {
        const dx = x - arm.foot;
        return [dx * c + y * s, y * c - dx * s];
      });
      const mesh = add(
        plank(outline(upright), -THICK + 0.02, 0),
        this.timber("y", piece++),
      );
      mesh.position.x = arm.foot;
      mesh.rotation.z = arm.lean;
    }
    for (const x of FEET) {
      const g = plank(
        outline([
          [FOOT_BACK, x],
          [FOOT_FRONT, x],
          [FOOT_FRONT, x + 2 * INCH],
          [FOOT_BACK, x + 2 * INCH],
        ]),
        0,
        0.75 * INCH,
      );
      // Lay it flat under the base, which is let into it a little
      g.applyMatrix4(
        new THREE.Matrix4().set(
          0,
          1,
          0,
          0,
          0,
          0,
          1,
          TABLE,
          1,
          0,
          0,
          0,
          0,
          0,
          0,
          1,
        ),
      );
      add(g, this.timber("z", piece++)).material.side = THREE.DoubleSide;
    }

    const peg = (radius: number, length: number) => {
      const c = 0.2;
      const profile = [
        [0, 0],
        [radius, 0],
        [radius, length - c],
        [radius - c, length],
        [0, length],
      ];
      return new THREE.LatheGeometry(
        profile.map(([x, y]) => new THREE.Vector2(x, y)),
        36,
      ).rotateX(Math.PI / 2);
    };
    // Right through the wood, and a hair out at the back
    const through = THICK + 0.02;
    const fixed = peg(PEG_RADIUS, PEG_LENGTH + through);
    for (const [name, [x, y]] of Object.entries(PEGS)) {
      if ((name as PegName) === "tension") continue;
      const wood = this.timber("z", piece++);
      this.pegs.push({
        name: name as PegName,
        wood,
        plain: wood.color.clone(),
      });
      add(fixed, wood).position.set(x, y, -through);
    }
    // The tension peg, its bolt, and the knob behind the beam
    const steel = new THREE.MeshStandardMaterial({
      color: "#c9ccd0",
      metalness: 1,
      roughness: 0.3,
    });
    const nylon = new THREE.MeshStandardMaterial({
      color: "#1d1d1f",
      roughness: 0.5,
    });
    drop.push(() => {
      steel.dispose();
      nylon.dispose();
    });
    const { tension } = this;
    const sliding = this.timber("z", 3);
    this.pegs.push({
      name: "tension",
      wood: sliding,
      plain: sliding.color.clone(),
    });
    add(peg(TENSION_RADIUS, PEG_LENGTH), sliding, tension);
    add(
      new THREE.CylinderGeometry(0.3, 0.3, THICK + 1.2, 12).rotateX(
        Math.PI / 2,
      ),
      steel,
      tension,
    ).position.z = -THICK / 2 - 0.4;
    add(
      new THREE.CylinderGeometry(1.5, 1.5, 0.15, 28).rotateX(Math.PI / 2),
      steel,
      tension,
    ).position.z = -THICK - 0.08;
    add(
      new THREE.CylinderGeometry(0.9, 0.9, 1.4, 20).rotateX(Math.PI / 2),
      nylon,
      tension,
    ).position.z = -THICK - 0.9;
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3 + 0.5;
      add(new THREE.SphereGeometry(0.85, 16, 12), nylon, tension).position.set(
        Math.cos(a) * 1.1,
        Math.sin(a) * 1.1,
        -THICK - 1,
      );
    }
    scene.add(tension);
    add(
      new THREE.SphereGeometry(0.32, 16, 10).scale(0.5, 1, 1),
      steel,
    ).position.set(-0.3, SCREW_Y, -THICK / 2);

    // Only its shadow shows, so the page itself is the table
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2),
      new THREE.ShadowMaterial({ opacity: 0.22, color: "#3b2b1c" }),
    );
    // A soft edge to the shadow, and a darker line where the feet touch down
    table.material.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec2 vTable;\n${shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTable = (modelMatrix * vec4(position, 1.)).xz;",
      )}`;
      shader.fragmentShader = `varying vec2 vTable;
float outside(vec2 a, vec2 b) { return length(max(max(a - vTable, vTable - b), 0.)); }
${shader.fragmentShader.replace(
  "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
  `float lit = 0.;
  #if NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow sun = directionalLightShadows[0];
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 2.4 + .4;
    vec4 at = vDirectionalShadowCoord[0];
    at.xy += vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 6.) * SOFT * at.w;
    lit += getShadow(directionalShadowMap[0], sun.shadowMapSize, sun.shadowIntensity, sun.shadowBias, 5., at) / 6.;
  }
  #endif
  float beam = .34 * exp(-outside(vec2(0., -BACK), vec2(64.77, 0.)) / 1.5);
  float feet = .5 * exp(-min(outside(vec2(FOOT0, HEEL), vec2(FOOT0 + 5.08, TOE)), outside(vec2(FOOT1, HEEL), vec2(FOOT1 + 5.08, TOE))) / .55);
  float dark = 1. - (1. - opacity * (1. - lit)) * (1. - beam) * (1. - feet);
  gl_FragColor = vec4(color, dark);`
    .replace("SOFT", "0.0065")
    .replaceAll("BACK", THICK.toFixed(2))
    .replaceAll("FOOT0", FEET[0].toFixed(2))
    .replaceAll("FOOT1", FEET[1].toFixed(2))
    .replaceAll("HEEL", FOOT_BACK.toFixed(2))
    .replaceAll("TOE", FOOT_FRONT.toFixed(2)),
)}`;
    };
    table.position.set(30, TABLE, 0);
    table.receiveShadow = true;
    scene.add(table);
    drop.push(() => {
      table.geometry.dispose();
      table.material.dispose();
    });
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // The header covers the top, which matters most on a phone
    const down = width < height ? 0.07 * height : 0;
    this.camera.setViewOffset(width, height, 0, -down, width, height);
  }

  /** Views up to this moment are taken at once, after a jump. */
  settled = -1;

  /** The camera for a moment, on its way from one view to the next. */
  private viewAt(t: number): View {
    const { steps } = this.script;
    // Step back on narrow screens, so the same width stays in view
    const from = new THREE.Vector3();
    const step = (shot: Shot) => {
      const wide = WIDE.has(shot) ? 1.6 : 1.3;
      const back = Math.max(1, wide / this.camera.aspect);
      const { from: a, to: b } = SHOTS[shot];
      return from.copy(a).sub(b).multiplyScalar(back).add(b);
    };
    if (this.shot)
      return { from: step(this.shot), to: SHOTS[this.shot].to.clone() };
    const at = step(steps[0].shot).clone();
    const to = SHOTS[steps[0].shot].to.clone();
    let shot = steps[0].shot;
    for (const s of steps) {
      if (s.start > t) break;
      if (s.shot === shot) continue;
      shot = s.shot;
      const u = s.start <= this.settled ? 1 : ease((t - s.start) / MOVE);
      // A move cut short by another would jump, so shots last at least a move
      at.lerp(step(shot), u);
      to.lerp(SHOTS[shot].to, u);
    }
    return { from: at, to };
  }

  private readonly pegs: {
    name: PegName;
    wood: THREE.MeshStandardMaterial;
    plain: THREE.Color;
  }[] = [];

  /** Tint the peg that the caption names. */
  private tint(t: number) {
    const { steps } = this.script;
    const now = stepAt(this.script, t);
    let first = now;
    while (first && steps[first - 1].peg === steps[now].peg) first--;
    const u = ease((t - steps[first].start) / 0.6);
    for (const { name, wood, plain } of this.pegs) {
      const on =
        name === steps[now].peg
          ? u
          : first && name === steps[first - 1].peg
            ? 1 - u
            : 0;
      wood.color.copy(plain).lerp(NAMED, on * 0.6);
    }
  }

  private place(object: THREE.Object3D, b: Board) {
    object.visible = b.shown;
    object.position.set(b.x, b.y, b.z);
    object.rotation.z = b.angle;
  }

  /** The moment on screen. */
  private shown = Number.NaN;
  private stale = 0;

  /** In a `hurry`, the shadow is only redrawn every third time. */
  draw(t: number, hurry = false) {
    // Turning the loom moves neither the yarn nor its shadow
    if (t !== this.shown) {
      this.pose(t);
      this.stale++;
    }
    if (this.stale > (hurry ? 2 : 0)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.stale = 0;
    }
    if (this.following) {
      const { from, to } = this.viewAt(t);
      this.camera.position.copy(from);
      this.controls.target.copy(to);
      this.camera.lookAt(to);
    }
    this.renderer.render(this.scene, this.camera);
    this.drawn();
  }

  /** Where a point on the loom is in the picture, from 0 to 1. */
  project([x, y, z]: number[]): [x: number, y: number] {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  }

  /** The first point on a thread that is this far back. */
  onThread(thread: number, x: number): number[] {
    const { pose, rings, used } = this.loom;
    let o = thread * rings * 4;
    for (let j = 1; j < used && pose.warp[o] < x; j++) o += 4;
    return Array.from(pose.warp.subarray(o, o + 3));
  }

  /** Where krokbragd's loose heddles of one set are tied together. */
  bundle(set: number): number[] {
    const { lifters } = this.script;
    const o = lifters.findLastIndex((l) => l.set === set) * LIFTER_POINTS * 4;
    return Array.from(this.loom.pose.lifters.subarray(o, o + 3));
  }

  private pose(t: number) {
    this.shown = t;
    const pose = this.loom.at(t);
    this.tint(t);
    const { warp, ...others } = this.strands;
    warp.update(this.loom.used);
    for (const s of Object.values(others)) s.update();
    this.tension.position.set(pose.tension, PEGS.tension[1], 0);
    const { ball } = pose;
    this.ball.visible = ball.size > 0.01;
    this.ball.position.set(ball.x, ball.y, ball.z);
    this.ball.scale.setScalar(Math.max(0.01, ball.size));
    this.ball.rotation.set(ball.turn * 0.3, ball.turn, 0);
    this.ball.material.color.set(this.script.colors[ball.thread]);
    this.place(this.shuttle, pose.shuttle);
    this.shuttle.rotation.y = pose.shuttle.yaw;
    // Turns come off as the yarn is used
    this.wound.geometry.setDrawRange(
      0,
      Math.ceil(TURNS * pose.shuttle.left) * TURN_SIZE,
    );
    this.place(this.stick, pose.stick);
    pose.strips.forEach((b, i) => {
      this.place(this.strips[i], b);
    });
    pose.ties.forEach((b, i) => {
      const tie = this.ties[i];
      tie.visible = b.size > 0;
      tie.position.set(b.x, b.y, b.z);
      tie.scale.setScalar(Math.max(0.01, b.size));
    });
    const m = new THREE.Matrix4();
    const spots = (
      mesh: THREE.InstancedMesh,
      list: typeof pose.knots,
      r: number,
    ) => {
      list.forEach((k, i) => {
        const size = Math.max(1e-4, k.size * r);
        mesh.setMatrixAt(
          i,
          m.makeScale(size, size, size).setPosition(k.x, k.y, k.z),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    spots(this.knots, pose.knots, this.script.pitch * 0.85);
    spots(
      this.heddleKnots,
      pose.heddleKnots,
      Math.min(0.13, this.script.pitch * 0.7),
    );
  }

  /** `leaving` when the canvas goes away too, and not only this band. */
  dispose(leaving = false) {
    for (const f of this.drop) f();
    // Last, or three.js forgets what it has to delete
    this.renderer.dispose();
    if (leaving) this.renderer.forceContextLoss();
  }
}
