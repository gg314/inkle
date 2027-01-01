import { memo, useLayoutEffect, useRef, useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getOwner, isDoubleShedEdge, ROW_HELP } from "@/lib/defaults";
import { uid } from "@/lib/document";
import { cn } from "@/lib/utils";
import { activeGroups, draftWidth, type Range } from "@/lib/weave";
import type { BandDoc, Color, Repeater } from "@/types/inkle";

export type Cell = { row: number; col: number };

type DraftGridProps = {
  doc: BandDoc;
  highlight: number | null;
  selection: Range | null;
  onSelect: (range: Range | null) => void;
  /** Dragging or tapping threads selects them instead of using a tool. */
  selecting: boolean;
  /** `stroke` stays the same for one drag, so it undoes in one step. */
  onCells: (cells: Cell[], stroke: string) => void;
  /** Settings for one repeat, opened from its bracket. */
  renderRepeat: (repeater: Repeater) => React.ReactNode;
};

/** Cell sizes in px: comfortable, and the least before the draft wraps. */
const FINE = { full: 28, least: 22 };
const COARSE = { full: 38, least: 28 };
const LABELS = 32;

/** Wide drafts wrap onto more lines, so every thread is always in view. */
function layOut(n: number, width: number, coarse: boolean) {
  const { full, least } = coarse ? COARSE : FINE;
  const room = Math.max(least * 5, width - LABELS);
  let perLine = n;
  if (n * least > room) {
    const most = Math.max(5, Math.floor(room / least / 5) * 5);
    const lines = Math.ceil(n / most);
    perLine = Math.min(most, Math.ceil(n / lines / 5) * 5);
  }
  return { perLine, cell: Math.min(full, Math.floor(room / perLine)) };
}

const HATCH =
  "repeating-linear-gradient(-45deg, transparent, transparent 3.3px, rgba(0,0,0,.10) 3.3px, rgba(0,0,0,.10) 6.6px)";
const ROW_NAMES = {
  basic: ["heddled", "unheddled"],
  krokbragd: ["shed 1", "shed 2", "shed 3"],
};

const DraftCell = memo(function DraftCell({
  row,
  col,
  color,
  focusable,
  both,
  name,
  selected,
}: {
  row: number;
  col: number;
  color: Color | null;
  focusable: boolean;
  both: boolean;
  name: string;
  selected: boolean;
}) {
  return (
    <button
      type="button"
      data-row={row}
      data-col={col}
      tabIndex={focusable ? 0 : -1}
      aria-label={`Thread ${col + 1}, ${name}${both ? " and shed 3" : ""}, ${color?.name ?? "no color"}`}
      title={color?.name}
      aria-pressed={selected || undefined}
      className="relative h-(--cell) w-(--cell) shrink-0 border border-gray-700 p-0 -outline-offset-2 focus-visible:z-10 focus-visible:outline-3 focus-visible:outline-blue-600"
      style={color ? { backgroundColor: color.hex } : { background: HATCH }}
    >
      {both && (
        <span className="pointer-events-none absolute right-0 bottom-0 rounded-tl-sm bg-white px-0.5 text-[9px] leading-[11px] font-semibold text-black">
          +3
        </span>
      )}
    </button>
  );
});

