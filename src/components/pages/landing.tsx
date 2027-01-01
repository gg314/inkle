import { GitHubLogoIcon, HeartIcon } from "@radix-ui/react-icons";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { presetPatterns } from "@/assets/presets";
import { BandCardImage } from "@/components/band-card-image";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { presetToDoc, slugify } from "@/lib/document";
import { FAQ } from "@/lib/faq";
import { buildSurface } from "@/lib/geometry";
import { buildWeave, summarize } from "@/lib/weave";

const SHOWN = ["Ladder", "Garden Gnomes", "Three Daisies", "Traditional"];

/** What phones see first: the pitch, a few bands and a way into the designer. */
export default function Landing({ onStart }: { onStart: () => void }) {
  const { bands, widest } = useMemo(() => {
    const bands = presetPatterns
      .filter((p) => SHOWN.includes(p.name))
      .map((preset) => {
        const doc = presetToDoc(preset);
        return {
          preset,
          surface: buildSurface(buildWeave(doc)),
          summary: summarize(doc),
        };
      });
    return { bands, widest: Math.max(...bands.map((b) => b.surface.width)) };
  }, []);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Hero */}
      <div className="px-6 pt-12 pb-8 text-center">
        <h1 className="text-4xl mb-3 text-foreground">
          Inkle Loom Pattern Designer
        </h1>
        <p className="text-muted-foreground text-base leading-relaxed">
          A free tool for designing inkle bands. Paint a warping draft in any
          colors you like, and see the woven band before you warp.
        </p>
      </div>

      {/* Preview image and ways in, on a full-width muted background */}
      <div className="bg-muted px-6 pt-8 pb-8">
        <div className="mb-6">
          <img
            src="/preview-image.jpg"
            alt="Inkle Pattern Designer showing a warping draft with colored thread rows and a woven band preview"
            className="rounded-lg border shadow-sm w-full"
            width="1200"
            height="630"
            fetchPriority="high"
          />
        </div>

        <Button className="w-full" size="lg" onClick={onStart}>
          Start designing
        </Button>
      </div>

      {/* A few bands from the gallery */}
      <div className="px-6 pt-8 pb-8">
        <h2 className="text-2xl mb-4 text-foreground">Patterns to weave</h2>
        <ul className="grid gap-6">
          {bands.map(({ preset, surface, summary }) => {
            // The designer reads the link as it starts, so load it afresh
            const link = `/?pattern=${slugify(preset.name)}`;
            return (
              <li key={preset.name}>
                <Link
                  reloadDocument
                  to={link}
                  tabIndex={-1}
                  aria-hidden
                  className="block h-32 overflow-hidden rounded-md bg-[url(/light-wood.jpg)]"
                >
                  <BandCardImage
                    surface={surface}
                    widest={widest}
                    label={`${preset.name} woven band`}
                  />
                </Link>
                <h3 className="mt-2 font-semibold">
                  <Link reloadDocument to={link}>
                    {preset.name}
                  </Link>
                </h3>
                <p className="text-sm text-muted-foreground">
                  {summary.total} threads, {summary.colors.length} colors
                </p>
              </li>
            );
          })}
        </ul>
        <Button asChild variant="outline" size="lg" className="mt-6 w-full">
          <Link to="/patterns">See all {presetPatterns.length} patterns</Link>
        </Button>
      </div>

      {/* FAQ */}
      <div className="px-6 pt-8 pb-8">
        <h2 className="text-2xl mb-2 text-foreground">
          Frequently asked questions
        </h2>
        <Accordion type="single" collapsible>
          {FAQ.map(({ question, answer }) => (
            <AccordionItem key={question} value={question}>
              <AccordionTrigger>{question}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed">
                {answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>

      {/* PDF Resources */}
      <div className="bg-muted px-6 pt-8 pb-8">
        <h2 className="text-2xl mb-1 text-foreground">Resources</h2>
        <p className="text-sm text-muted-foreground mb-4">
          Printable documents for inkle weavers
        </p>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <a
            href="/inkle-loom-pattern-standard.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border bg-white overflow-hidden transition-shadow duration-200 hover:shadow-[0_0_8px_rgba(0,0,0,0.12)]"
          >
            <img
              src="/template-thumbnail.png"
              alt="Blank inkle loom pattern template"
              className="w-full"
              width="600"
              height="461"
              loading="lazy"
            />
            <div className="px-3 py-2">
              <div className="font-medium text-sm">Standard draft</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Blank, two rows
              </div>
            </div>
          </a>
          <a
            href="/inkle-loom-pattern-krokbragd.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border bg-white overflow-hidden transition-shadow duration-200 hover:shadow-[0_0_8px_rgba(0,0,0,0.12)]"
          >
            <img
              src="/template-krokbragd-thumbnail.png"
              alt="Blank krokbragd pattern template"
              className="w-full"
              width="600"
              height="461"
              loading="lazy"
            />
            <div className="px-3 py-2">
              <div className="font-medium text-sm">Krokbragd draft</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                Blank, three rows
              </div>
            </div>
          </a>
        </div>
        <a
          href="/inkle-loom-plans.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-lg border bg-white overflow-hidden transition-shadow duration-200 hover:shadow-[0_0_8px_rgba(0,0,0,0.12)]"
        >
          <img
            src="/blueprints-thumbnail.png"
            alt="Inkle loom woodworking plans"
            className="w-full"
            width="600"
            height="461"
            loading="lazy"
          />
          <div className="px-4 py-3">
            <div className="font-medium text-sm">Build an inkle loom</div>
            <div className="text-xs text-muted-foreground mt-1">
              Woodworking plans with dimensions
            </div>
          </div>
        </a>
      </div>

      {/* Footer */}
      <div className="mt-auto px-6 py-6 border-t flex justify-center gap-2">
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
            <GitHubLogoIcon className="h-4 w-4" />
            Source code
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
            <HeartIcon className="h-4 w-4" />
            Support
          </a>
        </Button>
      </div>
    </div>
  );
}
