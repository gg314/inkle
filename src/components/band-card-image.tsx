import { useEffect, useRef } from "react";
import type { Surface } from "@/lib/geometry";
import { type BandView, paintBand } from "@/lib/render-band";
import { renderYarn } from "@/lib/yarn-renderer";

/** A still picture of a band, drawn when it is about to come into view. */
export function BandCardImage({
  surface,
  widest,
  label,
}: {
  surface: Surface;
  /** Width of the widest band on the page, which sets the largest thread size. */
  widest: number;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { weave } = surface;
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let near = false;
    let drawn = "";
    const draw = () => {
      const { clientWidth: width, clientHeight: height } = node;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const key = `${width}x${height}@${dpr}`;
      const ctx = node.getContext("2d");
      if (!near || !width || !height || !ctx || drawn === key) return;
      drawn = key;
      node.width = Math.round(width * dpr);
      node.height = Math.round(height * dpr);
      // Twice the size at which the widest band fits. The few bands too wide
      // for that shrink to fit; all the others share one thread size.
      const px = height * 0.84 * Math.min(2 / widest, 1 / surface.width);
      const view: BandView = {
        surface,
        weft: weave.weft,
        endless: weave.endless,
        orientation: "horizontal",
        shade: true,
        px,
        across: (height - surface.width * px) / 2,
        along: 0,
        width,
        height,
        dpr,
        shadow: true,
      };
      if (!renderYarn(ctx, view, 3)) paintBand(ctx, view);
    };
    const seen = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        draw();
      },
      { rootMargin: "300px" },
    );
    const resized = new ResizeObserver(draw);
    seen.observe(node);
    resized.observe(node);
    return () => {
      seen.disconnect();
      resized.disconnect();
    };
  }, [surface, weave, widest]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      className="block h-full w-full"
    />
  );
}
