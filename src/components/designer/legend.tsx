import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { WeavingText } from "@/components/weaving-text";
import { useLoomPlayer } from "@/hooks/useLoomPlayer";
import { blankDoc } from "@/lib/defaults";
import { EYE, PEGS } from "@/lib/loom/geometry";
import type { LoomScene } from "@/lib/loom/scene";
import { BEAT, buildScript, PASS, type Script } from "@/lib/loom/script";
import { cn } from "@/lib/utils";
import { buildWeave } from "@/lib/weave";
import type { BandMode } from "@/types/inkle";

type Kind = {
  name: string;
  color: string;
  /** What these threads are. */
  meaning: string;
  /** How their row is woven. */
  row: string;
};
const HELD = "#2f7d4a";
const GOLD = "#e0a526";
const HEDDLED =
  "Heddled. Each goes through a heddle, a loop of string on the peg that holds it still.";
const KINDS: Record<BandMode, Kind[]> = {
  basic: [
    {
      name: "H",
      color: HELD,
      meaning: HEDDLED,
      row: "Push the U threads down. The H threads are on top, so they show.",
    },
    {
      name: "U",
      color: GOLD,
      meaning:
        "Unheddled. Nothing holds these, so your hand can move them down or up.",
      row: "Lift the U threads. Now they are on top, so they show.",
    },
  ],
  krokbragd: [
    {
      name: "H1",
      color: HELD,
      meaning: HEDDLED,
      row: "Push the U2 and U3 threads down. The H1 threads are on top, so they show.",
    },
    {
      name: "U2",
      color: GOLD,
      meaning:
        "Not on the peg. Loose heddles hold these, tied in a bundle in front of it.",
      row: "Lift the front bundle. Only the U2 threads rise, so they show.",
    },
    {
      name: "U3",
      color: "#b8432f",
      meaning:
        "Not on the peg. A second bundle of loose heddles holds these, behind it.",
      row: "Lift the back bundle. Only the U3 threads rise, so they show.",
    },
  ],
};
/** The order the threads are wound in. */
const ORDER: Record<BandMode, number[]> = {
  basic: [0, 1],
  krokbragd: [0, 1, 0, 2],
};
const THREADS = 13;
/** Rows woven before the first one shown, and the last that is played to. */
const FIRST = 6;
const LAST = 20;

/** A narrow band in thick yarn, with a color for each kind of thread. */
function practiceBand(mode: BandMode): Script {
  const order = ORDER[mode];
  const warps = Array.from({ length: THREADS }, (_, i) => {
    const row = order[i % order.length];
    const { name, color } = KINDS[mode][row];
    return {
      color: { name, hex: color, owned: false },
      row,
      sheds: [row],
      source: i,
    };
  });
  return buildScript({ ...buildWeave(blankDoc(mode)), warps }, 0.32);
}

/** The shuttle is in the gap of this row, about to go through. */
const midway = (script: Script, p: number) => {
  const { start, end } = script.picks[p];
  return start + ((end - start) * (BEAT[1] + PASS[0])) / 2;
};
const shedOf = ({ weave }: Script, p: number) =>
  weave.picks[p % weave.picks.length].shed;

type Label = {
  text: string;
  color?: string;
  at: (scene: LoomScene) => number[];
  /** From the spot to the label, in pixels. */
  away: [x: number, y: number];
};

function labelsFor(script: Script, mode: BandMode): Label[] {
  const { warps } = script.weave;
  const last = (row: number) => warps.findLastIndex((w) => w.row === row);
  const z = script.z[last(0)];
  const [held, ...open] = KINDS[mode];
  return [
    {
      text: `${held.name} thread`,
      color: held.color,
      at: (s) => s.onThread(last(0), EYE[0] + 0.7),
      away: [-44, -22],
    },
    ...open.map(
      ({ name, color }, k): Label => ({
        text: `${name} thread`,
        color,
        at: (s) => s.onThread(last(k + 1), k ? 52 : 43),
        away: k ? [30, 44] : [30, 62],
      }),
    ),
    {
      text: "Heddle",
      at: () => [
        (EYE[0] + PEGS.heddle[0]) / 2,
        (EYE[1] + PEGS.heddle[1]) / 2,
        z + 0.1,
      ],
      away: [30, 62],
    },
    ...(mode === "krokbragd"
      ? open.map(
          ({ name }, set): Label => ({
            text: `${name} bundle`,
            at: (s) => s.bundle(set),
            away: set ? [34, 20] : [-40, 40],
          }),
        )
      : []),
  ];
}

