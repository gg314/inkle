import { ROW_LABELS } from "@/lib/defaults";
import type { Color } from "@/types/inkle";

const luminance = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
};
const distance = (a: string, b: string) => {
  const [x, y] = [a, b].map((h) => Number.parseInt(h.slice(1), 16));
  return [16, 8, 0].reduce(
    (d, s) => d + Math.abs(((x >> s) & 255) - ((y >> s) & 255)),
    0,
  );
};

/**
 * A symmetric band built the way weavers build them: a solid border, then
 * stripes, bars and dots that mirror around the center.
 */
export function surpriseRows(colors: Color[], random = Math.random) {
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const between = (lo: number, hi: number) =>
    lo + Math.floor(random() * (hi - lo + 1));

  // Three or four colors that can be told apart
  const palette: Color[] = [];
  const pool = [...colors];
  while (pool.length && palette.length < 4) {
    const [next] = pool.splice(Math.floor(random() * pool.length), 1);
    if (palette.every((c) => distance(c.hex, next.hex) > 130))
      palette.push(next);
  }
  if (palette.length < 2) palette.push(...colors.slice(0, 2));
  palette.sort((a, b) => luminance(a.hex) - luminance(b.hex));
  const ground = pick([palette[0], palette[palette.length - 1]]);
  const accents = palette.filter((c) => c !== ground);
  const accent = () => pick(accents.length ? accents : palette);

  // Even lengths keep each figure on the same shed as it began
  const half: Color[] = Array(between(3, 5)).fill(ground);
  const length = between(14, 22);
  let last = "";
  while (half.length < length) {
    const kind = pick(["stripe", "bars", "dots"].filter((k) => k !== last));
    last = kind;
    const [a, b] = [accent(), pick([ground, accent()])];
    if (kind === "stripe") half.push(...Array(2 * between(1, 2)).fill(a));
    else if (kind === "bars")
      for (let i = between(2, 4); i > 0; i--)
        half.push(a, b === a ? ground : b);
    else half.push(ground, ground, a, ground, ground, ground);
  }
  // The last thread is the center, and must be heddled so the edges match
  if (half.length % 2 === 0) half.push(accent());
  const threads = [...half, ...half.slice(0, -1).reverse()];
  return ROW_LABELS.basic.map((label, r) => ({
    label,
    colors: threads.map((c, i) => (i % 2 === r ? c : null)),
  }));
}
