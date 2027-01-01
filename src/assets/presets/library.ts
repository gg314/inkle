import { ALL_COLORS } from "@/assets/presets/presets";
import { getOwner, ROW_LABELS } from "@/lib/defaults";
import type { BandMode, PatternCategory, PresetPattern } from "@/types/inkle";

type Draft = Omit<PresetPattern, "band" | "repeaters" | "mode"> & {
  mode?: BandMode;
  /** Color names: "a" in `threads` is the first, "b" the second, ... */
  palette: string[];
  /** One letter per thread, in warping order. */
  threads: string;
};

function preset({ palette, threads, ...rest }: Draft): PresetPattern {
  const mode = rest.mode ?? "basic";
  const colors = palette.map((name) => {
    const color = ALL_COLORS.find((c) => c.name === name);
    if (!color) throw new Error(`Unknown color ${name}`);
    return color;
  });
  return {
    ...rest,
    band: ROW_LABELS[mode].map((label, row) => ({
      label,
      colors: [...threads].map((letter, i) =>
        getOwner(mode, i, threads.length) === row
          ? colors[letter.charCodeAt(0) - 97]
          : null,
      ),
    })),
    repeaters: [],
  };
}

export const CATEGORIES: {
  id: PatternCategory;
  label: string;
  about?: string;
}[] = [
  { id: "stripes", label: "Stripes", about: "The easiest place to start." },
  { id: "bars", label: "Bars" },
  { id: "checks", label: "Checks" },
  { id: "dots", label: "Dots" },
  { id: "chains", label: "Chains" },
  {
    id: "vintage",
    label: "Vintage",
    about: "Bands from old weaving books and leaflets.",
  },
  {
    id: "krokbragd",
    label: "Krokbragd",
    about:
      "A Scandinavian weave with three sheds instead of two. It needs two extra sets of heddles, so try a plain band first.",
  },
];