function LoomLesson({ mode }: { mode: BandMode }) {
  const script = useMemo(() => practiceBand(mode), [mode]);
  const labels = useMemo(() => labelsFor(script, mode), [script, mode]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<(HTMLDivElement | null)[]>([]);
  const [shed, setShed] = useState(0);
  const row = useRef(FIRST);
  const player = useLoomPlayer(canvas, script, midway(script, FIRST), "sheds");
  const { scene, watch, loaded, failed } = player;

  useEffect(
    () =>
      // Called at once too, for the picture that is already there
      watch(() => {
        const box = canvas.current;
        const loom = scene.current;
        if (!loaded || !box || !loom) return;
        const { clientWidth: wide, clientHeight: high } = box;
        const spots = labels.flatMap(({ at, away: [dx, dy] }, i) => {
          const mark = marks.current[i];
          const name = mark?.querySelector("span");
          if (!mark || !name) return [];
          const [u, v] = loom.project(at(loom));
          const [x, y] = [u * wide, v * high];
          mark.style.transform = `translate(${x}px, ${y}px)`;
          // Inside the picture, also on a narrow screen
          const long = name.offsetWidth;
          const left = x + (dx < 0 ? dx - long : dx - 12);
          return {
            mark,
            name,
            x,
            y,
            dx,
            left: Math.max(4, Math.min(wide - long - 4, left)),
            long,
            middle: y + dy,
          };
        });
        // From the top down, each clear of the ones before it
        spots.sort((a, b) => a.middle - b.middle);
        spots.forEach((s, i) => {
          const apart = s.name.offsetHeight + 4;
          for (const o of spots.slice(0, i))
            if (
              s.left < o.left + o.long + 4 &&
              o.left < s.left + s.long + 4 &&
              Math.abs(s.middle - o.middle) < apart
            )
              s.middle = o.middle + apart;
          const y = s.middle - s.y;
          s.name.style.transform = `translate(${s.left - s.x}px, calc(${y}px - 50%))`;
          s.mark.querySelector("path")?.setAttribute("d", `M0 0L${s.dx} ${y}`);
        });
      }),
    [watch, loaded, scene, labels],
  );

  const show = (next: number) => {
    if (next === shed) return;
    setShed(next);
    // Back to where the cloth is short, before it reaches the heddles
    if (row.current > LAST) {
      row.current = FIRST + ((row.current - FIRST) % script.weave.picks.length);
      player.jump(midway(script, row.current));
    }
    do row.current++;
    while (shedOf(script, row.current) !== next);
    const to = midway(script, row.current);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) player.jump(to);
    else player.playTo(to);
  };

  return (
    <>
      <div className="relative h-[38dvh] sm:h-[46dvh] max-h-[30rem] overflow-hidden rounded-md bg-[#f4efe6]">
        {failed ? (
          <p className="grid h-full place-items-center p-8 text-center">
            {failed === "load"
              ? "The loom did not load. Check your connection and reload the page."
              : "This browser cannot show 3D pictures."}
          </p>
        ) : (
          <canvas
            ref={canvas}
            aria-label="An inkle loom with a practice band on it"
            role="img"
            className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
          />
        )}
        {loaded &&
          !failed &&
          labels.map(({ text, color }, i) => (
            <div
              key={text}
              ref={(e) => {
                marks.current[i] = e;
              }}
              className="pointer-events-none absolute top-0 left-0"
            >
              <svg
                aria-hidden
                width="1"
                height="1"
                className="absolute overflow-visible"
              >
                <path stroke="#0f172a" strokeWidth="1.5" />
                <circle r="3.5" fill="#0f172a" stroke="#fff" />
              </svg>
              <span className="absolute top-0 left-0 flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs sm:px-2.5 sm:py-1 sm:text-sm font-medium whitespace-nowrap shadow-sm">
                {color && (
                  <span
                    className="size-3 rounded-full"
                    style={{ background: color }}
                  />
                )}
                {text}
              </span>
            </div>
          ))}
      </div>
      <div
        className={cn(
          "grid gap-3",
          mode === "krokbragd" ? "md:grid-cols-3" : "sm:grid-cols-2",
        )}
      >
        {KINDS[mode].map(({ name, color, meaning, row }, k) => (
          <button
            key={name}
            type="button"
            aria-pressed={shed === k}
            onClick={() => show(k)}
            className="flex flex-col items-start rounded-md border p-3 text-left text-sm hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary"
          >
            <span className="mb-1 flex items-center gap-2 text-base font-semibold">
              <span
                className="size-3.5 rounded-full"
                style={{ background: color }}
              />
              {name} row
            </span>
            <span>{meaning}</span>
            <span className="mt-1.5 text-muted-foreground">
              <WeavingText text={row} />
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/** What the row letters mean, shown on a loom for whoever asks. */
export function Legend({ mode }: { mode: BandMode }) {
  const krok = mode === "krokbragd";
  const names = krok ? "H1, U2 and U3" : "H and U";
  return (
    <Dialog>
      <DialogTrigger className="mt-3 text-xs text-muted-foreground underline underline-offset-2 pointer-coarse:py-2">
        What are {names}?
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>What are {names}?</DialogTitle>
          <DialogDescription>
            Each square in the draft is a thread on the loom, and its row says
            how that thread is held.
            {krok && <WeavingText text=" Weave H1, U2, H1, U3 and repeat." />}
          </DialogDescription>
        </DialogHeader>
        <LoomLesson mode={mode} />
      </DialogContent>
    </Dialog>
  );
}
