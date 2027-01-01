import { PlusIcon, TrashIcon } from "@radix-ui/react-icons";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseHex } from "@/lib/document";
import { colorFamilies, findsWords, sortColors } from "@/lib/inkle";
import { cn } from "@/lib/utils";
import type { Color } from "@/types/inkle";

type ColorSettingsProps = {
  colors: Color[];
  handleToggleColor: (color: Color) => void;
  handleToggleAll: () => void;
  handleAddColor: (name: string, hex: string) => void;
  handleDeleteColor: (color: Color) => void;
};

const ColorSettings = ({
  colors,
  handleToggleColor,
  handleToggleAll,
  handleAddColor,
  handleDeleteColor,
}: ColorSettingsProps) => {
  const [open, setOpen] = useState(false);
  const [newColorName, setNewColorName] = useState("");
  const [newColorHex, setNewColorHex] = useState("#000000");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [colorToDelete, setColorToDelete] = useState<Color | null>(null);

  const [search, setSearch] = useState("");
  const shown = sortColors(colors).filter(
    (c) =>
      !search.trim() || findsWords(search, [c.name, ...colorFamilies(c.hex)]),
  );

  const hex = parseHex(newColorHex);
  const taken = colors.some(
    (c) => c.name.toLowerCase() === newColorName.trim().toLowerCase(),
  );
  const problem = !hex
    ? "Use a hex code such as #336699."
    : taken
      ? "You already have a color with that name."
      : null;

  const handleSubmit = () => {
    if (newColorName.trim() && hex && !problem) {
      handleAddColor(newColorName.trim(), hex);
      setNewColorName("");
      setNewColorHex("#000000");
      setOpen(false);
    }
  };

  const confirmDelete = () => {
    if (colorToDelete) {
      handleDeleteColor(colorToDelete);
      setColorToDelete(null);
      setDeleteDialogOpen(false);
    }
  };

  return (
    <div>
      <h2 className="mb-1 text-2xl">Your yarn</h2>
      <p className="mb-4 max-w-prose text-muted-foreground">
        Check the yarns you own. Color lists show them first, and Surprise me
        picks from them.
      </p>
      <div className="mb-6 flex flex-wrap gap-2">
        <Input
          type="search"
          className="w-full sm:w-56"
          aria-label="Search yarns"
          placeholder="Search, like “yellow”"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <PlusIcon className="h-4 w-4" /> Add a color
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Add a color</DialogTitle>
              <DialogDescription>
                Give it a name, and pick the color that looks closest to your
                yarn.
              </DialogDescription>
            </DialogHeader>
            <form
              id="new-color"
              className="grid gap-4 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
            >
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="name" className="text-right">
                  Name
                </Label>
                <Input
                  id="name"
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  className="col-span-3"
                  placeholder="e.g. Sky Blue"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="hex" className="text-right">
                  Color
                </Label>
                <div className="col-span-3 flex gap-2">
                  <Input
                    id="hex"
                    type="color"
                    value={hex ?? "#000000"}
                    onChange={(e) => setNewColorHex(e.target.value)}
                    className="w-16 h-10 p-1"
                  />
                  <Input
                    type="text"
                    aria-label="Hex code"
                    value={newColorHex}
                    onChange={(e) => setNewColorHex(e.target.value)}
                    className="flex-1"
                    placeholder="#000000"
                  />
                </div>
              </div>
            </form>
            {problem && <p className="text-sm text-red-700">{problem}</p>}
            <DialogFooter>
              <Button
                type="submit"
                form="new-color"
                disabled={!newColorName.trim() || !!problem}
              >
                Add color
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Button variant="ghost" onClick={handleToggleAll}>
          {colors.some((c) => c.owned) ? "Uncheck all" : "Check all"}
        </Button>
      </div>
      {shown.length === 0 && (
        <p className="text-muted-foreground">
          No yarn by that name. You can add it as a new color.
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-3 gap-y-1">
        {shown.map((color: Color) => (
          <div key={color.name} className="flex min-w-0 items-center">
            <Label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md px-1 font-normal hover:bg-muted">
              <Checkbox
                checked={color.owned}
                onCheckedChange={() => handleToggleColor(color)}
              />
              <span
                className="size-6 shrink-0 rounded-sm border border-gray-500"
                style={{ backgroundColor: color.hex }}
              />
              <span
                className={cn(
                  "truncate text-sm",
                  !color.owned && "text-muted-foreground",
                )}
              >
                {color.name}
              </span>
            </Label>
            {color.isCustom && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 "
                aria-label={`Delete ${color.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setColorToDelete(color);
                  setDeleteDialogOpen(true);
                }}
              >
                <TrashIcon className="h-4 w-4 text-red-600" />
              </Button>
            )}
          </div>
        ))}
      </div>
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this color?</AlertDialogTitle>
            <AlertDialogDescription>
              “{colorToDelete?.name}” will leave your yarns. Threads that use it
              in the band you have open will have no color.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setColorToDelete(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ColorSettings;
