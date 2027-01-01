import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { FileText, HeartIcon, Info } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigationType, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CATEGORIES, presetPatterns } from "@/assets/presets";
import { BandCardImage } from "@/components/band-card-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePageMeta } from "@/hooks/useCanonical";
import { announce } from "@/lib/announce";
import { presetToDoc, slugify } from "@/lib/document";
import { buildSurface, type Surface } from "@/lib/geometry";
import { colorFamilies, findsWords } from "@/lib/inkle";
import { buildWeave, summarize } from "@/lib/weave";
import type { PresetPattern } from "@/types/inkle";

async function downloadPdf(preset: PresetPattern) {
  try {
    const { exportPdf } = await import("@/lib/pdf-export");
    await exportPdf(presetToDoc(preset));
    toast.success(`${preset.name} saved as a PDF`);
  } catch (error) {
    toast.error(`Could not make the PDF: ${(error as Error).message}`);
  }
}

function Credit({ text, title }: { text: string; title?: string }) {
  if (!title) return text;
  const [before, after] = text.split(title);
  return (
    <>
      {before}
      <cite>{title}</cite>
      {after}
    </>
  );
}

/** So that Back returns to the card you came from. */
let lastOpened = "";

type Band = {
  preset: PresetPattern;
  surface: Surface;
  summary: ReturnType<typeof summarize>;
};

