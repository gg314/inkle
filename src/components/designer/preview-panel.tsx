import {
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCw,
  Scan,
} from "lucide-react";
import { memo, useCallback, useRef, useState } from "react";
import { BandStage, type StageHandle } from "@/components/band-stage";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { Orientation } from "@/lib/render-band";
import { readStore, writeStore } from "@/lib/storage";
import type { Weave } from "@/lib/weave";

export type ViewSettings = {
  orientation: Orientation;
  background: "light-wood" | "medium-wood" | "dark-wood" | "plain";
  /** Zooming and moving are switched on, and their controls shown. */
  unlocked: boolean;
};

const TOUCH = "pointer-coarse:size-10";
const FLOATING =
  "bg-background/90 shadow-sm hover:bg-background pointer-coarse:h-10";
const BACKGROUNDS = [
  ["light-wood", "Light wood"],
  ["medium-wood", "Medium wood"],
  ["dark-wood", "Dark wood"],
  ["plain", "Plain"],
] as const;

type PreviewPanelProps = {
  weave: Weave;
  title: string;
  view: ViewSettings;
  onView: (view: ViewSettings) => void;
  /** Narrow screens only have room for the sideways band. */
  canTurn: boolean;
  /** Fills the window, with the editor out of the way. */
  full: boolean;
  onFull: (full: boolean) => void;
  focusPick?: number;
  /** Changes when another band is opened, which is then shown whole. */
  opened: number;
  onHover: (thread: number | null) => void;
  onThread: (thread: number) => void;
};

export const PreviewPanel = memo(function PreviewPanel({
  weave,
  title,
  view,
  onView,
  canTurn,
  full,
  onFull,
  focusPick,
  opened,
  onHover,
  onThread,
}: PreviewPanelProps) {
  const stage = useRef<StageHandle>(null);
  const [thread, setThread] = useState<number | null>(null);
  const [hint, setHint] = useState(() => !readStore("moved"));
  const touch = useMediaQuery("(pointer: coarse)");
  const { unlocked } = view;
  const vertical = view.orientation === "vertical";
  const turn = vertical ? "Lay the band sideways" : "Stand the band up";
  // The band that was zoomed or moved, until the view fits again
  const [movedIn, setMovedIn] = useState<number | null>(null);
  const openedNow = useRef(opened);
  openedNow.current = opened;
  const fit = () => {
    stage.current?.fit();
    setMovedIn(null);
  };
  const moved = useCallback(() => {
    setMovedIn(openedNow.current);
    setHint(false);
    writeStore("moved", true);
  }, []);
  const hover = useCallback(
    (t: number | null) => {
      setThread(t);
      onHover(t);
    },
    [onHover],
  );
  const warp = thread === null ? null : weave.warps[thread];

  return (
    <section
      id="preview"
      aria-label="Preview"
      className="relative h-full"
      onKeyDown={(e) => {
        if (full && e.key === "Escape") onFull(false);
      }}
    >
      <BandStage
        ref={stage}
        weave={weave}
        orientation={view.orientation}
        background={
          view.background === "plain" ? null : `/${view.background}.jpg`
        }
        label={`Woven preview of ${title || "your band"}`}
        locked={!view.unlocked}
        focusPick={focusPick}
        opened={opened}
        onHover={hover}
        onThread={onThread}
        onMoved={moved}
      />
      {unlocked && (warp || hint) && (
        <p className="pointer-events-none absolute bottom-16 left-1/2 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-md bg-black/70 px-2.5 py-1 text-center text-xs text-balance text-white">
          {warp
            ? `Thread ${(thread ?? 0) + 1}${
                warp.source === thread
                  ? ""
                  : ` (${warp.source + 1} in the draft)`
              }, ${warp.color?.name ?? "no color"}`
            : touch
              ? "Pinch to zoom, drag to move, tap a thread to find it in the draft"
              : "Scroll to zoom, drag to move, click a thread to find it in the draft"}
        </p>
      )}
      <div className="absolute top-3 right-3 flex gap-2">
        {!unlocked && movedIn === opened && (
          <Button
            variant="secondary"
            size="sm"
            className={FLOATING}
            title="Show the whole width"
            onClick={fit}
          >
            <Scan /> Fit
          </Button>
        )}
        <Button
          id="preview-lock"
          variant="secondary"
          size="sm"
          className={FLOATING}
          aria-label={
            unlocked
              ? "Lock the preview"
              : "Unlock the preview to zoom and move"
          }
          title={
            unlocked
              ? "Lock the preview"
              : "Unlock the preview to zoom and move"
          }
          onClick={() => {
            // The view stays as it was left; Fit brings the whole width back
            if (unlocked) onFull(false);
            onView({ ...view, unlocked: !unlocked });
          }}
        >
          {unlocked ? <LockOpen /> : <Lock />}
          {!unlocked && hint && "Zoom and move"}
        </Button>
      </div>
      {unlocked && (
        <div
          id="preview-controls"
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-lg bg-background p-1 shadow-md"
        >
          <Button
            variant="ghost"
            size="icon-sm"
            className={TOUCH}
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => stage.current?.zoomBy(1 / 1.5)}
          >
            <Minus />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className={TOUCH}
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => stage.current?.zoomBy(1.5)}
          >
            <Plus />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="pointer-coarse:h-10"
            title="Show the whole width"
            onClick={fit}
          >
            <Scan /> Fit
          </Button>
          {canTurn && (
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-10"
              aria-label={turn}
              title={turn}
              onClick={() =>
                onView({
                  ...view,
                  orientation: vertical ? "horizontal" : "vertical",
                })
              }
            >
              <RotateCw /> Turn
            </Button>
          )}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className={TOUCH}
                aria-label="Background"
                title="Background"
              >
                <span
                  className="size-4.5 rounded-sm border border-gray-500 bg-stone-100 bg-cover"
                  style={
                    view.background === "plain"
                      ? undefined
                      : { backgroundImage: `url(/${view.background}.jpg)` }
                  }
                />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56" side="top">
              <p className="mb-2 text-sm font-medium">Background</p>
              <div className="grid grid-cols-4 gap-2">
                {BACKGROUNDS.map(([id, name]) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={name}
                    title={name}
                    aria-pressed={view.background === id}
                    className="h-9 rounded-md border bg-stone-100 bg-cover aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2"
                    style={
                      id === "plain"
                        ? undefined
                        : { backgroundImage: `url(/${id}.jpg)` }
                    }
                    onClick={() => onView({ ...view, background: id })}
                  />
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            size={full ? "sm" : "icon-sm"}
            className={full ? "pointer-coarse:h-10" : TOUCH}
            aria-label={full ? "Back to the editor" : "Fill the window"}
            title={full ? "Back to the editor" : "Fill the window"}
            onClick={() => onFull(!full)}
          >
            {full ? (
              <>
                <Minimize2 /> Back to the editor
              </>
            ) : (
              <Maximize2 />
            )}
          </Button>
        </div>
      )}
    </section>
  );
});
