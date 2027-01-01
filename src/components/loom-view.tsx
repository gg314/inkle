import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { WeavingText } from "@/components/weaving-text";
import { type Playing, type Stops, useLoomPlayer } from "@/hooks/useLoomPlayer";
import { ROW_LABELS } from "@/lib/defaults";
import { buildScript, type Script, sameMoment } from "@/lib/loom/script";
import type { Weave } from "@/lib/weave";

/** Where each band was left, so a look at the draft does not start it over. */
const places = new WeakMap<Weave, { t: number; stops: Stops }>();

/** How the threads are moved for a row. */
const SHEDS = {
  basic: ["unheddled threads down", "unheddled threads up"],
  krokbragd: [
    "H1: U2 and U3 down",
    "U2: front bundle up",
    "U3: back bundle up",
  ],
};

/** What is on the loom right now, in numbers. */
function Count({ script, step }: { script: Script; step: number }) {
  const { kind, index } = script.steps[step];
  const { warps, picks, mode } = script.weave;
  const thread = kind === "fold" ? script.heddled[index] : index;
  if (kind === "wind" || kind === "tie" || kind === "fold") {
    const { color, row } = warps[thread];
    return (
      <>
        <span
          className="size-3.5 shrink-0 rounded-full border border-black/20"
          style={{ background: script.colors[thread] }}
        />
        <span>
          Thread {thread + 1} of {warps.length},{" "}
          <WeavingText
            text={
              mode === "krokbragd"
                ? ROW_LABELS.krokbragd[row]
                : row === 0
                  ? "heddled"
                  : "unheddled"
            }
          />
          {color && `, ${color.name}`}
        </span>
      </>
    );
  }
  if (kind === "pick" || kind === "handpick") {
    const { shed } = picks[index % picks.length];
    const pairs = script.hands[index]?.pairs.length;
    const byHand = pairs ? `, ${pairs} pairs by hand` : "";
    return (
      <span>
        Row {index + 1}, <WeavingText text={SHEDS[mode][shed]} />
        {byHand}
      </span>
    );
  }
  return null;
}

