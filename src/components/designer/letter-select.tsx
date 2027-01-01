import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { ALPHABETS, type AlphabetId } from "@/lib/alphabets";
import { letterPicture } from "@/lib/lettering";

function Sample({ word, font }: { word: string; font: AlphabetId }) {
  const rows = letterPicture(word, font);
  const tall = 5 / rows.length;
  return (
    <svg
      viewBox={`0 0 ${rows[0].length} 5`}
      aria-hidden
      className="size-auto"
      style={{ width: rows[0].length * 3.5, height: 22 }}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
    >
      <path
        fill="currentColor"
        d={rows
          .flatMap((row, y) =>
            row.map((on, x) => (on ? `M${x} ${y * tall}h1v${tall}h-1z` : "")),
          )
          .join("")}
      />
    </svg>
  );
}

/** Which letters a word is woven in, each shown with the word itself. */
export function LetterSelect({
  word,
  font,
  pairs,
  onFont,
}: {
  word: string;
  font: AlphabetId;
  /** Pairs of threads the band has room for. */
  pairs: number;
  onFont: (font: AlphabetId) => void;
}) {
  const sample = letterPicture(word, font)[0].length
    ? word.trim().slice(0, 10)
    : "Abc";
  return (
    <Select value={font} onValueChange={(v) => onFont(v as AlphabetId)}>
      <SelectTrigger size="sm" aria-label="Letters">
        {ALPHABETS[font].name}
      </SelectTrigger>
      <SelectContent position="popper">
        {(Object.keys(ALPHABETS) as AlphabetId[]).map((id) => {
          const { name, height } = ALPHABETS[id];
          return (
            <SelectItem key={id} value={id} disabled={pairs < height}>
              <span className="grid gap-1.5 py-1">
                <span className="text-xs text-muted-foreground">
                  {name}
                  {pairs < height && `, for bands with ${height} pairs or more`}
                </span>
                <Sample word={sample} font={id} />
              </span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
