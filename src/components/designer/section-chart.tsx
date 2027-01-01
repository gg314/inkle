import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { LOWERED, ROW_LABELS } from "@/lib/defaults";
import { uid } from "@/lib/document";
import { isUp, type Warp, type WeaveIssue } from "@/lib/weave";
import type { Section } from "@/types/inkle";

export type ChartTool = "swap" | "single" | "reset";

const GUTTER = 34;

type SectionChartProps = {
  section: Section;
  warps: Warp[];
  issues: WeaveIssue[];
  tool: ChartTool;
  symmetric: boolean;
  onChange: (flips: number[][], stroke: string) => void;
};

/** Pick-up chart: one row per pick, read from the bottom up. */
export function SectionChart({
  section,
  warps,
  issues,
  tool,
  symmetric,
  onChange,
}: SectionChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [room, setRoom] = useState(700);
  const [cursor, setCursor] = useState({ p: 0, t: 2 });
  const [focused, setFocused] = useState(false);
  const drag = useRef<{ up: boolean; id: string; p: number; t: number } | null>(
    null,
  );
  const latest = useRef(section.flips);
  latest.current = section.flips;

  const touch = useMediaQuery("(pointer: coarse)");
  const ROW = touch ? 30 : 17;
  const HEAD = 2 * ROW + 18;
  const n = warps.length;
  const cell = Math.max(
    touch ? 28 : 11,
    Math.min(touch ? 34 : 24, (room - 2 * GUTTER - 16) / n),
  );
  const width = 2 * GUTTER + n * cell;
  const height = HEAD + section.picks * ROW + 2;
  const p = Math.min(cursor.p, section.picks - 1);
  const t = Math.min(cursor.t, n - 1);
  const up = (pick: number, thread: number) =>
    isUp(warps[thread], thread, {
      shed: pick % 2,
      flips: section.flips[pick],
      section: 0,
      index: pick,
    });
  const longFloats = useMemo(
    () =>
      new Set(
        issues.flatMap((i) =>
          i.kind === "float" ? [`${i.pick}-${i.thread}`] : [],
        ),
      ),
    [issues],
  );
  const shared = useMemo(
    () => new Set(issues.flatMap((i) => (i.kind === "shed" ? [i.pick] : []))),
    [issues],
  );

  useLayoutEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setRoom(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    // Setting the size reallocates the canvas, so only when it changed
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (node.width !== w) node.width = w;
    if (node.height !== h) node.height = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.font = "11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    const box = (x: number, y: number, fill: string, line: string) => {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, cell, ROW);
      ctx.strokeStyle = line;
      ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, ROW - 1);
    };
    ctx.lineWidth = 1;
    ctx.textAlign = "center";
    for (let i = 0; i < n; i++) {
      const x = GUTTER + i * cell;
      if (i === 0 || (i + 1) % 5 === 0) {
        ctx.fillStyle = "#5b6270";
        ctx.fillText(String(i + 1), x + cell / 2, 8);
      }
      for (let r = 0; r < 2; r++) {
        if (warps[i].row === r)
          box(x, 16 + r * ROW, warps[i].color?.hex ?? "#fff", "#374151");
        else {
          ctx.fillStyle = "#eef0f3";
          ctx.fillRect(x, 16 + r * ROW, cell, ROW);
        }
      }
    }
    ctx.fillStyle = "#5b6270";
    ROW_LABELS.basic.forEach((label, r) => {
      ctx.fillText(label, GUTTER - 12, 16 + (r + 0.5) * ROW);
    });
    for (let pick = 0; pick < section.picks; pick++) {
      const y = HEAD + (section.picks - 1 - pick) * ROW;
      ctx.fillStyle = shared.has(pick) ? "#b42318" : "#5b6270";
      ctx.textAlign = "right";
      ctx.fillText(String(pick + 1), GUTTER - 7, y + ROW / 2);
      ctx.textAlign = "left";
      ctx.fillText(
        ROW_LABELS.basic[pick % 2] + (shared.has(pick) ? " !" : ""),
        width - GUTTER + 7,
        y + ROW / 2,
      );
      for (let i = 0; i < n; i++) {
        const x = GUTTER + i * cell;
        const raised = isUp(warps[i], i, {
          shed: pick % 2,
          flips: section.flips[pick],
          section: 0,
          index: pick,
        });
        box(
          x,
          y,
          raised ? (warps[i].color?.hex ?? "#ffffff") : LOWERED,
          "#ffffff",
        );
        if (section.flips[pick].includes(i)) {
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + ROW / 2, 2.6, 0, 7);
          ctx.fillStyle = raised ? "#fff" : "#475569";
          ctx.fill();
          ctx.strokeStyle = "#0f172a";
          ctx.stroke();
        }
        if (longFloats.has(`${pick}-${i}`)) {
          ctx.fillStyle = "#d92d20";
          ctx.fillRect(x, y, 3, ROW);
        }
      }
    }
    if (focused) {
      ctx.strokeStyle = "#1d4ed8";
      ctx.lineWidth = 3;
      ctx.strokeRect(
        GUTTER + t * cell + 1,
        HEAD + (section.picks - 1 - p) * ROW + 1,
        cell - 2,
        ROW - 2,
      );
    }
  }, [
    section,
    warps,
    cell,
    width,
    height,
    n,
    p,
    t,
    focused,
    longFloats,
    shared,
    ROW,
    HEAD,
  ]);

  const paint = (
    cells: { p: number; t: number }[],
    raise: boolean,
    id: string,
  ) => {
    const flips = [...latest.current];
    const put = (pick: number, thread: number, wantUp: boolean | null) => {
      // The outermost threads stay put: they hold the edge together
      if (thread <= 0 || thread >= n - 1) return;
      const natural = warps[thread].sheds.includes(pick % 2);
      const rest = flips[pick].filter((x) => x !== thread);
      flips[pick] =
        wantUp !== null && wantUp !== natural
          ? [...rest, thread].sort((a, b) => a - b)
          : rest;
    };
    for (const c of cells) {
      const targets = symmetric ? [c.t, n - 1 - c.t] : [c.t];
      for (const thread of targets) {
        if (tool === "single") put(c.p, thread, raise);
        else {
          const heddled = thread - (thread % 2);
          if (heddled <= 0 || heddled + 1 >= n - 1) continue;
          put(c.p, heddled, tool === "reset" ? null : raise);
          put(c.p, heddled + 1, tool === "reset" ? null : !raise);
        }
      }
    }
    latest.current = flips;
    onChange(flips, id);
  };

  // Open at pick 1, at the bottom, and keep the keyboard cursor in sight
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the cursor or section changes
  useLayoutEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const top = HEAD + (section.picks - 1 - p) * ROW;
    if (top < node.scrollTop + ROW) node.scrollTop = top - ROW;
    else if (top + 2 * ROW > node.scrollTop + node.clientHeight)
      node.scrollTop = top + 2 * ROW - node.clientHeight;
    const left = GUTTER + t * cell;
    if (left < node.scrollLeft + cell) node.scrollLeft = left - cell;
    else if (left + 2 * cell > node.scrollLeft + node.clientWidth)
      node.scrollLeft = left + 2 * cell - node.clientWidth;
  }, [p, t, section.id, section.picks]);
  // The page too, when the chart is taller than the window
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the cursor
  useLayoutEffect(() => {
    if (focused) marker.current?.scrollIntoView({ block: "nearest" });
  }, [p, t, focused]);

  // One update per frame, however fast the pointer reports
  const queue = useRef<{ p: number; t: number }[]>([]);
  const frame = useRef(0);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const flush = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const cells = queue.current;
    queue.current = [];
    if (cells.length && drag.current)
      paintRef.current(cells, drag.current.up, drag.current.id);
  };

  const hit = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const thread = Math.floor((e.clientX - rect.left - GUTTER) / cell);
    const pick =
      section.picks - 1 - Math.floor((e.clientY - rect.top - HEAD) / ROW);
    return thread < 0 || thread >= n || pick < 0 || pick >= section.picks
      ? null
      : { p: pick, t: thread };
  };
  /** For pairs, "raise" means the heddled color shows. */
  const wanted = (pick: number, thread: number) => {
    const next = !up(pick, thread);
    return tool === "swap" && thread % 2 ? !next : next;
  };
  const start = (c: { p: number; t: number }) => {
    const id = uid();
    const raise = wanted(c.p, c.t);
    paint([c], raise, id);
    return { up: raise, id, ...c };
  };

  const state = up(p, t);
  const moved = section.flips[p].includes(t);

  return (
    <div>
      <div
        ref={wrap}
        className="relative max-h-[60vh] overflow-auto rounded-md border bg-white"
      >
        <span
          ref={marker}
          aria-hidden
          className="pointer-events-none absolute w-px scroll-my-8"
          style={{
            left: GUTTER + t * cell,
            top: HEAD + (section.picks - 1 - p) * ROW,
            height: ROW,
          }}
        />
        {/* biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: an application needs its own keys */}
        <canvas
          ref={canvas}
          role="application"
          tabIndex={0}
          aria-label={`Pick-up chart for ${section.name}. Arrow keys move, Space changes a thread.`}
          aria-describedby="chart-readout"
          className="block cursor-crosshair outline-none"
          style={{ width, height }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onPointerDown={(e) => {
            const c = hit(e);
            if (!c || e.button !== 0 || e.pointerType === "touch") return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setCursor(c);
            drag.current = start(c);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            const c = hit(e);
            if (!d || !c || (c.p === d.p && c.t === d.t)) return;
            const steps = Math.max(Math.abs(c.p - d.p), Math.abs(c.t - d.t));
            for (let i = 1; i <= steps; i++)
              queue.current.push({
                p: Math.round(d.p + ((c.p - d.p) * i) / steps),
                t: Math.round(d.t + ((c.t - d.t) * i) / steps),
              });
            if (!frame.current) frame.current = requestAnimationFrame(flush);
            drag.current = { ...d, ...c };
            setCursor(c);
          }}
          onPointerUp={(e) => {
            flush();
            if (e.pointerType === "touch" && !drag.current) {
              const c = hit(e);
              if (c) {
                setCursor(c);
                start(c);
              }
            }
            drag.current = null;
          }}
          onPointerCancel={() => {
            flush();
            drag.current = null;
          }}
          onKeyDown={(e) => {
            const move = {
              ArrowUp: [1, 0],
              ArrowDown: [-1, 0],
              ArrowLeft: [0, -1],
              ArrowRight: [0, 1],
            }[e.key];
            if (move)
              setCursor({
                p: Math.min(section.picks - 1, Math.max(0, p + move[0])),
                t: Math.min(n - 1, Math.max(0, t + move[1])),
              });
            else if (e.key === " " || e.key === "Enter") start({ p, t });
            else return;
            e.preventDefault();
          }}
        />
      </div>
      <p
        id="chart-readout"
        aria-live="polite"
        className="mt-2 text-sm text-muted-foreground"
      >
        Pick {p + 1}, thread {t + 1} ({warps[t].color?.name ?? "no color"}):{" "}
        {state ? "up" : "down"}
        {moved && (state ? ", picked up by hand" : ", pushed down by hand")}
        {(t === 0 || t === n - 1) && ". Edge threads stay plain."}
      </p>
    </div>
  );
}