function PatternCard({
  band: { preset, surface, summary },
  widest,
}: {
  band: Band;
  widest: number;
}) {
  const link = `/?pattern=${slugify(preset.name)}`;
  return (
    <article
      onClickCapture={() => {
        lastOpened = slugify(preset.name);
      }}
      className="flex flex-col [contain-intrinsic-size:auto_260px] [content-visibility:auto]"
    >
      <Link
        to={link}
        tabIndex={-1}
        aria-hidden
        className="block h-36 overflow-hidden rounded-md bg-[url(/light-wood.jpg)]"
      >
        <BandCardImage
          surface={surface}
          widest={widest}
          label={`${preset.name} woven band`}
        />
      </Link>
      <h3 className="mt-3 font-semibold">
        <Link
          to={link}
          id={`card-${slugify(preset.name)}`}
          className="hover:underline"
        >
          {preset.name}
        </Link>
      </h3>
      <p className="text-sm text-muted-foreground tabular-nums">
        {summary.total} threads, {summary.colors.length}{" "}
        {summary.colors.length === 1 ? "color" : "colors"}
      </p>
      {preset.description && (
        <p className="mt-1 text-sm">{preset.description}</p>
      )}
      {preset.credit && (
        <p className="mt-1 text-sm text-muted-foreground">
          <Credit text={preset.credit} title={preset.creditTitle} />.{"\u00a0"}
          <a
            className="underline underline-offset-2"
            href={preset.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Source
          </a>
        </p>
      )}
      <div className="mt-auto flex gap-2 pt-3">
        <Button asChild size="sm">
          <Link to={link} aria-label={`Open ${preset.name} in the designer`}>
            Open
          </Link>
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Download ${preset.name} as a PDF`}
          onClick={() => downloadPdf(preset)}
        >
          <FileText /> PDF
        </Button>
      </div>
    </article>
  );
}

export default function PatternsPage() {
  usePageMeta({
    title: "Inkle Loom Patterns - Free Weaving Pattern Gallery",
    description: `Browse ${presetPatterns.length} free inkle loom patterns, from simple stripes to krokbragd. Open any pattern in the designer to change its colors, or print it as a PDF.`,
  });
  // In the address, so Back returns to the same bands
  const [params, setParams] = useSearchParams();
  const category =
    CATEGORIES.find((c) => c.id === params.get("show"))?.id ?? "all";
  const search = params.get("find") ?? "";
  const filter = (show: string, find: string) =>
    setParams(
      { ...(show !== "all" && { show }), ...(find && { find }) },
      { replace: true, preventScrollReset: true },
    );
  // Kept here too, since the address follows a moment behind fast typing
  const [typed, setTyped] = useState(search);
  const choose = (show: string) => {
    if (show === category && !search) return;
    setTyped("");
    filter(show, "");
    window.scrollTo(0, 0);
  };
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useNavigationType() === "POP";
  const [first] = useState(returning);
  useEffect(() => {
    const card = first && document.getElementById(`card-${lastOpened}`);
    if (card) card.focus({ preventScroll: true });
    else if (!first) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, [first]);
  // Cards share a thread size, so bands compare as they would on a table
  const { bands, widest } = useMemo(() => {
    const bands = presetPatterns.map((preset): Band => {
      const doc = presetToDoc(preset);
      return {
        preset,
        surface: buildSurface(buildWeave(doc)),
        summary: summarize(doc),
      };
    });
    return { bands, widest: Math.max(...bands.map((b) => b.surface.width)) };
  }, []);

  const found = bands.filter(({ preset, summary }) =>
    search.trim()
      ? findsWords(search, [
          preset.name,
          preset.description ?? "",
          preset.credit ?? "",
          CATEGORIES.find((c) => c.id === preset.category)?.label ?? "",
          ...summary.colors.flatMap(({ color }) => [
            color.name,
            ...colorFamilies(color.hex),
          ]),
        ])
      : category === "all" || preset.category === category,
  );

  const count = found.length;
  const [shownBefore] = useState({ count });
  useEffect(() => {
    if (shownBefore.count !== count)
      announce(`${count} ${count === 1 ? "pattern" : "patterns"}`);
    shownBefore.count = count;
  }, [count, shownBefore]);

  useEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Inkle Loom Weaving Patterns",
      numberOfItems: presetPatterns.length,
      itemListElement: presetPatterns.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: p.name,
        url: `https://inkle.band/?pattern=${slugify(p.name)}`,
      })),
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return (
    <div className="mx-auto min-h-screen max-w-7xl px-5 md:px-10">
      <header className="pt-6 pb-6">
        <Link
          to="/"
          className="inline-block py-2 text-sm text-muted-foreground underline-offset-2 hover:underline"
        >
          Back to the designer
        </Link>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-4 mb-2 text-4xl outline-none md:text-5xl"
        >
          Inkle loom patterns
        </h1>
        <p className="max-w-prose text-muted-foreground">
          {presetPatterns.length} bands to weave as they are or make your own.
          Open one to change its colors, or print the draft.
        </p>
      </header>
      <div className="sticky top-0 z-10 -mx-5 flex items-center gap-3 border-b bg-background/95 max-md:flex-wrap max-md:gap-2 px-5 py-3 md:-mx-10 md:px-10">
        <Input
          type="search"
          aria-label="Search patterns"
          placeholder="Search names and colors"
          className="w-56 shrink-0 max-md:order-3 max-md:w-full"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            filter("all", e.target.value);
          }}
        />
        <div className="min-w-0 overflow-x-auto max-md:order-1 max-md:w-full">
          <ToggleGroup
            type="single"
            size="sm"
            spacing={1}
            value={category}
            aria-label="Show patterns"
            // Pressing the one that is already on clears a search
            onValueChange={(v) => choose(v || category)}
          >
            <ToggleGroupItem
              value="all"
              onFocus={() => category !== "all" && choose("all")}
            >
              All
            </ToggleGroupItem>
            {CATEGORIES.map((c) => (
              <ToggleGroupItem
                key={c.id}
                value={c.id}
                onFocus={() => category !== c.id && choose(c.id)}
              >
                {c.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      <main className="pb-16">
        {found.length === 0 && (
          <div className="py-16 text-center">
            <p className="mb-4">No pattern matches “{search}”.</p>
            <Button variant="outline" onClick={() => choose("all")}>
              Show all patterns
            </Button>
          </div>
        )}
        {CATEGORIES.map((c) => {
          const members = found.filter((b) => b.preset.category === c.id);
          if (!members.length) return null;
          return (
            <section key={c.id} className="pt-10">
              <h2 className="text-2xl">{c.label}</h2>
              {c.about && (
                <p className="mt-1 text-muted-foreground">{c.about}</p>
              )}
              <div className="mt-4 grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((band) => (
                  <PatternCard
                    key={band.preset.name}
                    band={band}
                    widest={widest}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </main>
      <footer className="flex justify-center gap-2 border-t py-6">
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
        >
          <Link to="/about">
            <Info /> About
          </Link>
        </Button>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
        >
          <a
            href="https://github.com/gg314/inkle"
            target="_blank"
            rel="noopener noreferrer"
          >
            <GitHubLogoIcon /> Source code
          </a>
        </Button>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
        >
          <a
            href="https://github.com/sponsors/gg314?frequency=one-time"
            target="_blank"
            rel="noopener noreferrer"
          >
            <HeartIcon /> Support
          </a>
        </Button>
      </footer>
    </div>
  );
}