export const libraryPatterns: PresetPattern[] = [
  preset({
    name: "Three-Stripe Tape",
    category: "stripes",
    description: "A narrow tape with one blue stripe on cream.",
    palette: ["Cream", "Blue Hawaii"],
    threads: "aaaabbbbbaaaa",
  }),
  preset({
    name: "Dotted Lace",
    category: "dots",
    description: "A very narrow lace with one line of dots down the center.",
    palette: ["Peacock", "Goldenrod"],
    threads: "aaaabaaaa",
  }),
  preset({
    name: "Ticking Stripe",
    category: "stripes",
    description: "Fine and broad blue lines on cream, like mattress ticking.",
    palette: ["Cream", "Blue Hawaii", "Medium Blue"],
    threads: "aaaabbabaaaaabbbbaaaccaaaaaaaccaaabbbbaaaaababbaaaa",
  }),
  preset({
    name: "Rainbow on Black",
    category: "stripes",
    description: "Six bright stripes separated by black lines.",
    palette: [
      "Black",
      "Cardinal Red",
      "Pumpkin",
      "Goldenrod",
      "Myrtle Green",
      "Blue Hawaii",
      "Wood Violet",
    ],
    threads: "aabbbbaaccccaaddddaaeeeeaaffffaaggggaaa",
  }),
  preset({
    name: "Ladder",
    category: "bars",
    description: "Two rails joined by rungs on every other pick.",
    palette: ["Navy Blue", "Goldenrod"],
    threads: "aaaaaabbababababababbaaaaaa",
  }),
  preset({
    name: "Railway Track",
    category: "bars",
    description:
      "Two rails lying across brown ties that stick out on both sides.",
    palette: ["Myrtle Green", "Fudge Brown", "Delft"],
    threads: "aaaaabababaccbababababccabababaaaaa",
  }),
  preset({
    name: "Zipper Teeth",
    category: "bars",
    description: "A solid center stripe with square teeth on both edges.",
    palette: ["Victory Red", "Goldenrod"],
    threads: "aaaaaabababbbbbababaaaaaa",
  }),
  preset({
    name: "Long Bricks",
    category: "checks",
    description:
      "Three wide blocks that swap colors on each pick, like staggered bricks.",
    palette: ["Cardinal Red", "Cream"],
    threads: "aaabababababbababababaabababababaaa",
  }),
  preset({
    name: "Night Sky",
    category: "dots",
    description:
      "Single white and yellow threads scattered on navy, staggered between picks.",
    palette: ["Navy Blue", "White", "Goldenrod"],
    threads: "aaaaaabaaaaaacaaaabaaaacaaaaaabaaaaaa",
  }),
  preset({
    name: "Dithered Fade",
    category: "bars",
    description:
      "One color fades into another through dots, then bars, then dots.",
    palette: ["Peacock", "Aqua"],
    threads: "aaaaaaabaaaaabaaababababababbbabbbbbabbbbbbb",
  }),
  preset({
    name: "Single Chain",
    category: "chains",
    description: "One linked chain down the center.",
    palette: ["Myrtle Green", "Cream"],
    threads: "aaaaaaaaabbabbaaaaaaaaa",
  }),
  preset({
    name: "Beaded Chains",
    category: "chains",
    description: "Three pink chains, each link holding a bead of color.",
    palette: ["Dark Royal Blue", "Soft Mauve", "Goldenrod", "Aqua"],
    threads: "aaaaaabbcbbaaaaabbdbbaaaaabbcbbaaaaaa",
  }),
  preset({
    name: "Tidal Stripes",
    category: "stripes",
    description: "Thin blue lines fading from deep to pale water.",
    palette: [
      "Navy Blue",
      "Dark Royal Blue",
      "Blue Hawaii",
      "Peacock",
      "Delft",
      "Aqua",
    ],
    threads: "aaaabbccddeeffeeddccbbccddeeffeeddccbbaaa",
  }),
  preset({
    name: "Skåne Red Check",
    category: "checks",
    description:
      "A red and white check with narrow edge stripes. Our own draft, not a copy of the original.",
    credit: "Inspired by a band sold by Malmöhus läns hemslöjd, Skåne, Sweden",
    sourceUrl: "https://digitaltmuseum.se/011024521043/band",
    palette: ["White", "Cardinal Red"],
    threads: "aaababbbbbbababaabababbababaabababbababaabababbabababbbbbabaaa",
  }),
  preset({
    name: "Åmli Suspender Stripe",
    category: "stripes",
    description:
      "Plain stripes of the kind called gakkteint. The colors and order are our own.",
    credit: "Inspired by suspender bands from Åmli, Norway",
    sourceUrl: "https://norwegiantextileletter.com/article/suspender-bands/",
    palette: [
      "Victory Red",
      "Myrtle Green",
      "Cream",
      "Cardinal Red",
      "Goldenrod",
    ],
    threads: "aaaabbbbccdddddccbbeebbdddbbeebbccdddddccbbbbaaaa",
  }),
  preset({
    name: "Blue and Red Belt, 1955",
    category: "vintage",
    description:
      "A belt with a barred center. The heddled and unheddled rows are swapped from the leaflet, which weaves the same cloth.",
    credit: "Coats & Clark, Weaving with the Inkle Loom, 1955",
    creditTitle: "Weaving with the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20060914174226id_/http://www.cs.arizona.edu/patterns/weaving/monographs/cac_inkl.pdf",
    palette: ["Blue Hawaii", "Cardinal Red"],
    threads: "aaaaaaaaaaaabbbbabababababababababbbbaaaaaaaaaaaa",
  }),
  preset({
    name: "Shuttle-Craft Belt A",
    category: "vintage",
    description: "Black, white and red. Draft (a) in Diagram Three.",
    credit: "Mary M. Atwater, How to Weave on the Inkle Loom, 1941",
    creditTitle: "How to Weave on the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20130415174248id_/http://www.cs.arizona.edu/patterns/weaving/monographs/amm_inkl.pdf",
    palette: ["Black", "White", "Cardinal Red"],
    threads:
      "aabbaabbaabbbbabababbbbabacbcbcbcababababababacbcbcbcababbbbabababbbbaabbaabbaa",
  }),
  preset({
    name: "Shuttle-Craft Belt B",
    category: "vintage",
    description:
      "A black core with red teeth and green dots. Draft (b) in Diagram Three.",
    credit: "Mary M. Atwater, How to Weave on the Inkle Loom, 1941",
    creditTitle: "How to Weave on the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20130415174248id_/http://www.cs.arizona.edu/patterns/weaving/monographs/amm_inkl.pdf",
    palette: ["Black", "White", "Myrtle Green", "Cardinal Red"],
    threads: "aaaabbbbcbcbcbbbbdbdbdadadaaaaadadadbdbdbbbbcbcbcbbbbaaaa",
  }),
  preset({
    name: "Shuttle-Craft Belt C",
    category: "vintage",
    description:
      "Five colors running from yellow to white. Draft (c) in Diagram Three.",
    credit: "Mary M. Atwater, How to Weave on the Inkle Loom, 1941",
    creditTitle: "How to Weave on the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20130415174248id_/http://www.cs.arizona.edu/patterns/weaving/monographs/amm_inkl.pdf",
    palette: ["Black", "Goldenrod", "Blue Hawaii", "Cardinal Red", "White"],
    threads:
      "aaaababababbbbbcbcbcbcccccacacacaaaaadadadadddddedededeeeeeaeaeaeaaaa",
  }),
  preset({
    name: "Shuttle-Craft Belt G",
    category: "vintage",
    description:
      "A wide belt in black, white and red. Draft (g) in Diagram Three.",
    credit: "Mary M. Atwater, How to Weave on the Inkle Loom, 1941",
    creditTitle: "How to Weave on the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20130415174248id_/http://www.cs.arizona.edu/patterns/weaving/monographs/amm_inkl.pdf",
    palette: ["Black", "White", "Cardinal Red"],
    threads:
      "aaaabababbbbbbbbcbcbccacaccbcbcbbbbbbbbababaaaaaaaacacaccacaccacacaaaaaaaabababbbbbbbbcbcbccacaccbcbcbbbbbbbbababaaaa",
  }),
  preset({
    name: "Scandinavian Color Blend",
    category: "vintage",
    description:
      "Each new color arrives while the last one lingers. Draft (h) in Diagram Three, without its optional repeat.",
    credit: "Mary M. Atwater, How to Weave on the Inkle Loom, 1941",
    creditTitle: "How to Weave on the Inkle Loom",
    sourceUrl:
      "https://web.archive.org/web/20130415174248id_/http://www.cs.arizona.edu/patterns/weaving/monographs/amm_inkl.pdf",
    palette: [
      "Black",
      "White",
      "Cardinal Red",
      "Goldenrod",
      "Myrtle Green",
      "Blue Hawaii",
    ],
    threads:
      "aaaabbbbbbababababaaaacacacacaccccdcdcdcdcddddededededeeeefefefefeffffbfbfbfbfbbbbababababaaaacacacacaccccccccaaaa",
  }),
  preset({
    name: "Three Daisies",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Two white daisies with a pink one set half a step between them.",
    palette: ["Myrtle Green", "White", "Goldenrod", "Soft Mauve"],
    threads: "aaaaaabbacbabadadcaddaaabbacbabaaaaa",
  }),
  preset({
    name: "Lightning",
    mode: "krokbragd",
    category: "krokbragd",
    description: "Four thin zigzag lines on black.",
    palette: ["Black", "Goldenrod", "Pumpkin", "Cardinal Red", "Wood Violet"],
    threads: "aaaaaaaaabbbaaaaaacccaaaaaadddaaaaaaeeeaaaaaaaaa",
  }),
  preset({
    name: "Flame Waves",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Bands of red, orange and yellow zigzag in from both edges and mirror each other around a dotted center.",
    palette: ["Burgundy", "Cardinal Red", "Pumpkin", "Goldenrod", "Cream"],
    threads: "aaaaaaaaabbbbbbccccccddddddeddddcdccccbcbbbbabaaaaaaaa",
  }),
  preset({
    name: "Three Diamond Chains",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Three columns of diamonds joined at the points, each with a red center.",
    palette: ["Navy Blue", "Aqua", "Cardinal Red", "Goldenrod"],
    threads: "aaaaaaaaabbbcbabaaaaadddcdadaaaaabbbcbabaaaaaaaa",
  }),
  preset({
    name: "Dotted Rows",
    mode: "krokbragd",
    category: "krokbragd",
    description: "Rows of yellow and orange dots on brown, set in a half-drop.",
    palette: ["Fudge Brown", "Pumpkin", "Goldenrod"],
    threads: "aaaaabaaacabaaacabaaacabaaacabaaacabaaaaaa",
  }),
  preset({
    name: "Arrowheads",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Three rows of notched arrowheads, all pointing to the same edge of the band.",
    palette: ["Cream", "Cardinal Red", "Soft Mauve"],
    threads: "aaaaaaababbabaabaaaaaaccaccaacaaaaaaababbabaabaaaaa",
  }),
  preset({
    name: "Tropical Beads",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Two rows of ringed beads, each with a small bar beside it, on bright blue.",
    palette: ["Peacock", "Pumpkin", "Black", "Goldenrod"],
    threads: "aaaaaaababaabbacbabaaaddaadadcaddaaaaaaaaa",
  }),
  preset({
    name: "Staggered Crosses",
    mode: "krokbragd",
    category: "krokbragd",
    description: "Two rows of small crosses, set half a step apart.",
    palette: ["Victory Red", "Cream", "Goldenrod"],
    threads: "aaaaaabaabbabbabaabaaaacaacaccaccaacaaaaaa",
  }),
  preset({
    name: "Dalarna Red",
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Zigzags and a diamond chain on a red ground, in an arrangement of our own.",
    credit: "Inspired by Dalarna coverlets, Sweden",
    sourceUrl: "https://norwegiantextileletter.com/article/baby-basket/",
    palette: [
      "Cardinal Red",
      "Goldenrod",
      "Myrtle Green",
      "Cream",
      "Navy Blue",
    ],
    threads: "aaaaaaaaabbbaaacccaaaaaadddedadaaaacacacabababaaaaaaaa",
  }),
  preset({
    name: "Narrow Ladder",
    category: "bars",
    description: "Clean rungs from edge to edge between solid rails.",
    palette: ["Forest Green", "Cream"],
    threads: "aaababababababaaa",
  }),
  preset({
    name: "Railroad",
    category: "bars",
    description: "Rungs held between a pair of solid rails.",
    palette: ["Dark Royal Blue", "Silver"],
    threads: "aabbbababababbbaa",
  }),
  preset({
    name: "Shifted Blocks",
    category: "checks",
    description: "Three blocks of bars, each stepping half a beat.",
    palette: ["Wood Violet", "Light Peach"],
    threads: "aaababababbabababbabababaaa",
  }),
  preset({
    name: "Wavy Lace",
    category: "chains",
    description:
      "Two wavy lines with dots between them, narrow enough for laces.",
    palette: ["Burgundy", "Goldenrod"],
    threads: "aabbaabaabbaa",
  }),
  preset({
    name: "Triple Waves",
    category: "chains",
    description: "Three pairs of wavy lines with dots between them.",
    palette: ["Navy Blue", "Aqua"],
    threads: "aabbaabaabbaabbaabaabbaabbaabaabbaa",
  }),
  preset({
    name: "Framed Bars",
    category: "bars",
    description: "Bars set inside a double frame.",
    palette: ["Fudge Brown", "Pumpkin", "Cream"],
    threads: "aaabbbcbcbcbcbbbaaa",
  }),
  preset({
    name: "Dotted Pinstripes",
    category: "dots",
    description: "Single dots marching down three pinstripes.",
    palette: ["Black", "White"],
    threads: "aaaaabaaabaaabaaaaa",
  }),
  preset({
    name: "Rainbow Rungs",
    category: "bars",
    description: "Black rungs alternate with rungs split into six colors.",
    palette: [
      "Black",
      "Cardinal Red",
      "Pumpkin",
      "Golden Yellow",
      "Forest Green",
      "Blue Hawaii",
      "Violet",
    ],
    threads: "aaabacadaeafagaaa",
  }),
  preset({
    name: "Garden Gnomes",
    picture: true,
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Bearded gnomes in red hats under the stars, with spotted toadstools in the grass between them.",
    palette: [
      "Navy Blue",
      "Atom Red",
      "White",
      "Copper Mist",
      "Peacock",
      "Black",
      "Wasabi",
    ],
    threads:
      "aaaaaaaacaaabaabaabaabbabbabbabbadcaccaccaccaceaceaeeaeeggfggfgggbggbgbcgbbgbcggcgggggg",
  }),
  preset({
    name: "Rocket Launch",
    picture: true,
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Slim rockets lifting off from a cloud of smoke into a starry night.",
    palette: [
      "Navy Blue",
      "White",
      "Atom Red",
      "Peacock",
      "Goldenrod",
      "Pumpkin",
    ],
    threads:
      "aaaaaaaabaaaaaacaacaabaabaadaabaabaabcaccaacaeaaeaaeeafffffabbbbbbbbb",
  }),
  preset({
    name: "Christmas Trees",
    picture: true,
    mode: "krokbragd",
    category: "krokbragd",
    description:
      "Trees with gold stars on a snowy night, and a wrapped present beside each one.",
    palette: [
      "Dark Royal Blue",
      "White",
      "Goldenrod",
      "Forest Green",
      "Fudge Brown",
      "Atom Red",
    ],
    threads:
      "aaaaaaaabaaaaaacaadaadaaddbdaadaaddaddbdaadaaddaddaddaeafeacebfbbbbbbbbbbbb",
  }),
];
