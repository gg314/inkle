import type { Span } from "@/lib/loom/script";

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const ease = (u: number) => {
  const v = clamp(u);
  return v * v * (3 - 2 * v);
};
export const part = (u: number, a: number, b: number) =>
  clamp((u - a) / (b - a));
export const within = (span: Span, a: number, b: number): Span => ({
  start: mix(span.start, span.end, a),
  end: mix(span.start, span.end, b),
});
