import { GitHubLogoIcon, HeartIcon } from "@radix-ui/react-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigationType } from "react-router-dom";
import { presetPatterns } from "@/assets/presets";
import { BandCardImage } from "@/components/band-card-image";
import { Button } from "@/components/ui/button";
import { usePageMeta } from "@/hooks/useCanonical";
import { presetToDoc, slugify } from "@/lib/document";
import { FAQ } from "@/lib/faq";
import { buildSurface } from "@/lib/geometry";
import { buildWeave, summarize } from "@/lib/weave";

const SHOWN = ["Ladder", "Garden Gnomes", "Three Daisies", "Traditional"];

const RESOURCES = [
  {
    href: "/inkle-loom-pattern-standard.pdf",
    image: "/template-thumbnail.png",
    alt: "Blank inkle loom pattern template",
    title: "Standard draft",
    about: "Blank, two rows",
  },
  {
    href: "/inkle-loom-pattern-krokbragd.pdf",
    image: "/template-krokbragd-thumbnail.png",
    alt: "Blank krokbragd pattern template",
    title: "Krokbragd draft",
    about: "Blank, three rows",
  },
  {
    href: "/inkle-loom-plans.pdf",
    image: "/blueprints-thumbnail.png",
    alt: "Inkle loom woodworking plans",
    title: "Build an inkle loom",
    about: "Woodworking plans with dimensions",
  },
];

/** What the site is, with common questions and things to print. */
export default function AboutPage() {
  usePageMeta({
    title: "About - Inkle Loom Pattern Designer",
    description:
      "A free tool for designing inkle loom bands. Answers to common questions about inkle weaving, blank drafts to print and plans for building a loom.",
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useNavigationType() === "POP";
  const [first] = useState(returning);
  useEffect(() => {
    if (first) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [first]);
  useEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);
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
    <div className="min-h-screen">
      <main>
        <div className="mx-auto max-w-3xl px-6 pt-12 pb-8 text-center">
          <h1
            ref={heading}
            tabIndex={-1}
            className="mb-3 text-4xl outline-none md:text-5xl"
          >
            Inkle Loom Pattern Designer
          </h1>
          <p className="mx-auto mb-6 max-w-prose leading-relaxed text-muted-foreground">
            A free tool for designing inkle bands. Paint a warping draft in any
            colors you like, and see the woven band before you warp.
          </p>
          <Button asChild size="lg" className="max-sm:w-full">
            <Link to="/">Open the designer</Link>
          </Button>
        </div>
        <div className="bg-muted px-6 py-8">
          <img
            src="/preview-image.jpg"
            alt="Inkle Pattern Designer showing a warping draft with colored thread rows and a woven band preview"
            className="mx-auto w-full max-w-3xl rounded-lg border shadow-sm"
            width="1200"
            height="630"
            fetchPriority="high"
          />
        </div>
        <section className="mx-auto max-w-3xl px-6 py-8">
          <h2 className="mb-4 text-2xl">Patterns to weave</h2>
          <ul className="grid gap-6 sm:grid-cols-2">
            {bands.map(({ preset, surface, summary }) => {
              const link = `/?pattern=${slugify(preset.name)}`;
              return (
                <li key={preset.name}>
                  <Link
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
                    <Link to={link} className="hover:underline">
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
          <Button asChild variant="outline" className="mt-6 max-sm:w-full">
            <Link to="/patterns">See all {presetPatterns.length} patterns</Link>
          </Button>
        </section>
        <section className="mx-auto max-w-3xl px-6 py-8">
          <h2 className="text-2xl mb-2 text-foreground">
            Frequently asked questions
          </h2>
          <dl className="grid gap-5">
            {FAQ.map(({ question, answer }) => (
              <div key={question}>
                <dt className="font-semibold">{question}</dt>
                <dd className="mt-1 text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="bg-muted">
          <section className="mx-auto max-w-3xl px-6 py-8">
            <h2 className="mb-4 text-2xl">To print</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {RESOURCES.map(({ href, image, alt, title, about }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="overflow-hidden rounded-lg border bg-white transition-shadow duration-200 last:max-sm:col-span-2 hover:shadow-[0_0_8px_rgba(0,0,0,0.12)]"
                >
                  <img
                    src={image}
                    alt={alt}
                    className="w-full"
                    width="600"
                    height="461"
                    loading="lazy"
                  />
                  <div className="px-3 py-2">
                    <div className="text-sm font-medium">{title}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {about}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </section>
        </div>
      </main>
      <footer className="flex justify-center gap-2 border-t px-6 py-6">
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
      </footer>
    </div>
  );
}
