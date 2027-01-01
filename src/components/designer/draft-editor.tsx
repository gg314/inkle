import {
  Copy,
  Eraser,
  FlipHorizontal2,
  Minus,
  MousePointer2,
  Paintbrush,
  Plus,
  Repeat,
  Replace,
  Trash2,
  UnfoldHorizontal,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ColorList } from "@/components/color-list";
import { ColorPicker } from "@/components/color-picker";
import { type Cell, DraftGrid } from "@/components/designer/draft-grid";
import { Legend } from "@/components/designer/legend";
import { RepeatPopover } from "@/components/designer/repeat-popover";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Designer } from "@/hooks/useDesigner";
import { announce } from "@/lib/announce";
import { EDGE_WIDTHS, getOwner, krokbragdMinWarps } from "@/lib/defaults";
import { cn } from "@/lib/utils";
import {
  activeGroups,
  blockRange,
  draftWidth,
  duplicateThreads,
  paintCells,
  type Range,
  repeaterProblem,
  replaceColor,
  setDraftWidth,
  setEdgeWidth,
  spliceThreads,
  type ThreadSummary,
  widenEdges,
  writeOutMirror,
} from "@/lib/weave";
import type { BandDoc, Color, Repeater } from "@/types/inkle";

export type Tool = "paint" | "erase" | "select";

type DraftEditorProps = {
  designer: Designer;
  summary: ThreadSummary;
  tool: Tool;
  setTool: (tool: Tool) => void;
  color: Color;
  setColor: (color: Color) => void;
  highlight: number | null;
  selection: Range | null;
  setSelection: (range: Range | null) => void;
  onYarn: () => void;
};

const TOOLS = [
  ["paint", "Paint", Paintbrush],
  ["erase", "Erase", Eraser],
  ["select", "Select", MousePointer2],
] as const;

const EDGE_NAMES: Record<number, string> = {
  1: "None",
  3: "3 threads",
  5: "5 threads (usual)",
  7: "7 threads",
};

const same = (a: Repeater, b: Repeater) =>
  a.start === b.start && a.length === b.length && a.count === b.count;

