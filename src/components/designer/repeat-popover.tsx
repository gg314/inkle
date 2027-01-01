import { Minus, Plus, Trash2 } from "lucide-react";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { repeaterProblem } from "@/lib/weave";
import type { BandDoc, Repeater } from "@/types/inkle";

/** The ×2 on a repeat's bracket. Opens its settings. */
export function RepeatPopover({
  doc,
  repeater: r,
  open,
  onOpenChange,
  onChange,
  onRemove,
}: {
  doc: BandDoc;
  repeater: Repeater;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (patch: Partial<Repeater>) => void;
  onRemove: () => void;
}) {
  const n = doc.rows[0].colors.length;
  const problem = repeaterProblem(doc, r);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Threads ${r.start + 1} to ${r.start + r.length} repeated ${r.count} times. Change this repeat.`}
          title="Change this repeat"
          className="h-6 rounded-sm border bg-white px-1.5 text-xs font-medium whitespace-nowrap tabular-nums hover:bg-accent aria-expanded:bg-accent pointer-coarse:h-9 pointer-coarse:px-3"
        >
          &times;{r.count}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={`Repeat of threads ${r.start + 1} to ${r.start + r.length}`}
        className="grid w-72 gap-3 text-sm"
      >
        <div className="flex items-center gap-2">
          <span className="mr-auto font-medium">Repeat</span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Fewer times"
            aria-disabled={r.count < 2}
            onClick={() => r.count > 1 && onChange({ count: r.count - 1 })}
          >
            <Minus />
          </Button>
          <NumberField
            aria-label="Times"
            className="w-14 text-center"
            value={r.count}
            max={200}
            onCommit={(count) => onChange({ count })}
          />
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="More times"
            aria-disabled={r.count >= 200}
            onClick={() => r.count < 200 && onChange({ count: r.count + 1 })}
          >
            <Plus />
          </Button>
          times
        </div>
        <div className="flex items-center gap-2">
          <Label className="font-normal">
            Threads{" "}
            <NumberField
              aria-label="First thread"
              className="w-16"
              value={r.start + 1}
              max={n}
              onCommit={(v) =>
                onChange({
                  start: v - 1,
                  length: r.start + r.length - (v - 1),
                })
              }
            />
          </Label>
          <Label className="font-normal">
            to{" "}
            <NumberField
              aria-label="Last thread"
              className="w-16"
              value={r.start + r.length}
              max={n}
              onCommit={(v) => onChange({ length: v - r.start })}
            />
          </Label>
        </div>
        {problem && (
          <p role="alert" className="text-red-700">
            {problem}
          </p>
        )}
        <Button variant="outline" size="sm" onClick={onRemove}>
          <Trash2 /> Remove the repeat
        </Button>
      </PopoverContent>
    </Popover>
  );
}
