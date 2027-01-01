import {
  ArrowDown,
  ArrowUp,
  Copy,
  Minus,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LetterSelect } from "@/components/designer/letter-select";
import {
  type ChartTool,
  SectionChart,
} from "@/components/designer/section-chart";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Designer } from "@/hooks/useDesigner";
import type { AlphabetId } from "@/lib/alphabets";
import { announce } from "@/lib/announce";
import { uid } from "@/lib/document";
import {
  diamondSection,
  letteringArea,
  letteringDoc,
  losesAccents,
  missingLetters,
  plainSection,
  SAMPLE,
  wordSection,
} from "@/lib/lettering";
import { cn } from "@/lib/utils";
import { expandedColumns, findIssues, type Weave } from "@/lib/weave";
import type { Section } from "@/types/inkle";

type SectionsEditorProps = {
  designer: Designer;
  weave: Weave;
  selected: number;
  onSelect: (index: number) => void;
};

const CHART_TOOLS: [ChartTool, string, string][] = [
  [
    "swap",
    "Swap colors",
    "Tap, or drag with a mouse, to show the other color of two neighboring threads. Rows are woven from the bottom up.",
  ],
  [
    "single",
    "One thread",
    "Tap, or drag with a mouse, to lift single threads, or push them down. Rows are woven from the bottom up.",
  ],
  ["reset", "Erase", "Tap, or drag with a mouse, to go back to plain weave."],
];