function Timeline({
  script,
  player,
}: {
  script: Script;
  player: ReturnType<typeof useLoomPlayer>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const { listen, jump } = player;
  useEffect(
    () =>
      listen((t) => {
        if (input.current) input.current.value = String(t);
        if (fill.current)
          fill.current.style.width = `${(100 * t) / script.duration}%`;
      }),
    [listen, script],
  );
  const stage = script.steps[player.step].stage;
  return (
    <div className="relative">
      <div className="flex gap-2 sm:gap-1">
        {script.stages.map((s) => (
          <button
            key={s.id}
            type="button"
            style={{ flex: `${s.end - s.start} 0 0` }}
            className={`pt-1.5 pb-1.5 text-left text-xs sm:text-sm ${
              s.id === stage
                ? "font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => jump(s.start)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-1.5 h-2 overflow-hidden rounded-full bg-black/10">
          <div ref={fill} className="h-full bg-primary" />
          {script.stages.slice(1).map((s) => (
            <div
              key={s.id}
              className="absolute top-0 h-full w-1 -translate-x-1/2 bg-white"
              style={{ left: `${(100 * s.start) / script.duration}%` }}
            />
          ))}
        </div>
        <input
          ref={input}
          type="range"
          aria-label="Position"
          min={0}
          max={script.duration}
          step={0.01}
          defaultValue={0}
          className="loom-range absolute inset-0 w-full"
          onChange={(e) => jump(Number(e.target.value), false)}
        />
      </div>
    </div>
  );
}

/** The band being designed, set up and woven on an inkle loom. */
type LoomViewProps = { weave: Weave; title: string; onClose: () => void };

/** Stopping at each color takes a warp that is wound one thread at a time. */
export function LoomView(props: LoomViewProps) {
  const { weave } = props;
  const [before, setBefore] = useState<Playing>();
  const stops = before?.stops ?? places.get(weave)?.stops ?? "stages";
  const oneByOne = stops === "colors";
  const script = useMemo(
    () => buildScript(weave, undefined, oneByOne),
    [weave, oneByOne],
  );
  return (
    <Loom
      key={String(oneByOne)}
      {...props}
      script={script}
      before={before}
      stops={stops}
      onStops={(next, now) => {
        const other = buildScript(weave, undefined, next.stops === "colors");
        places.set(weave, {
          t: sameMoment(script, other, now),
          stops: next.stops,
        });
        setBefore(next);
      }}
    />
  );
}

function Loom({
  weave,
  title,
  onClose,
  script,
  before,
  stops,
  onStops,
}: LoomViewProps & {
  script: Script;
  before?: Playing;
  stops: Stops;
  /** Starts over with another script, from the same moment. */
  onStops: (next: Playing, now: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLElement>(null);
  const [begin] = useState(() => places.get(weave)?.t ?? 0);
  const player = useLoomPlayer(
    canvas,
    script,
    begin,
    undefined,
    before ?? { stops, speed: 1, playing: begin === 0 },
  );
  const { playing, step } = player;
  const now = script.steps[step];
  const { time, listen } = player;
  const finished = time.current >= script.duration;
  // Why it stopped, when it stopped by itself
  const reached = !playing && player.arrived ? time.current : -1;
  const stage = script.stages.find((s) => s.done && s.end === reached);
  const color =
    player.stops === "colors"
      ? script.steps.find((s) => s.kind === "tie" && s.start === reached)
      : undefined;
  const waiting = stage || color;

  useEffect(() => {
    if (import.meta.env.MODE !== "production")
      Object.assign(window, { loom: { script, player } });
  });

  useEffect(() => root.current?.focus(), []);
  useEffect(
    () =>
      listen((t) => {
        places.set(weave, {
          t: t < script.duration ? t : 0,
          stops: player.stops,
        });
      }),
    [listen, weave, script, player.stops],
  );

  return (
    <main
      ref={root}
      tabIndex={-1}
      aria-label="On the loom"
      className="outline-none fixed inset-0 z-50 flex flex-col bg-[#f4efe6] short:flex-row"
    >
      <header className="pointer-events-none absolute inset-x-0 top-0 short:right-80 z-10 flex items-center gap-4 px-4 pt-3 md:px-6">
        <Button
          variant="outline"
          className="pointer-events-auto"
          onClick={onClose}
        >
          <ArrowLeft /> Back to the editor
        </Button>
        <h1 className="truncate text-2xl max-sm:sr-only">{title}</h1>
      </header>

      <div className="relative min-h-0 flex-1">
        {player.failed ? (
          <p className="absolute inset-0 grid place-items-center p-8 text-center">
            {player.failed === "load"
              ? "The loom did not load. Check your connection and reload the page."
              : "This browser cannot show 3D pictures."}
          </p>
        ) : (
          <>
            {!player.loaded && (
              <p className="absolute inset-0 grid place-items-center text-muted-foreground">
                Setting up the loom…
              </p>
            )}
            <canvas
              ref={canvas}
              className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
            />
          </>
        )}
        {player.turned && (
          <Button
            variant="outline"
            size="sm"
            className="absolute right-4 bottom-3 md:right-6"
            onClick={player.follow}
          >
            <Video /> Follow the action
          </Button>
        )}
      </div>

      <section
        aria-label="Playback"
        className="border-t bg-white px-4 pt-3 pb-4 md:px-6 short:w-80 short:shrink-0 short:overflow-y-auto short:border-t-0 short:border-l"
      >
        <div className="mb-1 flex h-25 flex-col justify-between gap-x-6 lg:h-15 lg:flex-row lg:items-baseline short:h-32 short:flex-col">
          <p className="text-base md:text-xl short:text-base">
            <WeavingText
              text={
                stage?.done ??
                (color
                  ? `Next color: ${script.weave.warps[color.index].color?.name ?? "plain"}. Cut the yarn and tie it on at the start peg.`
                  : now.caption)
              }
            />
          </p>
          <p className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground tabular-nums">
            {!stage && (
              <Count
                script={script}
                step={color ? script.steps.indexOf(color) : step}
              />
            )}
          </p>
        </div>
        <Timeline script={script} player={player} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="One step back"
            title="One step back"
            onClick={player.back}
          >
            <SkipBack />
          </Button>
          <Button
            className="w-28"
            disabled={!player.loaded}
            onClick={playing ? player.pause : player.play}
          >
            {playing ? <Pause /> : finished ? <RotateCcw /> : <Play />}
            {playing
              ? "Pause"
              : finished
                ? "Again"
                : waiting
                  ? "Continue"
                  : "Play"}
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="One step on"
            title="One step on"
            onClick={player.next}
          >
            <SkipForward />
          </Button>
          <div className="ml-auto flex gap-2 short:ml-0 short:flex-wrap">
            <Select
              value={player.stops}
              onValueChange={(v) => {
                const stops = v as Stops;
                if ((stops === "colors") === (player.stops === "colors"))
                  player.setStops(stops);
                else
                  onStops(
                    { stops, speed: player.speed, playing },
                    time.current,
                  );
              }}
            >
              <SelectTrigger aria-label="When to pause">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" position="popper">
                <SelectItem value="stages">Pause between stages</SelectItem>
                <SelectItem value="colors">Pause at color changes</SelectItem>
                <SelectItem value="never">Never pause</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={String(player.speed)}
              onValueChange={(v) => player.setSpeed(Number(v))}
            >
              <SelectTrigger aria-label="Speed">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" position="popper">
                {[0.25, 0.5, 1, 2, 4].map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {s}× speed
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </section>
    </main>
  );
}
