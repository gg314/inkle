import { FileDown, Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type SaveDialogProps = {
  title: string;
  creator: string;
  /** Threads still without a color. */
  uncolored: number;
  onTitle: (title: string) => void;
  onCreator: (creator: string) => void;
  onPdf: () => Promise<void>;
  onFile: () => void;
};

/** Everything that leaves the app: paper, or a file to reopen. */
export function SaveDialog({
  title,
  creator,
  uncolored,
  onTitle,
  onCreator,
  onPdf,
  onFile,
}: SaveDialogProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button id="print" className="mx-1 max-sm:size-9 max-sm:p-0">
          <Printer /> <span className="max-sm:sr-only">Print or save</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-md"
        // Typing is optional here, so do not raise the phone keyboard
        onOpenAutoFocus={(e) => {
          if (!matchMedia("(pointer: coarse)").matches) return;
          e.preventDefault();
          (e.target as HTMLElement).focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Print or save</DialogTitle>
          <DialogDescription>
            Your band is also kept in this browser.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            await onPdf();
            setBusy(false);
            setOpen(false);
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="save-title">Band name</Label>
            <Input
              id="save-title"
              maxLength={200}
              value={title}
              onChange={(e) => onTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="save-creator">Your name (optional)</Label>
            <Input
              id="save-creator"
              maxLength={200}
              autoComplete="name"
              value={creator}
              onChange={(e) => onCreator(e.target.value)}
            />
          </div>
          {uncolored > 0 && (
            <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
              {uncolored === 1
                ? "1 thread has no color yet."
                : `${uncolored} threads have no color yet.`}
            </p>
          )}
          <Button type="submit" size="lg" disabled={busy}>
            <Printer /> {busy ? "Making the PDF" : "Download PDF"}
          </Button>
        </form>
        <div className="grid gap-2 border-t pt-4">
          <Button variant="outline" size="lg" onClick={onFile}>
            <FileDown /> Download pattern file
          </Button>
          <p className="text-sm text-muted-foreground">
            A pattern file may be opened here again from any computer.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
