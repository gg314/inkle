import { useCallback, useEffect, useRef, useState } from "react";
import type { LoomScene } from "@/lib/loom/scene";
import { type Script, type Shot, stepAt } from "@/lib/loom/script";

export type Stops = "stages" | "colors" | "never";
export type Playing = { stops: Stops; speed: number; playing: boolean };

/** Moments where playing pauses by itself. */
function stopsFor(script: Script, stops: Stops): number[] {
  if (stops === "never") return [];
  const ends = script.stages.flatMap((s) => (s.done ? [s.end] : []));
  if (stops === "stages") return ends;
  const ties = script.steps.filter((s) => s.kind === "tie");
  return [...ends, ...ties.map((s) => s.start)].sort((a, b) => a - b);
}

/** Sharpness to fall back to, step by step, when drawing cannot keep up. */
const RATIOS = [2, 1.5, 1];
/** Judged over this many frames, and too slow below 25 a second. */
const JUDGED = 12;
const SLOW = 40;

/** Runs the clock, and draws only when something has changed. */
export function useLoomPlayer(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  script: Script,
  /** Where to begin. From the very start it plays by itself. */
  begin: number,
  /** Look from here only, instead of following the work. */
  shot?: Shot,
  /** How it was playing before, when it takes over from another. */
  before?: Playing,
) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(before?.speed ?? 1);
  const [stops, setStops] = useState<Stops>(before?.stops ?? "stages");
  const [step, setStep] = useState(() => stepAt(script, begin));
  const [loaded, setLoaded] = useState(false);
  /** Playing got to the end of a step and stopped there. */
  const [arrived, setArrived] = useState(false);
  const [turned, setTurned] = useState(false);
  const [failed, setFailed] = useState<"load" | "draw" | null>(null);
  /** The time shows on elements that ask for it, without rendering React. */
  const time = useRef(begin);
  const listeners = useRef(new Set<(t: number) => void>());
  const pictures = useRef(new Set<() => void>());
  const until = useRef(Infinity);
  /** How far down RATIOS this device has had to go. */
  const eased = useRef(0);
  const dirty = useRef(true);
  const scene = useRef<LoomScene>(null);
  const live = useRef({ playing, speed, stops });
  live.current = { playing, speed, stops };

  const show = useCallback(
    (t: number, arriving = false) => {
      time.current = Math.min(script.duration, Math.max(0, t));
      setArrived(arriving);
      dirty.current = true;
      // Having just done a step, stay on it rather than announce the next one
      setStep(stepAt(script, time.current - (arriving ? 1e-4 : 0)));
      for (const f of listeners.current) f(time.current);
    },
    [script],
  );

  /** Go to a moment by hand: `settled` with the camera already in place. */
  const jump = useCallback(
    (t: number, settled = true) => {
      setPlaying(false);
      if (scene.current) scene.current.settled = settled ? t : -1;
      show(t);
    },
    [show],
  );

  const first = useRef(begin);
  const carryOn = useRef(before?.playing ?? begin === 0);
  useEffect(() => {
    let frame = 0;
    let gone = false;
    let last = 0;
    let judged = 0;
    let spent = 0;
    let slow = 0;
    let wasPlaying = false;
    let refit = () => {};
    let observer: ResizeObserver | undefined;
    let restore: (() => void) | undefined;
    const element = canvas.current;
    const run = (now: number) => {
      frame = requestAnimationFrame(run);
      const frameTime = now - last;
      const seconds = Math.min(0.1, frameTime / 1000);
      last = now;
      const { playing, speed, stops } = live.current;
      // Stopped: catch up on the shadow
      if (wasPlaying && !playing) dirty.current = true;
      if (playing && wasPlaying) {
        spent += frameTime;
        if (++judged === JUDGED) {
          // Twice in a row, so that one hiccup does not blur the picture
          slow = spent / JUDGED > SLOW ? slow + 1 : 0;
          if (slow === 2 && eased.current < RATIOS.length - 1) {
            eased.current++;
            slow = 0;
            refit();
          }
          judged = spent = 0;
        }
      } else judged = spent = 0;
      wasPlaying = playing;
      if (playing) {
        const from = time.current;
        let to = from + seconds * speed;
        const stop = stopsFor(script, stops).find((s) => s > from && s <= to);
        const end = Math.min(stop ?? Infinity, until.current, script.duration);
        if (to >= end) {
          to = end;
          // At once, or a frame before React catches up would run on
          live.current.playing = false;
          setPlaying(false);
          show(to, true);
        } else show(to);
      }
      if (dirty.current && scene.current) {
        dirty.current = false;
        scene.current.draw(time.current, playing && eased.current > 0);
      }
    };
    // three.js is only needed here
    import("@/lib/loom/scene").then(
      ({ LoomScene }) => {
        if (gone || !element) return;
        const make = () => {
          scene.current = new LoomScene(
            element,
            script,
            () => {
              dirty.current = true;
              setTurned(!scene.current?.following);
            },
            shot,
          );
          scene.current.drawn = () => {
            for (const f of pictures.current) f();
          };
        };
        try {
          make();
        } catch {
          setFailed("draw");
          return;
        }
        setLoaded(true);
        refit = () => {
          const { clientWidth, clientHeight } = element;
          if (!clientWidth || !clientHeight) return;
          const ratio = Math.min(
            RATIOS[eased.current],
            window.devicePixelRatio,
          );
          scene.current?.resize(clientWidth, clientHeight, ratio);
          // Straight away, or resizing would flash an empty canvas
          scene.current?.draw(time.current);
        };
        observer = new ResizeObserver(refit);
        observer.observe(element);
        // The graphics card can drop everything, for instance after sleep
        restore = () => {
          const { following = true, camera, controls } = scene.current ?? {};
          scene.current?.dispose();
          make();
          if (scene.current && !following && camera && controls) {
            scene.current.following = false;
            scene.current.camera.position.copy(camera.position);
            scene.current.controls.target.copy(controls.target);
            scene.current.controls.update();
          }
          refit();
        };
        element.addEventListener("webglcontextrestored", restore);
        jump(first.current);
        const still = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (carryOn.current && !still.matches) setPlaying(true);
        frame = requestAnimationFrame(run);
      },
      () => !gone && setFailed("load"),
    );
    return () => {
      if (restore)
        element?.removeEventListener("webglcontextrestored", restore);
      gone = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      scene.current?.dispose(!element?.isConnected);
      scene.current = null;
    };
  }, [canvas, script, shot, show, jump]);

  useEffect(() => {
    const hide = () => document.hidden && setPlaying(false);
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  return {
    playing,
    speed,
    setSpeed,
    stops,
    setStops,
    step,
    arrived,
    turned,
    failed,
    loaded,
    scene,
    time,
    show,
    jump,
    listen: useCallback((f: (t: number) => void) => {
      listeners.current.add(f);
      f(time.current);
      return () => {
        listeners.current.delete(f);
      };
    }, []),
    play: () => {
      until.current = Infinity;
      if (time.current >= script.duration) show(0);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    /** Play as far as this moment. */
    playTo: (t: number) => {
      until.current = t;
      setPlaying(true);
    },
    /** Hear of every new picture, also when only the view has changed. */
    watch: useCallback((f: () => void) => {
      pictures.current.add(f);
      f();
      return () => {
        pictures.current.delete(f);
      };
    }, []),
    /** Play one step and stop. Pressed again, finish it at once and go on. */
    next: () => {
      const now = time.current;
      let i = stepAt(script, now + 1e-6);
      if (playing && until.current < Infinity) {
        show(until.current);
        i = stepAt(script, until.current + 1e-6);
      }
      // Hanging the heddles counts as one step
      while (
        script.steps[i].kind === "hang" &&
        script.steps[i + 1].kind === "hang"
      )
        i++;
      until.current = script.steps[i].end;
      if (until.current > time.current) setPlaying(true);
    },
    /** Back to the start of this step, or to the one before. */
    back: () => {
      const { steps } = script;
      const now = time.current;
      let i = stepAt(script, now - 1e-4);
      if (now - steps[i].start < 0.3 && now < steps[i].end - 1e-4)
        i = Math.max(0, i - 1);
      while (steps[i].kind === "hang" && steps[i - 1].kind === "hang") i--;
      jump(steps[i].start);
    },
    follow: () => {
      if (scene.current) scene.current.following = true;
      setTurned(false);
      dirty.current = true;
    },
  };
}
