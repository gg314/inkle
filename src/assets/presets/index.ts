import { slugify } from "@/lib/document";
import type { PresetPattern } from "@/types/inkle";
import { libraryPatterns } from "./library";
import { originalPatterns } from "./presets";

export { CATEGORIES } from "./library";
export { ALL_COLORS } from "./presets";

export const presetPatterns: PresetPattern[] = [
  ...originalPatterns,
  ...libraryPatterns,
];

export const findPreset = (slug: string) =>
  presetPatterns.find((p) => slugify(p.name) === slug);