export function SectionsEditor({
  designer: { doc, edit, replace },
  weave,
  selected,
  onSelect,
}: SectionsEditorProps) {
  const [tool, setTool] = useState<ChartTool>("swap");
  const [symmetric, setSymmetric] = useState(false);
  const [word, setWord] = useState("");
  const [typing, setTyping] = useState<string | null>(null);
  // The form and the chart take each other's place, so focus moves along
  const box = useRef<HTMLInputElement>(null);
  const has = !!doc.lengthwise;
  const had = useRef(has);
  useEffect(() => {
    if (had.current !== has) box.current?.focus();
    had.current = has;
  }, [has]);
  // The example word is there to be typed over
  const example = doc.lengthwise?.sections[selected]?.id === SAMPLE;
  const [greet] = useState(example);
  useEffect(() => {
    if (greet) setTimeout(() => box.current?.select());
  }, [greet]);
  // Drawing comes first; the check catches up a moment later
  const checked = useDeferredValue(weave);
  const issues = useMemo(() => findIssues(checked), [checked]);
  const sections = doc.lengthwise?.sections;

  const setSections = (
    change: (sections: Section[]) => Section[],
    key?: string,
  ) =>
    edit(
      (d) => ({
        ...d,
        // Words and motifs read best with the band lying sideways
        picture: true,
        lengthwise: {
          threads: expandedColumns(d).length,
          sections: change(d.lengthwise?.sections ?? []),
        },
      }),
      key,
    );
  const startLettering = (text?: string) => {
    replace((d) => letteringDoc(d.creator, text));

    onSelect(1);
    setWord("");
  };

  if (!sections) {
    const begin = (section: Section) => {
      setSections(() => [plainSection(8), section, plainSection(8)]);
      onSelect(1);
    };
    return (
      <div className="max-w-2xl">
        <h2 className="mb-2 text-2xl">Weave a word or a motif</h2>
        <p className="mb-6 max-w-prose text-muted-foreground">
          Until now your band repeats the same two rows. With pick-up you lift
          some threads by hand as you weave, so any row can be different. Your
          warp stays the same.
        </p>
        <form
          className="mb-3 flex max-w-md items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const result = wordSection(doc, word);
            if ("section" in result) {
              begin(result.section);
              setWord("");
            } else if (letteringArea(doc).pairs < 5) startLettering(word);
            else toast.error(result.error);
          }}
        >
          <Label className="grid flex-1 gap-1.5">
            Your word
            <Input
              ref={box}
              placeholder="Name, date or short phrase"
              maxLength={40}
              required
              value={word}
              onChange={(e) => setWord(e.target.value)}
            />
          </Label>
          <Button type="submit">Weave it</Button>
        </form>
        <p className="mb-6 max-w-prose text-sm text-muted-foreground">
          {letteringArea(doc).pairs < 5
            ? "Letters need a center of two alternating colors, which this band does not have. You will get a new band made for words, and Undo brings this one back."
            : "This band has the two alternating colors that letters need."}
        </p>
        <p className="mb-2 text-sm font-medium">Or start with</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => begin(diamondSection(doc))}>
            A diamond
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setSections(() => [plainSection(16)]);
              onSelect(0);
            }}
          >
            An empty chart
          </Button>
        </div>
      </div>
    );
  }

  const index = Math.min(selected, sections.length - 1);
  const current = sections[index];
  const { font } = current;
  const spelled = current.word ? wordSection(doc, current.word, font) : null;
  const missing =
    current.word === undefined
      ? []
      : missingLetters(typing ?? current.word, font);
  const totalPicks = sections.reduce((n, s) => n + s.picks * s.times, 0);
  const change = (patch: Partial<Section>, key?: string) =>
    setSections(
      (list) =>
        list.map((s, i) =>
          i === index
            ? // Once edited, the example word is yours to keep
              {
                ...s,
                ...patch,
                id: s.id === SAMPLE ? uid() : s.id,
              }
            : s,
        ),
      key,
    );
  const insert = (section: Section) => {
    setSections((list) => list.toSpliced(index + 1, 0, section));
    onSelect(index + 1);
  };
  const move = (by: number) => {
    setSections((list) => {
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
    onSelect(index + by);
    announce(`${current.name} is now part ${index + by + 1}`);
  };
  const setPicks = (value: number) => {
    let picks = 2 * Math.round(value / 2);
    // Fewer rows would cut the end off the word
    const least = spelled && "section" in spelled ? spelled.section.picks : 2;
    if (picks < least) {
      toast(`“${current.name}” needs ${least} rows`);
      picks = least;
      if (picks === current.picks) return;
    }
    change({
      picks,
      flips: Array.from({ length: picks }, (_, p) => current.flips[p] ?? []),
    });
  };
  /** Weave this part's word again, as another word or in other letters. */
  const respell = (text: string, letters: AlphabetId | undefined) => {
    const result = wordSection(doc, text, letters);
    if (!("section" in result)) return;
    const { name, word, font, picks, flips } = result.section;
    // Typing is one step to undo, and choosing other letters is another
    const step = `word-${current.id}-${letters}`;
    const as = spelled && "section" in spelled && spelled.section;
    if (as && String(as.flips) !== String(current.flips))
      toast("The chart was redrawn", {
        description: "Undo brings the old chart back.",
      });
    change({ name, word, font, picks, flips }, step);
    // A band named after its word follows it
    if (doc.title === current.name) edit((d) => ({ ...d, title: name }), step);
  };
  const addWord = () => {
    // In the same letters as the words already there
    const like = sections.findLast((s) => s.word !== undefined);
    const result = wordSection(
      doc,
      word,
      current.word === undefined ? like?.font : font,
    );
    if ("error" in result) {
      toast.error(result.error, {
        action: {
          label: "New band for words",
          onClick: () => startLettering(word),
        },
        duration: 10000,
      });
      return;
    }
    const example = sections.findIndex((s) => s.id === SAMPLE);
    if (example >= 0) {
      setSections((list) => list.with(example, result.section));
      if (doc.title === sections[example].name)
        edit((d) => ({ ...d, title: result.section.name }), "word");
      onSelect(example);
    } else if (current.flips.some((f) => f.length)) {
      // Two words in a row need a space between them
      setSections((list) =>
        list.toSpliced(index + 1, 0, plainSection(4), result.section),
      );
      onSelect(index + 2);
    } else insert(result.section);
    setWord("");
    announce(`${result.section.name} added`);
    if (result.skipped.length)
      toast.warning(`Left out: ${result.skipped.join(" ")}`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <div>
        <h2 className="text-2xl">Parts</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Your band from start (bottom) to end (top): {totalPicks} rows.
        </p>
        <ol className="flex flex-col-reverse gap-2">
          {sections.map((s, i) => (
            <li
              key={s.id}
              className={cn(
                "rounded-md border p-2",
                i === index && "border-foreground bg-accent",
              )}
            >
              <button
                type="button"
                aria-pressed={i === index}
                className="block w-full truncate text-left font-medium"
                onClick={() => onSelect(i)}
              >
                {s.name}
                {issues.some((x) => x.section === i) && (
                  <TriangleAlert
                    className="ml-1.5 inline size-4 text-red-700"
                    aria-label="Has weaving problems"
                  />
                )}
              </button>
              <div className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                <span className="mr-auto">{s.picks} rows</span>
                {[-1, 1].map((by) => (
                  <Button
                    key={by}
                    variant="ghost"
                    size="icon-xs"
                    className={cn(
                      "pointer-coarse:size-9",
                      by > 0 ? "order-3" : "order-1",
                    )}
                    aria-label={`${by > 0 ? "More" : "Fewer"} repeats of ${s.name}`}
                    aria-disabled={by < 0 ? s.times < 2 : s.times >= 500}
                    onClick={() =>
                      s.times + by >= 1 &&
                      s.times + by <= 500 &&
                      setSections((list) =>
                        list.map((x, k) =>
                          k === i ? { ...x, times: x.times + by } : x,
                        ),
                      )
                    }
                  >
                    {by > 0 ? <Plus /> : <Minus />}
                  </Button>
                ))}
                <span className="order-2 min-w-7 text-center text-foreground tabular-nums">
                  &times;{s.times}
                </span>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => insert(plainSection())}
          >
            <Plus /> Plain
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => insert(diamondSection(doc))}
          >
            <Plus /> Diamond
          </Button>
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addWord();
          }}
        >
          <Input
            aria-label="Word to weave"
            placeholder="A word"
            maxLength={40}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            className="h-8"
          />
          <Button variant="outline" size="sm" type="submit">
            Add word
          </Button>
        </form>
        <Button
          variant="link"
          size="sm"
          className="mt-4 h-auto p-0 text-muted-foreground pointer-coarse:h-10"
          onClick={() => {
            edit((d) => ({ ...d, lengthwise: null }));
            toast("Pick-up removed", {
              description: "Undo brings them back.",
            });
          }}
        >
          Remove pick-up
        </Button>
      </div>

      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {current.word === undefined ? (
            <Label className="font-normal">
              Part name
              <Input
                ref={box}
                className="h-8 w-40 font-medium"
                maxLength={40}
                value={current.name}
                onChange={(e) =>
                  change({ name: e.target.value }, `name-${current.id}`)
                }
              />
            </Label>
          ) : (
            <>
              <Label className="font-normal">
                Word
                <Input
                  ref={box}
                  className="h-8 w-40 font-medium"
                  aria-label="Word"
                  maxLength={40}
                  value={typing ?? current.word}
                  onChange={(e) => {
                    // A box emptied on the way to a new word keeps the old chart
                    setTyping(e.target.value);
                    respell(e.target.value, font);
                  }}
                  onBlur={() => setTyping(null)}
                />
              </Label>
              <LetterSelect
                word={current.word}
                font={font ?? "block"}
                pairs={letteringArea(doc).pairs}
                onFont={(id) => respell(current.word ?? "", id)}
              />
              {missing.length > 0 && (
                <span role="status" className="text-sm text-red-700">
                  No letter for {missing.join(" ")}
                </span>
              )}
              {spelled && "error" in spelled && (
                <span role="status" className="text-sm text-red-700">
                  The letters need two colors that alternate
                </span>
              )}
              {losesAccents(typing ?? current.word) && (
                <span role="status" className="text-sm text-muted-foreground">
                  Woven without accents
                </span>
              )}
            </>
          )}
          <Label className="font-normal">
            Rows
            <NumberField
              value={current.picks}
              min={2}
              max={400}
              step={2}
              onCommit={setPicks}
            />
          </Label>
          <div className="ml-auto flex">
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-10"
              aria-label="Weave later"
              title="Weave later"
              aria-disabled={index === sections.length - 1}
              onClick={() => index < sections.length - 1 && move(1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-10"
              aria-label="Weave earlier"
              title="Weave earlier"
              aria-disabled={index === 0}
              onClick={() => index > 0 && move(-1)}
            >
              <ArrowDown />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-10"
              aria-label="Duplicate this part"
              title="Duplicate"
              onClick={() => {
                insert({ ...current, id: uid() });
                announce(`${current.name} duplicated`);
              }}
            >
              <Copy />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-10"
              aria-label="Delete this part"
              title="Delete"
              aria-disabled={sections.length < 2}
              onClick={() => {
                if (sections.length < 2) return;
                announce(`${current.name} deleted`);
                setSections((list) => list.toSpliced(index, 1));
                onSelect(Math.max(0, index - 1));
              }}
            >
              <Trash2 />
            </Button>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={tool}
            aria-label="Chart tool"
            onValueChange={(v) => v && setTool(v as ChartTool)}
          >
            {CHART_TOOLS.map(([id, name]) => (
              <ToggleGroupItem key={id} value={id} onFocus={() => setTool(id)}>
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Label className="font-normal">
            <Checkbox
              checked={symmetric}
              onCheckedChange={(v) => setSymmetric(v === true)}
            />
            Mirror
          </Label>
          <Button
            variant="ghost"
            size="sm"
            aria-disabled={!current.flips.some((f) => f.length)}
            onClick={() => {
              change({ flips: current.flips.map(() => []), word: undefined });
              announce("Chart cleared");
            }}
          >
            Clear chart
          </Button>
        </div>
        <p className="mb-2 text-sm text-muted-foreground">
          {CHART_TOOLS.find(([id]) => id === tool)?.[2]} A dot marks a thread
          you move by hand.
        </p>
        <SectionChart
          section={current}
          warps={weave.warps}
          issues={issues.filter((i) => i.section === index)}
          tool={tool}
          symmetric={symmetric}
          onChange={(flips, stroke) => change({ flips }, stroke)}
        />
        <div role="status">
          <IssueList issues={issues} sections={sections} onSelect={onSelect} />
        </div>
      </div>
    </div>
  );
}

function IssueList({
  issues,
  sections,
  onSelect,
}: {
  issues: ReturnType<typeof findIssues>;
  sections: Section[];
  onSelect: (index: number) => void;
}) {
  if (!issues.length)
    return (
      <p className="mt-2 text-sm text-green-800">
        This will weave: no loose threads and no doubled picks.
      </p>
    );
  return (
    <ul className="mt-2 space-y-1 text-sm text-red-800">
      {issues.slice(0, 4).map((i) => (
        <li key={[i.kind, i.section, i.pick, i.thread].join()}>
          <button
            type="button"
            className=" text-left underline underline-offset-2"
            onClick={() => onSelect(i.section)}
          >
            {sections[i.section]?.name}, pick {i.pick + 1}:
          </button>{" "}
          {i.kind === "shed"
            ? "almost the same threads are up as on the pick before, so the two rows will pack into one."
            : `thread ${(i.thread ?? 0) + 1} floats for ${i.length} picks and may snag.`}
        </li>
      ))}
      {issues.length > 4 && <li>and {issues.length - 4} more</li>}
    </ul>
  );
}
