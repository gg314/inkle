import { useRef, useState } from "react";
import { readStore, writeStore } from "@/lib/storage";
import { cn } from "@/lib/utils";

const LIMITS = { min: 12, max: 82 };

type SplitViewProps = {
  /** Side by side, or stacked with the second pane on top. */
  sideBySide: boolean;
  /** Share of the space the second pane starts with, in percent. */
  initial: { sideBySide: number; stacked: number };
  /** Give the second pane everything, keeping the first alive but hidden. */
  asideOnly: boolean;
  main: React.ReactNode;
  aside: React.ReactNode;
};

/**
 * Two panes with a draggable divider. Turning it only changes styles, so
 * whatever you were typing, drawing or zoomed into stays as it was.
 */
export function SplitView({
  sideBySide,
  initial,
  asideOnly,
  main,
  aside,
}: SplitViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState(() => ({
    ...initial,
    ...readStore<typeof initial>("split"),
  }));
  const key = sideBySide ? "sideBySide" : "stacked";
  const size = sizes[key];
  const resize = (next: number) =>
    setSizes((s) => ({
      ...s,
      [key]: Math.min(LIMITS.max, Math.max(LIMITS.min, next)),
    }));
  return (
    <div
      ref={root}
      className={cn(
        "flex min-h-0 flex-1",
        sideBySide ? "flex-row" : "flex-col-reverse",
      )}
    >
      <div className={cn("min-h-0 min-w-0 flex-1", asideOnly && "hidden")}>
        {main}
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: an hr cannot be dragged or focused */}
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize the preview"
        aria-orientation={sideBySide ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(size)}
        aria-valuemin={LIMITS.min}
        aria-valuemax={LIMITS.max}
        className={cn(
          "group relative z-10 flex shrink-0 touch-none items-center justify-center bg-border outline-none after:absolute focus-visible:bg-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600",
          sideBySide
            ? "w-px cursor-col-resize after:inset-y-0 after:-inset-x-2"
            : "h-px cursor-row-resize after:inset-x-0 after:-inset-y-2",
          asideOnly && "hidden",
        )}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const box = root.current?.getBoundingClientRect();
          if (!box || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          resize(
            sideBySide
              ? (100 * (box.right - e.clientX)) / box.width
              : (100 * (e.clientY - box.top)) / box.height,
          );
        }}
        onLostPointerCapture={() => writeStore("split", sizes)}
        onKeyDown={(e) => {
          const step = {
            ArrowLeft: sideBySide ? 2 : 0,
            ArrowRight: sideBySide ? -2 : 0,
            ArrowUp: sideBySide ? 0 : -2,
            ArrowDown: sideBySide ? 0 : 2,
          }[e.key];
          if (!step) return;
          e.preventDefault();
          resize(size + step);
        }}
      >
        <span
          className={cn(
            "rounded-full border bg-background group-hover:bg-accent",
            sideBySide ? "h-8 w-2" : "h-2 w-8",
          )}
        />
      </div>
      <div
        className="min-h-0 min-w-0 shrink-0"
        style={
          sideBySide
            ? { width: `${asideOnly ? 100 : size}%` }
            : { height: `${asideOnly ? 100 : size}%` }
        }
      >
        {aside}
      </div>
    </div>
  );
}
