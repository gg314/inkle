import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { buildSurface } from "@/lib/geometry";
import { type BandView, type Orientation, paintBand } from "@/lib/render-band";
import { cn } from "@/lib/utils";
import type { Weave } from "@/lib/weave";
import { renderYarn } from "@/lib/yarn-renderer";

/** Pixels per thread when a band that would fit anyway is first shown. */
const COMFORTABLE = 22;
const CLOSEST = 130;
const FARTHEST = 1.5;

export type StageHandle = { zoomBy: (factor: number) => void; fit: () => void };

type BandStageProps = {
  weave: Weave;
  orientation: Orientation;
  background: string | null;
  label: string;
  /** Scrolling, dragging and keys leave the view alone. Clicks still work. */
  locked: boolean;
  /** Changes when another band is opened. */
  opened: number;
  /** Bring this pick to the middle when it changes. */
  focusPick?: number;
  onHover: (thread: number | null) => void;
  onThread: (thread: number) => void;
  /** The view was moved or zoomed by hand. */
  onMoved?: () => void;
  ref?: React.Ref<StageHandle>;
};

/** Where we are looking: band position at the middle of the view, and scale. */
type Camera = { px: number; x: number; y: number };

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/**
 * The band on a table, seen through a camera. Scroll or pinch zooms toward the
 * pointer, dragging moves, and a click without moving picks a thread. The
 * camera lives outside React state so that moving it costs one draw and
 * nothing else.
 */
