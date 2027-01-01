/// <reference types="node" />
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { presetPatterns } from "@/assets/presets";
import { blankDoc } from "@/lib/defaults";
import { presetToDoc, slugify } from "@/lib/document";
import { diamondSection, letteringDoc } from "@/lib/lettering";
import { buildPdf, code } from "@/lib/pdf-export";
import { setDraftWidth } from "@/lib/weave";
import type { BandDoc } from "@/types/inkle";

beforeAll(() => {
  vi.stubGlobal(
    "fetch",
    async (url: string) => new Response(await readFile(`public${url}`)),
  );
});

/** Set PDF_OUT to a folder to keep the files and look at them. */
async function render(name: string, doc: BandDoc) {
  const result = await buildPdf(doc);
  const out = process.env.PDF_OUT;
  if (out) {
    await mkdir(out, { recursive: true });
    await writeFile(
      `${out}/${slugify(name)}.pdf`,
      new Uint8Array(result.pdf.output("arraybuffer")),
    );
  }
  return result;
}

describe("PDF export", () => {
  it.each(presetPatterns.map((p) => [p.name, p] as const))(
    "%s fits one landscape letter page",
    async (name, preset) => {
      const { pdf, unprintable } = await render(name, presetToDoc(preset));
      expect(pdf.getNumberOfPages()).toBe(1);
      expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(11);
      expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(8.5);
      expect(unprintable).toBe("");
    },
  );

  it.each(["basic", "krokbragd"] as const)(
    "prints a blank %s",
    async (mode) => {
      const wide = setDraftWidth(blankDoc(mode), mode === "basic" ? 53 : 51);
      const { pdf } = await render(`zz blank ${mode}`, wide);
      expect(pdf.getNumberOfPages()).toBe(1);
    },
  );

  it("never marks a color with the name of a row", () => {
    const marks = Array.from({ length: 700 }, (_, i) => code(i));
    expect(marks.slice(6, 9)).toEqual(["G", "I", "J"]);
    expect(marks.slice(23, 26)).toEqual(["Z", "AA", "AB"]);
    expect(marks.some((m) => /[HU]/.test(m))).toBe(false);
    expect(new Set(marks).size).toBe(700);
  });

  it("says when the draft is half of a mirrored band", async () => {
    const plain = presetToDoc(presetPatterns[0]);
    const size = async (doc: BandDoc) =>
      (await render(`zz mirror ${doc.useMirror}`, doc)).pdf.output().length;
    expect(await size({ ...plain, useMirror: true })).toBeGreaterThan(
      await size(plain),
    );
  });

  it("prints sections as portrait charts after the draft", async () => {
    const doc = letteringDoc("Someone");
    doc.lengthwise?.sections.push(diamondSection(doc));
    const { pdf } = await render("zz lettering", doc);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    pdf.setPage(2);
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(8.5);
  });

  it("breaks a very long draft over pages and survives odd titles", async () => {
    const doc = {
      ...setDraftWidth(presetToDoc(presetPatterns[0]), 400),
      title: `${"A very long title ".repeat(10)} 織 🧶`,
      creator: "Šárka Østergård-Łukasiewicz of the long surname guild",
    };
    const { pdf, unprintable } = await render("zz long", doc);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(unprintable).toContain("織");
    expect(unprintable).not.toContain("Š");
  });
});
