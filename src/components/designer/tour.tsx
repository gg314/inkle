import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Each step points at the part of the screen with that id. */
const STEPS: {
  target: string;
  title: string;
  text: React.ReactNode;
  /** In place of `text` where there is no mouse. */
  touch?: string;
}[] = [
  {
    target: "new",
    title: "Start with a band",
    text: (
      <>
        Open a ready-made pattern, begin with a blank band, or let{" "}
        <strong>Surprise me</strong> make one.
      </>
    ),
  },
  {
    target: "colors",
    title: "Pick a color",
    text: "The squares are the colors in your band. Choose one to paint with it, or open the list for more.",
  },
  {
    target: "draft",
    title: "Paint the draft",
    text: "Each square is one long thread on your loom. Click or drag to color it. Drag across the numbers to select several at once.",
    touch:
      "Each square is one long thread on your loom. Tap to color it. Tap one number and then another to select everything between.",
  },
  {
    target: "preview",
    title: "See it woven",
    text: "The band changes as you design. Click a thread to find it in the draft. Open the lock to adjust the preview.",
    touch:
      "The band changes as you design. Tap a thread to find it in the draft. Open the lock to adjust the preview.",
  },
  {
    target: "print",
    title: "Take it to your loom",
    text: (
      <>
        Print the draft with a thread count for each color, or choose{" "}
        <strong>Simulate on loom</strong> to see it set up and woven. Your band
        also stays in this browser until you come back.
      </>
    ),
  },
];

const GAP = 12;
type Box = { x: number; y: number; width: number; height: number };

/** The part of the target that is not scrolled out of the editor. */
function visibleBox(id: string): Box | null {
  const node = document.getElementById(id);
  if (!node) return null;
  const box = node.getBoundingClientRect();
  const pane = node.closest("#editor")?.getBoundingClientRect();
  const top = Math.max(box.top, pane ? pane.top + 4 : 0);
  const bottom = Math.min(box.bottom, (pane?.bottom ?? Infinity) - 4);
  return {
    x: box.x,
    y: top,
    width: box.width,
    height: Math.max(0, bottom - top),
  };
}

/** Where the card fits: below, above, beside, or inside a large target. */
function place(target: Box, card: Box) {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const x = Math.max(
    GAP,
    Math.min(
      w - card.width - GAP,
      target.x + target.width / 2 - card.width / 2,
    ),
  );
  const below = target.y + target.height + GAP;
  if (below + card.height + GAP <= h) return { left: x, top: below };
  const above = target.y - card.height - GAP;
  if (above >= GAP) return { left: x, top: above };
  const left = target.x - card.width - GAP;
  if (left >= GAP) return { left, top: h / 2 - card.height / 2 };
  return { left: x, top: h - card.height - GAP };
}

/** A short walk around the real screen. Everything stays usable meanwhile. */
export function Tour({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState<Box | null>(null);
  const [spot, setSpot] = useState({ left: GAP, top: GAP });
  const card = useRef<HTMLDivElement>(null);
  const { target: id, title, ...words } = STEPS[step];
  const touch = useMediaQuery("(pointer: coarse)");
  const text = (touch && words.touch) || words.text;
  const last = step === STEPS.length - 1;

  useEffect(() => {
    const node = document.getElementById(id);
    const room = node?.closest("#editor")?.clientHeight ?? Infinity;
    // Leaves space for the card below when the target fits
    node?.scrollIntoView({
      block: node.offsetHeight > room / 2 ? "start" : "center",
    });
    card.current?.focus({ preventScroll: true });
  }, [id]);

  // Follows its target through scrolling, resizing and edits
  useLayoutEffect(() => {
    let frame = 0;
    let known = "";
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const box = visibleBox(id);
      const own = card.current?.getBoundingClientRect();
      if (!box || !own) return;
      const now = [box.x, box.y, box.width, box.height, own.width, own.height];
      const key = [...now, window.innerWidth, window.innerHeight].join();
      if (key === known) return;
      known = key;
      setTarget(box);
      setSpot(place(box, own));
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDone]);

  return (
    <>
      {target && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-40 rounded-lg shadow-[0_0_0_3px_#fff,0_0_0_9999px_rgb(0_0_0/0.5)]"
          style={{
            left: target.x - 4,
            top: target.y - 4,
            width: target.width + 8,
            height: target.height + 8,
          }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        className="fixed z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-lg bg-background p-4 shadow-lg outline-none"
        style={spot}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="tour-title" className="text-lg">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mt-1 -mr-1 pointer-coarse:size-10"
            aria-label="End the tour"
            onClick={onDone}
          >
            <X />
          </Button>
        </div>
        <p id="tour-text" className="mt-1 text-sm">
          {text}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-sm text-muted-foreground tabular-nums">
            {step + 1} of {STEPS.length}
          </span>
          {step > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-10"
              onClick={() => setStep(step - 1)}
            >
              Back
            </Button>
          )}
          <Button
            size="sm"
            className="pointer-coarse:h-10"
            onClick={() => (last ? onDone() : setStep(step + 1))}
          >
            {last ? "Start designing" : "Next"}
          </Button>
        </div>
      </div>
    </>
  );
}

/** Offered once, out of the way, and never again after an answer. */
export function TourOffer({
  onStart,
  onDismiss,
}: {
  onStart: () => void;
  onDismiss: () => void;
}) {
  return (
    <aside
      aria-label="Tour"
      // A strip below the page on small screens, where a card would hide things
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-background px-4 py-3 md:tall:fixed md:tall:bottom-4 md:tall:left-4 md:tall:z-40 md:tall:block md:tall:w-72 md:tall:rounded-lg md:tall:border md:tall:p-4 md:tall:shadow-lg"
    >
      <p className="font-medium">New here?</p>
      <p className="mt-1 hidden text-sm text-muted-foreground md:tall:block">
        See how it works in five short steps. You can also find this under Help.
      </p>
      <div className="flex gap-2 md:tall:mt-3">
        <Button size="sm" className="pointer-coarse:h-10" onClick={onStart}>
          Show me around
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-10"
          onClick={onDismiss}
        >
          No thanks
        </Button>
      </div>
    </aside>
  );
}