export const BandStage = memo(function BandStage({
  weave,
  orientation,
  background,
  label,
  locked,
  opened,
  focusPick,
  onHover,
  onThread,
  onMoved,
  ref,
}: BandStageProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const surface = useMemo(() => buildSurface(weave), [weave]);
  const vertical = orientation === "vertical";

  const camera = useRef<Camera>({ px: 0, x: 0, y: 0 });
  /** Zoom under way: where it is heading and the point that stays put. */
  const goal = useRef<{ px: number; at: [number, number] } | null>(null);
  /** Follow the pane and the band until someone takes the controls. */
  const fitted = useRef(true);
  const shownBand = useRef(opened);
  const frame = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const coarse = useRef({ last: 0, slow: 0 });

  const across = vertical ? size.width : size.height;
  const run = vertical ? size.height : size.width;

  const fitScale = () =>
    clamp((across * 0.8) / surface.width, FARTHEST, COMFORTABLE);
  const limits = () => {
    const c = camera.current;
    c.px = clamp(c.px, Math.min(FARTHEST, fitScale()), CLOSEST);
    c.x = clamp(c.x, 0, surface.width);
    if (!weave.endless) c.y = clamp(c.y, 0, surface.length);
  };
  const place = () => {
    const { px, x, y } = camera.current;
    return { across: across / 2 - x * px, along: run / 2 - y * px };
  };
  /** Band coordinates of a point in the view. */
  const locate = (vx: number, vy: number): [number, number] => {
    const at = place();
    const { px } = camera.current;
    return [
      ((vertical ? vx : vy) - at.across) / px,
      ((vertical ? size.height - vy : vx) - at.along) / px,
    ];
  };

  const draw = (moving: boolean) => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx || !size.width || !size.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(size.width * dpr);
    const h = Math.round(size.height * dpr);
    if (node.width !== w) node.width = w;
    if (node.height !== h) node.height = h;
    const { px } = camera.current;
    const at = place();
    const view: BandView = {
      surface,
      weft: weave.weft,
      endless: weave.endless,
      orientation,
      shade: true,
      px,
      ...at,
      width: size.width,
      height: size.height,
      dpr,
      shadow: true,
    };
    // Quick while moving, then refined as soon as it stops
    const slow = coarse.current.slow > 4;
    const fine = slow ? 2 : px * dpr < 9 ? 4 : 3;
    const drawn = renderYarn(
      ctx,
      view,
      moving ? (px * dpr < 9 ? 2 : 1) : fine,
      moving && slow ? 0.5 : 1,
    );
    if (!drawn) paintBand(ctx, view);
    if (root.current && background) {
      // The table moves with the band
      const tile = 512 * clamp(px / 16, 0.55, 3);
      const y = vertical ? size.height - at.along : at.across;
      root.current.style.backgroundSize = `${tile}px auto`;
      root.current.style.backgroundPosition = `${vertical ? at.across : at.along}px ${y}px`;
    }
  };

  const step = (now: number) => {
    frame.current = 0;
    const c = camera.current;
    const { last } = coarse.current;
    if (last && now - last < 400) {
      const late = now - last > 34;
      coarse.current.slow = clamp(
        coarse.current.slow + (late ? 1 : -0.5),
        0,
        9,
      );
    }
    coarse.current.last = now;
    const g = goal.current;
    if (g) {
      const [bx, by] = locate(...g.at);
      const ratio = g.px / c.px;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)");
      c.px =
        still.matches || Math.abs(ratio - 1) < 0.004
          ? g.px
          : c.px * ratio ** 0.32;
      // Keep the point under the pointer where it was
      const [nx, ny] = locate(...g.at);
      c.x += bx - nx;
      c.y += by - ny;
      if (c.px === g.px) goal.current = null;
    }
    limits();
    draw(true);
    if (goal.current)
      frame.current = requestAnimationFrame(latest.current.step);
    else {
      clearTimeout(settle.current);
      settle.current = setTimeout(() => {
        coarse.current.last = 0;
        latest.current.draw(false);
      }, 120);
    }
  };
  const latest = useRef({ step, draw, locate, limits, fitScale });
  latest.current = { step, draw, locate, limits, fitScale };

  const request = useCallback(() => {
    if (!frame.current)
      frame.current = requestAnimationFrame((t) => latest.current.step(t));
  }, []);
  const zoomAt = useCallback(
    (factor: number, at: [number, number]) => {
      const now = goal.current?.px ?? camera.current.px;
      const least = Math.min(FARTHEST, latest.current.fitScale());
      goal.current = { px: clamp(now * factor, least, CLOSEST), at };
      fitted.current = false;
      onMoved?.();
      request();
    },
    [onMoved, request],
  );

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () =>
      setSize({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const showAll = () => {
    const c = camera.current;
    c.px = fitScale();
    c.x = surface.width / 2;
    if (!weave.endless) {
      const half = run / 2 / c.px;
      const length = surface.length;
      // A short band sits in the middle; a long one starts at pick 1
      c.y =
        length < 2 * half
          ? length / 2
          : clamp(c.y, half - 2, length - half + 2);
    }
    goal.current = null;
    fitted.current = true;
  };

  useLayoutEffect(() => {
    if (fitted.current || !camera.current.px || shownBand.current !== opened)
      showAll();
    shownBand.current = opened;
    limits();
    draw(false);
  });

  useImperativeHandle(ref, () => ({
    zoomBy: (factor) => zoomAt(factor, [size.width / 2, size.height / 2]),
    fit: () => {
      showAll();
      draw(false);
    },
  }));

  // Not on every edit, only when another section is chosen
  const shown = useRef<number>(undefined);
  useEffect(() => {
    if (shown.current === focusPick) return;
    // The band follows a moment after the choice; wait until it has parts
    if (focusPick !== undefined && weave.endless) return;
    shown.current = focusPick;
    if (focusPick === undefined) return;
    camera.current.y = surface.pickStart(focusPick);
    request();
  }, [focusPick, surface, weave.endless, request]);

  useEffect(() => {
    const node = root.current;
    if (!node || locked) return;
    // Added by hand: React's wheel listener cannot stop the page scrolling
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      if (e.shiftKey) {
        const by = ((e.deltaY || e.deltaX) * unit) / camera.current.px;
        camera.current.y += by;
        request();
        return;
      }
      const box = node.getBoundingClientRect();
      // Pinching a trackpad arrives as small steps with Ctrl held
      const speed = e.ctrlKey ? 0.011 : 0.0019;
      const delta = clamp(e.deltaY * unit, -240, 240);
      zoomAt(Math.exp(-delta * speed), [
        e.clientX - box.left,
        e.clientY - box.top,
      ]);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [request, zoomAt, locked]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(settle.current);
    },
    [],
  );

  const pointers = useRef(new Map<number, [number, number]>());
  const travelled = useRef(0);
  const hovered = useRef<number | null>(null);
  const point = (e: React.PointerEvent): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const threadAt = (at: [number, number]) => {
    const [x, y] = locate(...at);
    if (x < 0 || x > surface.width) return null;
    if (!weave.endless && (y < 0 || y > surface.length)) return null;
    return surface.threadAt(x, y);
  };
  const hover = (thread: number | null) => {
    if (thread === hovered.current) return;
    hovered.current = thread;
    onHover(thread);
  };
  const pan = (dx: number, dy: number) => {
    const c = camera.current;
    c.x -= (vertical ? dx : dy) / c.px;
    c.y += (vertical ? dy : -dx) / c.px;
    if (fitted.current) onMoved?.();
    fitted.current = false;
    request();
  };
  const release = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) e.currentTarget.removeAttribute("data-moving");
  };

  return (
    <div
      ref={root}
      className={cn(
        "relative h-full w-full overflow-hidden",
        !background && "bg-stone-100",
      )}
      style={background ? { backgroundImage: `url(${background})` } : undefined}
    >
      <canvas
        ref={canvas}
        role="img"
        tabIndex={locked ? -1 : 0}
        aria-label={
          locked
            ? label
            : `${label}. Arrow keys move, plus and minus zoom, 0 fits.`
        }
        className={cn(
          "absolute inset-0 block h-full w-full -outline-offset-3 focus-visible:outline-3 focus-visible:outline-blue-600",
          locked && "cursor-pointer",
          !locked && "cursor-grab touch-none data-moving:cursor-grabbing",
        )}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (!locked) e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, point(e));
          if (pointers.current.size === 1) travelled.current = 0;
          else travelled.current = 99;
        }}
        onPointerMove={(e) => {
          const at = point(e);
          const before = pointers.current.get(e.pointerId);
          if (!before) {
            hover(threadAt(at));
            return;
          }
          const dx = at[0] - before[0];
          const dy = at[1] - before[1];
          const others = [...pointers.current].filter(
            ([id]) => id !== e.pointerId,
          );
          if (others.length && !locked) {
            const other = others[0][1];
            const was = Math.hypot(before[0] - other[0], before[1] - other[1]);
            const is = Math.hypot(at[0] - other[0], at[1] - other[1]);
            const mid: [number, number] = [
              (at[0] + other[0]) / 2,
              (at[1] + other[1]) / 2,
            ];
            // Fingers lead directly, without easing
            const [bx, by] = locate(...mid);
            camera.current.px *= is / Math.max(1, was);
            limits();
            const [nx, ny] = locate(...mid);
            camera.current.x += bx - nx;
            camera.current.y += by - ny;
            pan(dx / 2, dy / 2);
            pointers.current.set(e.pointerId, at);
            return;
          }
          travelled.current += Math.hypot(dx, dy);
          if (locked) {
            pointers.current.set(e.pointerId, at);
            return;
          }
          // A small wobble is still a click
          if (travelled.current > 5) {
            e.currentTarget.setAttribute("data-moving", "");
            hover(null);
            pan(dx, dy);
          }
          pointers.current.set(e.pointerId, at);
        }}
        onPointerUp={(e) => {
          const last = pointers.current.get(e.pointerId);
          release(e);
          if (!last) return;
          // A quick drag can end without a move event for its last stretch
          const at = point(e);
          const dx = at[0] - last[0];
          const dy = at[1] - last[1];
          travelled.current += Math.hypot(dx, dy);
          if (travelled.current > 5) {
            if (!locked && (dx || dy)) pan(dx, dy);
            return;
          }
          const thread = threadAt(at);
          if (thread !== null) onThread(thread);
        }}
        onPointerCancel={release}
        onPointerLeave={() => hover(null)}
        onKeyDown={(e) => {
          if (locked || e.ctrlKey || e.metaKey || e.altKey) return;
          const by = 60;
          const move = {
            ArrowLeft: [by, 0],
            ArrowRight: [-by, 0],
            ArrowUp: [0, by],
            ArrowDown: [0, -by],
          }[e.key];
          const middle: [number, number] = [size.width / 2, size.height / 2];
          if (move) pan(move[0], move[1]);
          else if (e.key === "+" || e.key === "=") zoomAt(1.35, middle);
          else if (e.key === "-") zoomAt(1 / 1.35, middle);
          else if (e.key === "0") {
            showAll();
            draw(false);
          } else return;
          e.preventDefault();
        }}
      />
    </div>
  );
});
