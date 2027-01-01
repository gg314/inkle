import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { colorFamilies, findsWords } from "@/lib/inkle";
import type { Color } from "@/types/inkle";

type ColorPickerProps = {
  colors: Color[];
  onPick: (color: Color) => void;
  /** The color being swapped for another, named at the top. */
  replacing?: Color;
  /** Go to the list of all yarns. */
  onYarn?: () => void;
  /** The button that opens it. */
  children: React.ReactNode;
};

/** A searchable list of colors: your own yarns first, then all the others. */
export function ColorPicker({
  colors,
  onPick,
  replacing,
  onYarn,
  children,
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const group = (heading: string, list: Color[]) =>
    list.length > 0 && (
      <CommandGroup heading={heading}>
        {list.map((c) => (
          <CommandItem
            key={c.name}
            value={c.name}
            keywords={colorFamilies(c.hex)}
            className="pointer-coarse:py-2.5"
            onSelect={() => {
              onPick(c);
              setOpen(false);
            }}
          >
            <span
              className="size-5 rounded-sm border border-gray-400"
              style={{ backgroundColor: c.hex }}
            />
            {c.name}
          </CommandItem>
        ))}
      </CommandGroup>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        className="w-64 p-0"
        align="start"
        aria-label={replacing && `Swap every ${replacing.name} thread`}
      >
        {replacing && (
          <p className="flex items-center gap-1.5 px-3 pt-3 pb-1 text-sm">
            Swap every
            <span
              className="size-4 shrink-0 rounded-sm border border-gray-500"
              style={{ backgroundColor: replacing.hex }}
            />
            <span className="truncate font-medium">{replacing.name}</span>
            for
          </p>
        )}
        <Command
          filter={(value, search, keywords = []) =>
            findsWords(search, [value])
              ? 1
              : findsWords(search, [value, ...keywords])
                ? 0.5
                : 0
          }
        >
          <CommandInput placeholder="Search, like “yellow”" />
          <CommandList>
            <CommandEmpty className="px-4 py-4 text-center text-sm text-muted-foreground">
              No color by that name.
            </CommandEmpty>
            {group(
              "Your yarns",
              colors.filter((c) => c.owned),
            )}
            {group(
              "Other colors",
              colors.filter((c) => !c.owned),
            )}
          </CommandList>
          {onYarn && (
            <div className="border-t p-1">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start font-normal"
                onClick={() => {
                  setOpen(false);
                  onYarn();
                }}
              >
                Choose your yarns, or add a color
              </Button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
