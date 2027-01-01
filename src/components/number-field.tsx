import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A number box that lets you finish typing before it takes effect. */
export function NumberField({
  value,
  onCommit,
  min = 1,
  max = 999,
  step,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState(String(value));
  const [commits, setCommits] = useState(0);
  // Also after each commit, since the change can be rounded or refused
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => setText(String(value)), [value, commits]);
  const commit = (raw: string) => {
    // Passing through the box must not change anything
    if (raw === String(value)) return;
    const n = Math.round(Number(raw));
    const next = raw.trim() && Number.isFinite(n) ? n : value;
    const bounded = Math.min(max, Math.max(min, next));
    if (bounded !== value) onCommit(bounded);
    // Never show the old number in between: leaving then would restore it
    setText(String(bounded));
    setCommits((n) => n + 1);
  };
  return (
    <Input
      {...props}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={step}
      value={text}
      className={cn("h-8 w-18 tabular-nums", className)}
      onChange={(e) => {
        setText(e.target.value);
        // Spinner clicks and arrow keys arrive without typed text
        const type = (e.nativeEvent as InputEvent).inputType;
        if (!type || type === "insertReplacementText") commit(e.target.value);
      }}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget.value);
      }}
    />
  );
}
