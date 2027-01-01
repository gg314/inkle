import type { ThreadSummary } from "@/lib/weave";

const threads = (n: number) => `${n} ${n === 1 ? "thread" : "threads"}`;

/** The colors in the band by name, with how many threads use each. */
export function ColorList({ summary }: { summary: ThreadSummary }) {
  return (
    <ul
      id="band-colors"
      className="max-w-xs divide-y border-y text-sm tabular-nums"
    >
      {summary.colors.map(({ color, total }) => (
        <li
          key={color.name + color.hex}
          className="flex items-center gap-2 py-1.5"
        >
          <span
            className="size-4 shrink-0 rounded-sm border border-gray-500"
            style={{ backgroundColor: color.hex }}
          />
          {color.name}
          <span className="ml-auto text-muted-foreground">
            {threads(total)}
          </span>
        </li>
      ))}
      {summary.unset > 0 && (
        <li className="flex justify-between py-1.5 text-muted-foreground">
          No color yet <span>{threads(summary.unset)}</span>
        </li>
      )}
    </ul>
  );
}