export function DraftEditor({
  designer,
  summary,
  tool,
  setTool,
  color,
  setColor,
  highlight,
  selection,
  setSelection,
  onYarn,
}: DraftEditorProps) {
  const { doc, edit, colors } = designer;
  const [openRepeat, setOpenRepeat] = useState<number | null>(null);
  const draft = useRef<HTMLDivElement>(null);
  const edged = useRef<{ from: BandDoc; made: BandDoc }>(null);
  const n = draftWidth(doc);
  const krok = doc.mode === "krokbragd";
  const step = krok ? 3 : 1;
  const minimum = krok ? krokbragdMinWarps(doc.edge) : 2;

  const onCells = (cells: Cell[], stroke: string) => {
    setSelection(null);
    edit((d) => paintCells(d, cells, tool === "erase" ? null : color), stroke);
  };
  /** Choosing a color fills the selected threads, or loads the brush. */
  const choose = (c: Color | null) => {
    if (selection) {
      const { start, end } = selection;
      edit((d) =>
        paintCells(
          d,
          Array.from({ length: end - start }, (_, i) => ({
            row: getOwner(d.mode, start + i, n, d.edge),
            col: start + i,
          })),
          c,
        ),
      );
      announce(`Selected threads are now ${c?.name ?? "without a color"}`);
    } else setTool(c ? "paint" : "erase");
    if (c) setColor(c);
  };

  const pickTool = (next: Tool) => {
    setTool(next);
    if (next !== "select") setSelection(null);
  };
  /** For when the button just used goes away. */
  const focusDraft = () =>
    draft.current
      ?.querySelector<HTMLElement>("button[data-col][tabindex='0']")
      ?.focus();
  // Swatches keep their places while you paint; new colors join at the end
  const places = useRef<Color[]>([]);
  const is = (a: Color) => (b: Color) => a.name === b.name && a.hex === b.hex;
  const used = summary.colors.map((c) => c.color);
  const palette = [
    ...places.current.filter((c) => used.some(is(c))),
    ...used.filter((c) => !places.current.some(is(c))),
  ];
  places.current = palette;
  const inBand = summary.colors.some(
    ({ color: c }) => c.name === color.name && c.hex === color.hex,
  );
  const block = selection && blockRange(doc, selection);
  const repeatable = selection && blockRange(doc, selection, true);
  const size = block ? block.end - block.start : 0;
  /** Which threads, when that is more than the ones selected. */
  const name = (r: Range | null) =>
    r && (r.start !== selection?.start || r.end !== selection.end)
      ? `${r.start + 1} to ${r.end}`
      : "";
  const act = {
    repeat: () => {
      if (!repeatable) return;
      const crossed = doc.repeaters.some((x) => {
        const stop = x.start + x.length;
        const apart = repeatable.end <= x.start || stop <= repeatable.start;
        const inside = repeatable.start >= x.start && repeatable.end <= stop;
        const outside = repeatable.start <= x.start && repeatable.end >= stop;
        return !apart && !inside && !outside;
      });
      if (crossed) {
        toast.warning("Repeats cannot partly overlap", {
          description:
            "Select threads that are all inside the other repeat, or all of it.",
        });
        return;
      }
      const r = {
        start: repeatable.start,
        length: repeatable.end - repeatable.start,
        count: 2,
      };
      if (
        !doc.repeaters.some((x) => x.start === r.start && x.length === r.length)
      )
        edit((d) => ({ ...d, repeaters: [...d.repeaters, r] }));
      announce(`Threads ${r.start + 1} to ${r.start + r.length} now repeat`);
      setSelection(null);
      // Wait for its bracket to appear
      setTimeout(() => setOpenRepeat(r.start * 1000 + r.length));
    },
    copy: () => {
      if (!block) return;
      edit((d) => duplicateThreads(d, block));
      setSelection({ start: block.end, end: block.end + size });
      announce(`Duplicated ${size} ${size === 1 ? "thread" : "threads"}`);
    },
    insert: () => {
      if (!block) return;
      edit((d) => spliceThreads(d, block.start, 0, Array(size).fill(null)));
      setSelection({ start: block.start, end: block.start + size });
      announce(`Inserted ${size} ${size === 1 ? "thread" : "threads"}`);
    },
    remove: () => {
      if (!block || n - size < minimum) return;
      edit((d) => spliceThreads(d, block.start, size, []));
      setSelection(null);
      announce(`Deleted ${size} ${size === 1 ? "thread" : "threads"}`);
      focusDraft();
    },
  };
  // Said once a selection has settled, not for every thread on the way
  const [from, to] = [selection?.start, selection?.end];
  useEffect(() => {
    if (from === undefined || to === undefined) return;
    const timer = setTimeout(
      () =>
        announce(
          to - from === 1
            ? `Thread ${from + 1} selected`
            : `Threads ${from + 1} to ${to} selected`,
        ),
      400,
    );
    return () => clearTimeout(timer);
  }, [from, to]);
  const total = useRef(summary.total);
  useEffect(() => {
    if (total.current !== summary.total)
      announce(`${summary.total} threads in the band`);
    total.current = summary.total;
  }, [summary.total]);
  const actions = useRef(act);
  actions.current = act;
  useEffect(() => {
    if (!selection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [role=dialog], [role=menu]")) return;
      if (e.key === "Escape") setSelection(null);
      else if (e.key === "Delete" || e.key === "Backspace")
        actions.current.remove();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, setSelection]);

  const shown = activeGroups(doc).flat();
  const hidden = doc.repeaters.filter((r) => !shown.includes(r));
  // Said at once, since the draft gets shorter and the note may be off screen
  const off = useRef(hidden.length);
  useEffect(() => {
    if (hidden.length > off.current) {
      const r = hidden[hidden.length - 1];
      toast.warning(
        `Threads ${r.start + 1} to ${r.start + r.length} no longer repeat`,
        {
          description: repeaterProblem(doc, r),
          action: { label: "Undo", onClick: designer.undo },
          duration: 8000,
        },
      );
    }
    off.current = hidden.length;
  });
  const repeatSettings = (r: Repeater) => {
    const key = r.start * 1000 + r.length;
    const index = doc.repeaters.findIndex((x) => same(x, r));
    return (
      <RepeatPopover
        doc={doc}
        repeater={r}
        open={openRepeat === key}
        onOpenChange={(open) => setOpenRepeat(open ? key : null)}
        onChange={(patch) => {
          const next = { ...r, ...patch };
          edit((d) => ({
            ...d,
            repeaters: d.repeaters.with(index, next),
          }));
          setOpenRepeat(next.start * 1000 + next.length);
        }}
        onRemove={() => {
          setOpenRepeat(null);
          edit((d) => ({
            ...d,
            repeaters: d.repeaters.toSpliced(index, 1),
          }));
          focusDraft();
          announce("Repeat removed");
        }}
      />
    );
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <Input
          aria-label="Band title"
          placeholder="Name your band"
          maxLength={200}
          value={doc.title}
          onChange={(e) => {
            const title = e.target.value;
            edit((d) => ({ ...d, title }), "title");
          }}
          className="-ml-2 h-auto min-w-0 flex-1 max-md:basis-full border-transparent px-2 py-0.5 font-display text-2xl shadow-none hover:border-input md:text-3xl"
        />
        {krok && <p className="text-sm text-muted-foreground">Krokbragd</p>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2" id="colors">
        <ToggleGroup
          type="single"
          variant="outline"
          value={tool}
          aria-label="Draft tool"
          onValueChange={(v) => v && pickTool(v as Tool)}
        >
          {TOOLS.map(([id, name, Icon]) => (
            <ToggleGroupItem
              key={id}
              value={id}
              className="px-3"
              onFocus={() => tool !== id && pickTool(id)}
            >
              <Icon /> {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div
          className="flex flex-wrap gap-1.5"
          role="toolbar"
          aria-label="Colors in this band"
        >
          {palette.map((c) => (
            <button
              key={c.name + c.hex}
              type="button"
              aria-label={
                selection
                  ? `Make the selected threads ${c.name}`
                  : `Paint with ${c.name}`
              }
              title={c.name}
              aria-pressed={c.hex === color.hex && tool === "paint"}
              className="size-7 rounded-sm border border-gray-500 aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 pointer-coarse:size-9"
              style={{ backgroundColor: c.hex }}
              onClick={() => choose(c)}
            />
          ))}
        </div>
        <ColorPicker colors={colors} onPick={choose} onYarn={onYarn}>
          <Button
            variant="outline"
            className="w-42 justify-start"
            aria-label={`Color: ${color.name}`}
          >
            <span
              className="size-4 rounded-sm border border-gray-500"
              style={{ backgroundColor: color.hex }}
            />
            <span className="truncate">{color.name}</span>
          </Button>
        </ColorPicker>
        {/* Keeps its place when hidden, so the draft never jumps */}
        <ColorPicker
          replacing={color}
          colors={colors}
          onPick={(to) => {
            edit((d) => replaceColor(d, color, to));
            setColor(to);
            announce(`${color.name} changed to ${to.name}`);
          }}
          onYarn={onYarn}
        >
          <Button
            variant="ghost"
            size="sm"
            className={selection || !inBand ? "invisible" : undefined}
            aria-label={`Swap ${color.name} for another color everywhere`}
            title={`Swap ${color.name} for another color everywhere`}
          >
            <Replace /> Swap color
          </Button>
        </ColorPicker>
      </div>

      <div
        ref={draft}
        id="draft"
        className="mb-3 rounded-md border bg-white p-3 md:p-4"
      >
        <DraftGrid
          doc={doc}
          highlight={highlight}
          selection={selection}
          onSelect={setSelection}
          selecting={tool === "select"}
          onCells={onCells}
          renderRepeat={repeatSettings}
        />
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <Legend mode={doc.mode} />
          {krok && doc.edge > 1 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Edge threads marked <strong>+3</strong> go in both loose heddle
              sets, for sheds 2 and 3.
            </p>
          )}
        </div>
      </div>

      <div
        className={cn(
          "mb-8 flex min-h-9 flex-wrap items-center gap-x-5 gap-y-3",
          // The buttons for a selection stay in reach on small screens
          selection &&
            "sticky -bottom-4 z-20 -mx-4 bg-background px-4 py-3 max-md:border-t md:-bottom-6",
        )}
      >
        {selection ? (
          <div
            className="flex flex-wrap items-center gap-2"
            role="toolbar"
            aria-label="Selected threads"
          >
            <span className="mr-1 text-sm font-medium tabular-nums">
              {selection.end - selection.start === 1
                ? `Thread ${selection.start + 1}`
                : `Threads ${selection.start + 1} to ${selection.end}`}
            </span>
            {block ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!repeatable}
                  onClick={act.repeat}
                >
                  <Repeat /> Repeat {name(repeatable)}
                </Button>
                <Button variant="outline" size="sm" onClick={act.copy}>
                  <Copy /> Duplicate {name(block)}
                </Button>
                <Button variant="outline" size="sm" onClick={act.insert}>
                  <Plus /> Insert {size} before
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={n - size < minimum}
                  onClick={act.remove}
                >
                  <Trash2 /> Delete {name(block)}
                </Button>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">
                These are part of the plain edge. Pick a color to change them.
              </span>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear the selection"
              onClick={() => {
                setSelection(null);
                focusDraft();
              }}
            >
              <X />
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <Label
                htmlFor="draft-threads"
                className="mr-1 font-normal whitespace-nowrap"
              >
                Threads in draft
              </Label>
              <Button
                variant="outline"
                size="icon-sm"
                className="pointer-coarse:size-10"
                aria-label={krok ? "Remove three threads" : "Remove a thread"}
                aria-disabled={n <= minimum}
                onClick={() =>
                  n > minimum && edit((d) => setDraftWidth(d, n - step))
                }
              >
                <Minus />
              </Button>
              <NumberField
                id="draft-threads"
                value={n}
                min={minimum}
                max={Math.max(400, n)}
                step={step}
                className="text-center"
                onCommit={(v) => edit((d) => setDraftWidth(d, v))}
              />
              <Button
                variant="outline"
                size="icon-sm"
                className="pointer-coarse:size-10"
                aria-label={krok ? "Add three threads" : "Add a thread"}
                onClick={() => edit((d) => setDraftWidth(d, n + step))}
              >
                <Plus />
              </Button>
              {summary.total !== n && (
                <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums sm:ml-2">
                  {summary.total} woven, with{" "}
                  {doc.useMirror ? "the mirror" : ""}
                  {doc.useMirror && shown.length > 0 ? " and " : ""}
                  {shown.length > 0 ? "repeats" : ""}
                </span>
              )}
            </div>
            {!krok && (
              <Button
                variant="outline"
                size="sm"
                title="Two more threads on each side, in the colors that are there"
                onClick={() => edit(widenEdges)}
              >
                <UnfoldHorizontal /> Widen both edges
              </Button>
            )}
            {!krok && (
              <Label className="font-normal">
                <Checkbox
                  checked={doc.useMirror}
                  onCheckedChange={(v) =>
                    edit((d) => ({ ...d, useMirror: v === true }))
                  }
                />
                Mirror around the last thread
              </Label>
            )}
            {doc.useMirror && !krok && (
              <Button
                variant="outline"
                size="sm"
                title="Turn the mirrored half into ordinary threads you can edit"
                onClick={() => edit(writeOutMirror)}
              >
                <FlipHorizontal2 /> Write out both halves
              </Button>
            )}
          </>
        )}
        {hidden.map((r) => (
          <div
            key={`${r.start}-${r.length}-${r.count}`}
            className="flex basis-full items-center gap-2 text-sm text-red-700"
          >
            The repeat of threads {r.start + 1} to {r.start + r.length} is off.{" "}
            {repeaterProblem(doc, r)} {repeatSettings(r)}
          </div>
        ))}
      </div>

      <div className="grid gap-x-12 gap-y-8 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 text-xl">Colors</h2>
          <ColorList summary={summary} />
        </section>
        <section>
          <h2 className="mb-1 text-xl">Edges and weft</h2>
          <p className="mb-3 max-w-md text-sm text-muted-foreground">
            The weft is the yarn on your shuttle. It shows only as small dots
            along the edges, so most weavers match it to the edge threads.
          </p>
          <div className="grid max-w-md gap-3">
            <div className="flex items-center gap-3">
              <Label htmlFor="weft" className="w-20 font-normal">
                Weft
              </Label>
              <Select
                value={doc.weft?.name ?? "match"}
                onValueChange={(v) =>
                  edit((d) => ({
                    ...d,
                    weft: colors.find((c) => c.name === v) ?? null,
                  }))
                }
              >
                <SelectTrigger id="weft" className="min-w-0 flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="match">Match the edge</SelectItem>
                  {(doc.weft && !colors.some((c) => c.name === doc.weft?.name)
                    ? [doc.weft, ...colors]
                    : colors
                  ).map((c) => (
                    <SelectItem key={c.name} value={c.name}>
                      <span
                        className="size-4 rounded-sm border border-gray-400"
                        style={{ backgroundColor: c.hex }}
                      />
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {krok && (
              <div className="flex items-center gap-3">
                <Label htmlFor="edge-width" className="w-20 font-normal">
                  Plain edge
                </Label>
                <Select
                  value={String(doc.edge)}
                  onValueChange={(v) => {
                    setSelection(null);
                    // Trying another edge starts from the first one, so going back
                    // brings back the threads a narrower edge left out
                    const from =
                      edged.current?.made === doc ? edged.current.from : doc;
                    const made = setEdgeWidth(from, Number(v));
                    edged.current = { from, made };
                    edit(() => made);
                  }}
                >
                  <SelectTrigger id="edge-width" className="min-w-0 flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EDGE_WIDTHS.map((w) => (
                      <SelectItem key={w} value={String(w)}>
                        {EDGE_NAMES[w]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
