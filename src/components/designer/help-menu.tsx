import { GitHubLogoIcon } from "@radix-ui/react-icons";
import {
  BookOpen,
  CircleHelp,
  FileText,
  Footprints,
  Heart,
  Info,
  Ruler,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WeavingText } from "@/components/weaving-text";
import { PICKUP } from "@/lib/features";

const external = (url: string) =>
  window.open(url, "_blank", "noopener,noreferrer");

const HELP: [string, string][] = [
  [
    "The draft",
    "Each square is one long thread on your loom, in the order you wind it on. Heddles are the loops of string on the loom that hold every other thread. H threads are heddled, and U threads are unheddled: they run free between the others.",
  ],
  [
    "Colors",
    "Pick a color, then paint across the draft. Dragging colors one row; to fill both rows, select the threads first. To swap a color everywhere, use Swap color.",
  ],
  [
    "Several threads at once",
    "Drag across the thread numbers, or choose Select and drag from the first thread to the last. On a touch screen, tap the first and then the last. Then pick a color, or repeat, duplicate, insert or delete.",
  ],
  [
    "Repeats",
    "A bracket under the draft marks threads that are warped more than once. Press its ×2 to change it.",
  ],
  [
    "Preview",
    "Choose a thread to find it in the draft. Open the lock to scroll or pinch to zoom, drag to move, turn the band or change the background.",
  ],
  [
    "On the loom",
    "Simulate on loom shows your band being warped and woven, step by step. Pause wherever you like, or drag to look from another side.",
  ],
  ...(PICKUP
    ? [
        [
          "Pick-up",
          "Lift chosen threads by hand as you weave, for words and motifs that do not repeat.",
        ] satisfies [string, string],
      ]
    : []),
  [
    "Keyboard",
    "In the draft, arrow keys move, Space paints, Shift with the arrows selects and Delete removes. In the preview, once unlocked, arrows move, plus and minus zoom and 0 fits.",
  ],
  [
    "Saving",
    "Your band is kept in this browser as you work. Print or save makes a PDF, or a pattern file you can open here again from any computer.",
  ],
];

export function HelpMenu({ onTour }: { onTour: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const touring = useRef(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            id="help"
            className="max-sm:size-9 max-sm:p-0"
          >
            <CircleHelp className="sm:hidden" />
            <span className="max-sm:sr-only">Help</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-60"
          onCloseAutoFocus={(e) => {
            if (!touring.current) return;
            // The tour starts once the menu has let go of the focus
            e.preventDefault();
            touring.current = false;
            onTour();
          }}
        >
          <DropdownMenuItem
            onSelect={() => {
              touring.current = true;
            }}
          >
            <Footprints /> Show me around
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <BookOpen /> How it works
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => external("/inkle-loom-pattern-standard.pdf")}
          >
            <FileText /> Blank draft to print
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => external("/inkle-loom-pattern-krokbragd.pdf")}
          >
            <FileText /> Blank krokbragd draft
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => external("/inkle-loom-plans.pdf")}>
            <Ruler /> Build an inkle loom
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/about">
              <Info /> About
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => external("https://github.com/gg314/inkle")}
          >
            <GitHubLogoIcon /> Source code
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              external("https://github.com/sponsors/gg314?frequency=one-time")
            }
          >
            <Heart /> Support
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>How it works</DialogTitle>
            <DialogDescription>
              From warping draft to finished band.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid gap-3 text-sm">
            {HELP.map(([term, text]) => (
              <div key={term}>
                <dt className="font-medium">{term}</dt>
                <dd className="text-muted-foreground">
                  <WeavingText text={text} />
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </>
  );
}