export function DraftGrid({
  doc,
  highlight,
  selection,
  onSelect,
  selecting,
  onCells,
  renderRepeat,
}: DraftGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const coarse = useMediaQuery("(pointer: coarse)");
  const stroke = useRef<{ id: string; last: Cell } | null>(null);
  /** The fixed end of a selection being dragged, tapped or grown by keyboard. */
  const anchor = useRef<number | null>(null);
  const dragging = useRef(false);
  const pointer = useRef("mouse");
  const [focusCol, setFocusCol] = useState(0);
  const n = draftWidth(doc);
  const active = Math.min(focusCol, n - 1);
  const groups = activeGroups(doc);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { perLine, cell: size } = layOut(n, width, coarse);
  const lines = Array.from({ length: Math.ceil(n / perLine) }, (_, l) => ({
    from: l * perLine,
    to: Math.min(n, (l + 1) * perLine),
  }));

  const cellAt = (target: Element | null): Cell | null => {
    const el = target?.closest<HTMLElement>("[data-col]");
    if (!el || !root.current?.contains(el)) return null;
    return { row: Number(el.dataset.row ?? -1), col: Number(el.dataset.col) };
  };
  const usable = ({ row, col }: Cell) =>
    getOwner(doc.mode, col, n, doc.edge) === row || !!doc.rows[row].colors[col];

  const span = (a: number, b: number): Range => ({
    start: Math.min(a, b),
    end: Math.max(a, b) + 1,
  });
  const focusOn = (col: number) => {
    setFocusCol(col);
    root.current
      ?.querySelector<HTMLElement>(
        `button[data-col="${col}"][data-row="${getOwner(doc.mode, col, n, doc.edge)}"]`,
      )
      ?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const from = cellAt(e.target as Element)?.col;
    if (from === undefined) return;
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: lines.length > 1 ? -perLine : -1,
      ArrowDown: lines.length > 1 ? perLine : 1,
      PageUp: -10,
      PageDown: 10,
      Home: -n,
      End: n,
    }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const col = Math.min(n - 1, Math.max(0, from + step));
    if (e.shiftKey) {
      if (!selection || anchor.current === null) anchor.current = from;
      onSelect(span(anchor.current, col));
    }
    focusOn(col);
  };

  /** Two taps make a range: the first thread, then the last. */
  const tapSelect = (col: number) => {
    if (selection && anchor.current !== null) {
      onSelect(span(anchor.current, col));
      anchor.current = null;
    } else {
      anchor.current = col;
      onSelect(span(col, col));
    }
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot lay out this grid
    <div
      ref={root}
      role="group"
      aria-label="Warping draft. Arrow keys move between threads, Space paints, Shift with arrows selects."
      className="select-none"
      style={{ "--cell": `${size}px` } as React.CSSProperties}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const cell = cellAt(e.target);
        if (cell) setFocusCol(cell.col);
      }}
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
        const cell = cellAt(e.target as Element);
        // Touch acts on tap, so that dragging still scrolls the page
        if (!cell || e.button !== 0 || e.pointerType === "touch") return;
        if (selecting || cell.row < 0 || e.shiftKey) {
          if (!e.shiftKey || anchor.current === null || !selection)
            anchor.current = e.shiftKey ? active : cell.col;
          dragging.current = true;
          setFocusCol(cell.col);
          onSelect(span(anchor.current, cell.col));
          return;
        }
        const id = uid();
        // An empty square holds no thread, but a drag along its row may start there
        stroke.current = { id, last: cell };
        if (usable(cell)) onCells([cell], id);
      }}
      onPointerMove={(e) => {
        if (!(e.buttons & 1)) {
          stroke.current = null;
          dragging.current = false;
          return;
        }
        if (!stroke.current && !dragging.current) return;
        const cell = cellAt(document.elementFromPoint(e.clientX, e.clientY));
        if (!cell) return;
        if (dragging.current) {
          const next = span(anchor.current ?? cell.col, cell.col);
          if (next.start !== selection?.start || next.end !== selection.end)
            onSelect(next);
          return;
        }
        const current = stroke.current;
        if (!current || cell.row < 0) return;
        if (cell.col === current.last.col && cell.row === current.last.row)
          return;
        // Fill in cells a fast drag skipped, but not when changing lines
        const cells: Cell[] = [];
        const dir = Math.sign(cell.col - current.last.col);
        const sameLine =
          Math.floor(cell.col / perLine) ===
          Math.floor(current.last.col / perLine);
        for (
          let c = current.last.col + dir;
          sameLine && dir && c !== cell.col;
          c += dir
        )
          cells.push({ row: cell.row, col: c });
        cells.push(cell);
        current.last = cell;

        onCells(cells.filter(usable), current.id);
      }}
      onPointerUp={() => {
        stroke.current = null;
        dragging.current = false;
      }}
      onClick={(e) => {
        const cell = cellAt(e.target as Element);
        const keyboard = e.detail === 0;
        if (cell && (keyboard || pointer.current === "touch")) {
          if (selecting || cell.row < 0) tapSelect(cell.col);
          else if (usable(cell)) onCells([cell], uid());
        }
        pointer.current = "mouse";
      }}
    >
      {width > 0 &&
        lines.map(({ from, to }) => (
          <div key={from} className="relative mb-3 w-fit last:mb-0">
            <div
              className="flex pl-8 text-[11px] text-muted-foreground"
              aria-hidden
            >
              {Array.from({ length: to - from }, (_, k) => {
                const c = from + k;
                const inside =
                  selection && c >= selection.start && c < selection.end;
                return (
                  <span
                    key={c}
                    data-col={c}
                    title="Drag to select threads"
                    className={cn(
                      "h-6 w-(--cell) shrink-0 cursor-col-resize text-center leading-6 tabular-nums hover:bg-accent pointer-coarse:h-8 pointer-coarse:leading-8",
                      inside && "bg-blue-100 text-blue-950 hover:bg-blue-100",
                      highlight === c &&
                        "rounded-sm bg-slate-200 font-semibold text-foreground hover:bg-slate-200",
                    )}
                  >
                    {k === 0 || (c + 1) % 5 === 0 || highlight === c
                      ? c + 1
                      : "·"}
                  </span>
                );
              })}
            </div>
            {doc.rows.map((row, r) => (
              <div key={row.label} className="flex items-center">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger
                      tabIndex={-1}
                      className="w-8 shrink-0 cursor-help text-left text-sm font-medium text-muted-foreground"
                    >
                      {row.label}
                    </TooltipTrigger>
                    <TooltipContent>{ROW_HELP[doc.mode][r]}</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                {row.colors.slice(from, to).map((color, k) => {
                  const c = from + k;
                  const owned = getOwner(doc.mode, c, n, doc.edge) === r;
                  return owned || color ? (
                    <DraftCell
                      key={c}
                      row={r}
                      col={c}
                      color={color}
                      focusable={c === active}
                      both={isDoubleShedEdge(doc.mode, c, n, doc.edge)}
                      name={ROW_NAMES[doc.mode][r]}
                      selected={
                        !!selection && c >= selection.start && c < selection.end
                      }
                    />
                  ) : (
                    <span
                      key={c}
                      data-row={r}
                      data-col={c}
                      className="h-(--cell) w-(--cell) shrink-0 bg-muted"
                    />
                  );
                })}
              </div>
            ))}
            {selection && selection.start < to && selection.end > from && (
              <div
                className="pointer-events-none absolute top-6 bg-blue-500/10 ring-2 ring-blue-600 pointer-coarse:top-8"
                style={{
                  left: `calc(${LABELS}px + var(--cell) * ${Math.max(selection.start, from) - from})`,
                  width: `calc(var(--cell) * ${Math.min(selection.end, to) - Math.max(selection.start, from)})`,
                  height: `calc(var(--cell) * ${doc.rows.length})`,
                }}
              />
            )}
            {groups.map((group, g) => {
              const here = group.filter(
                (r) => r.start < to && r.start + r.length > from,
              );
              if (!here.length) return null;
              return (
                <div key={g} className="relative mt-1.5 h-7">
                  {here.map((r) => {
                    const a = Math.max(r.start, from);
                    const b = Math.min(r.start + r.length, to);
                    // One button for a repeat that runs over several lines
                    const first = r.start >= from;
                    return (
                      <div
                        key={r.start}
                        className={cn(
                          "absolute top-0 h-2 border-b border-gray-800",
                          first && "border-l",
                          r.start + r.length <= to && "border-r",
                        )}
                        style={{
                          left: `calc(${LABELS}px + var(--cell) * ${a - from})`,
                          width: `calc(var(--cell) * ${b - a})`,
                        }}
                      >
                        {first && (
                          <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-white">
                            {renderRepeat(r)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}
