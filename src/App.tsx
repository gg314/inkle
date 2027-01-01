import {
  ChevronDown,
  FilePlus,
  FolderOpen,
  LayoutGrid,
  Play,
  Redo2,
  Sparkles,
  Type,
  Undo2,
} from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ALL_COLORS } from "@/assets/presets";
import { DraftEditor, type Tool } from "@/components/designer/draft-editor";
import { HelpMenu } from "@/components/designer/help-menu";
import {
  PreviewPanel,
  type ViewSettings,
} from "@/components/designer/preview-panel";
import { SaveDialog } from "@/components/designer/save-dialog";
import { SectionsEditor } from "@/components/designer/sections-editor";
import { Tour, TourOffer } from "@/components/designer/tour";
import { LoomView } from "@/components/loom-view";
import ColorSettings from "@/components/pages/colors";
import Landing from "@/components/pages/landing";
import { SplitView } from "@/components/split-view";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePageMeta } from "@/hooks/useCanonical";
import { useDesigner } from "@/hooks/useDesigner";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { announce } from "@/lib/announce";
import { blankDoc } from "@/lib/defaults";
import { parsePattern, serializePattern } from "@/lib/document";
import { FAQ } from "@/lib/faq";
import { PICKUP } from "@/lib/features";
import { letteringDoc } from "@/lib/lettering";
import { readStore, writeStore } from "@/lib/storage";
import { surpriseRows } from "@/lib/surprise";
import {
  buildWeave,
  draftWidth,
  type Range,
  replaceColor,
  summarize,
} from "@/lib/weave";
import type { BandDoc, BandMode, Color } from "@/types/inkle";

/** Bands that show a picture remember their own way round. */
type SavedView = ViewSettings & { pictures: ViewSettings["orientation"] };

/** The first part with hand picks, such as the word, or else the first part. */
const firstPicked = (doc: BandDoc) =>
  Math.max(
    0,
    doc.lengthwise?.sections.findIndex((s) => s.flips.some((x) => x.length)) ??
      0,
  );

function App() {
  const small = useMediaQuery("(max-width: 767px)");
  const [linked] = useState(() =>
    new URLSearchParams(window.location.search).has("pattern"),
  );
  // Phones start with the introduction, unless there is a band to return to
  const [started, setStarted] = useState(
    () =>
      linked ||
      !small ||
      window.location.pathname === "/loom" ||
      readStore("doc") !== null,
  );

  const [greeted, setGreeted] = useState(false);

  useEffect(() => {
    if (!small) setStarted(true);
  }, [small]);

  useEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return !started && small ? (
    <LandingPage
      onStart={() => {
        setStarted(true);
        setGreeted(true);
      }}
    />
  ) : (
    <DesignerPage linked={linked} arrived={greeted} />
  );
}

const DESCRIPTION =
  "Free online inkle loom pattern generator. Design inkle band weaving patterns with custom colors, templates, and live preview. Beginner friendly, no experience needed.";

function LandingPage({ onStart }: { onStart: () => void }) {
  usePageMeta({
    title: "Inkle Loom Pattern Designer",
    description: DESCRIPTION,
  });
  return <Landing onStart={onStart} />;
}

function DesignerPage({
  linked,
  arrived,
}: {
  linked: boolean;
  /** Came here from the introduction. */
  arrived: boolean;
}) {
  const designer = useDesigner();
  const { doc, edit, replace, recent, colors, setColors } = designer;
  const { undo: stepBack, canUndo, canRedo } = designer;
  const undo = useCallback(() => {
    // Messages about what was just undone would only confuse
    toast.dismiss();
    stepBack();
    announce(canUndo ? "Undone" : "Nothing to undo");
  }, [stepBack, canUndo]);
  const { redo: stepForward } = designer;
  const redo = useCallback(() => {
    stepForward();
    announce(canRedo ? "Redone" : "Nothing to redo");
  }, [stepForward, canRedo]);
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const { key: arrival, pathname, state: from } = useLocation();
  const onLoom = pathname === "/loom";
  const watch = useCallback(() => {
    // Their Undo buttons would change the band behind the loom
    toast.dismiss();
    navigate("/loom", { state: "designer" });
  }, [navigate]);
  const wasOnLoom = useRef(onLoom);
  useEffect(() => {
    if (wasOnLoom.current && !onLoom) document.getElementById("watch")?.focus();
    wasOnLoom.current = onLoom;
  }, [onLoom]);
  const [firstPage] = useState(arrival === "default" && !arrived);
  // Coming from another page, reading and tabbing start at the top
  useEffect(() => {
    if (!firstPage) heading.current?.focus({ preventScroll: true });
  }, [firstPage]);
  const toWord = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [logo] = useState(() => `/logo${Math.ceil(Math.random() * 6)}.png`);
  const wide = useMediaQuery("(min-width: 1024px)");
  const [savedView, setSavedView] = useState<Partial<SavedView>>(
    () => readStore<SavedView>("view") ?? {},
  );
  const { picture } = doc;
  const view = useMemo<ViewSettings>(() => {
    const {
      background = "light-wood",
      orientation,
      pictures,
      unlocked = false,
    } = savedView;
    // Pictures stand upright only when the band lies sideways. Side by side
    // needs room, so narrow screens always lay it that way.
    const chosen = picture
      ? (pictures ?? "horizontal")
      : (orientation ?? "vertical");
    return {
      background,
      unlocked,
      orientation: wide ? chosen : "horizontal",
    };
  }, [savedView, wide, picture]);
  const onView = useCallback(
    ({ background, orientation, unlocked }: ViewSettings) => {
      const next: Partial<SavedView> = { ...savedView, background, unlocked };
      if (wide) next[picture ? "pictures" : "orientation"] = orientation;
      setSavedView(next);
      writeStore("view", next);
    },
    [savedView, wide, picture],
  );
  const [tab, setTab] = useState("design");
  // Pick-up is only for plain weave. While it is hidden, bands that already
  // have some can still be changed.
  const pickup = doc.mode === "basic" && (PICKUP || !!doc.lengthwise);
  const activeTab = tab === "pickup" && !pickup ? "design" : tab;
  const openYarn = useCallback(() => setTab("yarn"), []);
  const [selection, setSelection] = useState<Range | null>(null);
  const selected =
    selection && selection.end <= draftWidth(doc) ? selection : null;
  const [tool, setTool] = useState<Tool>("paint");
  const [color, setColor] = useState<Color>(
    () => summarize(doc).colors[0]?.color ?? ALL_COLORS[0],
  );
  // The thread last clicked in the preview, until the band changes
  const [found, setFound] = useState<{ doc: BandDoc; thread: number } | null>(
    null,
  );
  const [hovered, setHovered] = useState<number | null>(null);
  const [section, setSection] = useState(() => firstPicked(doc));
  // Counts the bands opened, so the preview shows each one whole
  const [opened, setOpened] = useState(0);
  const [full, setFull] = useState(false);

  const weave = useMemo(() => buildWeave(doc), [doc]);
  // The draft responds first and the picture follows, so painting stays smooth
  const shownWeave = useDeferredValue(weave);
  const summary = useMemo(() => summarize(doc), [doc]);

  usePageMeta({
    title: onLoom
      ? `${doc.title.trim() || "Your Band"} on the Loom - Inkle Loom Pattern Designer`
      : doc.title.trim()
        ? `${doc.title} - Inkle Loom Pattern Designer`
        : "Inkle Loom Pattern Designer",
    description: DESCRIPTION,
  });

  // An Undo button must not outlive the change it is about
  const offerUndo = useRef<{ id: string | number; doc: BandDoc | null }>(null);
  useEffect(() => {
    const offer = offerUndo.current;
    if (!offer) return;
    if (!offer.doc) offer.doc = doc;
    else if (offer.doc !== doc) {
      toast.dismiss(offer.id);
      offerUndo.current = null;
    }
  }, [doc]);
  const announced = useRef(false);
  useEffect(() => {
    if (!linked || announced.current) return;
    announced.current = true;
    navigate(pathname, { replace: true });
    if (designer.canUndo && !onLoom)
      offerUndo.current = {
        id: toast(`Opened “${doc.title}”`, {
          description: "Undo brings your previous band back.",
          action: { label: "Undo", onClick: undo },
        }),
        doc,
      };
  }, [linked, navigate, pathname, onLoom, designer.canUndo, doc, undo]);

  useEffect(() => {
    if (onLoom) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement;
      // Text boxes keep their own undo
      if (target.closest("input:not([type=checkbox]), textarea")) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) undo();
      else if ((key === "z" && e.shiftKey) || key === "y") redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, onLoom]);

  const latestDoc = useRef(doc);
  latestDoc.current = doc;
  const replaceDoc = useCallback(
    (next: (doc: BandDoc) => BandDoc, message: string) => {
      const made = next(latestDoc.current);
      replace(() => made);
      const first = summarize(made).colors[0]?.color;
      if (first) setColor(first);
      setSection(firstPicked(made));
      setSelection(null);
      setOpened((n) => n + 1);
      document.getElementById("editor")?.scrollTo(0, 0);
      offerUndo.current = {
        id: toast.success(message, {
          action: { label: "Undo", onClick: undo },
        }),
        doc: null,
      };
    },
    [replace, undo],
  );

  /** A click on the woven band finds that thread in the draft. */
  const findThread = (thread: number) => {
    const warp = weave.warps[thread];
    if (!warp || activeTab !== "design") return;

    setFound({ doc, thread: warp.source });
  };
  // Stays the same between renders so the preview can skip redrawing
  const findLatest = useRef(findThread);
  findLatest.current = findThread;
  const onThread = useCallback(
    (thread: number) => findLatest.current(thread),
    [],
  );

  const save = () => {
    const blob = new Blob(
      [JSON.stringify(serializePattern(doc, colors), null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${doc.title || "inkle-pattern"}.json`;
    link.click();
    toast.success("Pattern file saved");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const open = async (file: File) => {
    try {
      const parsed = parsePattern(JSON.parse(await file.text()));
      replaceDoc(() => parsed.doc, `Opened “${parsed.doc.title || file.name}”`);
      for (const note of parsed.notes) toast.warning(note);
      // Bring in the file's own colors without losing yours
      const extra = parsed.colors?.filter((c) => c.isCustom) ?? [];
      setColors((mine) => [
        ...mine,
        ...extra.filter((c) => !mine.some((m) => m.name === c.name)),
      ]);
    } catch (error) {
      toast.error(
        error instanceof SyntaxError
          ? "That file is not a saved pattern"
          : (error as Error).message,
      );
    }
  };

  const exportPdf = async () => {
    try {
      // Loaded on demand: jsPDF is large and most visits never export
      const pdf = await import("@/lib/pdf-export");
      const { unprintable } = await pdf.exportPdf(doc);
      toast.success("PDF saved");
      if (unprintable)
        toast.warning(`The PDF font has no ${unprintable}, so it was left out`);
    } catch (error) {
      toast.error(`Could not make the PDF: ${(error as Error).message}`);
    }
  };

  const startNew = (mode: BandMode) => {
    replaceDoc(
      (d) => ({ ...blankDoc(mode), creator: d.creator }),
      mode === "krokbragd" ? "New krokbragd band" : "New band",
    );
    setTab("design");
  };
  const surprised = useRef<BandDoc["rows"]>(null);
  const tries = useRef(0);
  const surprise = () => {
    const owned = colors.filter((c) => c.owned);
    const rows = surpriseRows(owned.length > 1 ? owned : ALL_COLORS);
    const title = "Surprise band";
    // A surprise passed over for the next one is not worth keeping
    const passed = doc.title === title && doc.rows === surprised.current;
    surprised.current = rows;
    replace(
      (d) => ({ ...blankDoc("basic"), creator: d.creator, title, rows }),
      !passed,
    );
    setOpened((n) => n + 1);
    const first = rows[0].colors.find((c) => c !== null);
    if (first) setColor(first);
    setSelection(null);
    setTab("design");
    toast("A band from your yarn colors", {
      id: "surprise",
      action: {
        label: "Try another",
        onClick: (e) => {
          // Keeps the message, and its button, for the next try
          e.preventDefault();
          surpriseAgain.current();
        },
      },
      // A new length restarts the clock; the same one would let it run out
      duration: 10000 + (tries.current++ % 2),
    });
  };
  const surpriseAgain = useRef(surprise);
  surpriseAgain.current = surprise;

  const [tour, setTour] = useState<"offer" | "on" | "off">(() =>
    readStore("tour") ? "off" : "offer",
  );
  const startTour = () => {
    toast.dismiss();
    setTab("design");
    setFull(false);
    setTour("on");
    writeStore("tour", true);
  };
  const endTour = useCallback(() => {
    document.getElementById("editor")?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    setTour("off");
    writeStore("tour", true);
  }, []);

  const focusPick = useMemo(() => {
    const sections = doc.lengthwise?.sections;
    if (!sections || activeTab !== "pickup") return undefined;
    const before = sections
      .slice(0, section)
      .reduce((n, s) => n + s.picks * s.times, 0);
    return before + (sections[section]?.picks ?? 0) / 2;
  }, [doc.lengthwise, section, activeTab]);

  const editor = (
    <main
      id="editor"
      tabIndex={-1}
      className="relative h-full overflow-y-auto px-4 py-4 md:px-8 md:py-6"
    >
      <Tabs value={activeTab} onValueChange={setTab}>
        <TabsList id="tabs" className="mb-4 pointer-coarse:h-11!">
          <TabsTrigger value="design">Design</TabsTrigger>
          {pickup && <TabsTrigger value="pickup">Pick-up</TabsTrigger>}
          <TabsTrigger value="yarn">Yarn colors</TabsTrigger>
        </TabsList>
        <TabsContent tabIndex={-1} value="design">
          <DraftEditor
            designer={designer}
            summary={summary}
            tool={tool}
            setTool={setTool}
            color={color}
            setColor={setColor}
            highlight={
              (hovered === null ? null : weave.warps[hovered]?.source) ??
              (found?.doc === doc ? found.thread : null)
            }
            selection={selected}
            setSelection={setSelection}
            onYarn={openYarn}
          />
        </TabsContent>
        <TabsContent tabIndex={-1} value="pickup">
          <SectionsEditor
            designer={designer}
            weave={weave}
            selected={section}
            onSelect={setSection}
          />
        </TabsContent>
        <TabsContent tabIndex={-1} value="yarn">
          <ColorSettings
            colors={colors}
            handleToggleColor={(c) =>
              setColors((list) =>
                list.map((x) =>
                  x.name === c.name ? { ...x, owned: !x.owned } : x,
                ),
              )
            }
            handleToggleAll={() => {
              const owned = !colors.some((c) => c.owned);
              setColors((list) => list.map((c) => ({ ...c, owned })));
              toast(owned ? "All yarns checked" : "All yarns unchecked", {
                action: {
                  label: "Undo",
                  onClick: () => setColors(() => colors),
                },
              });
            }}
            handleAddColor={(name, hex) => {
              setColors((list) => [
                ...list.filter((c) => c.name !== name),
                { name, hex, owned: true, isCustom: true },
              ]);
              announce(`${name} added to your yarns`);
            }}
            handleDeleteColor={(c) => {
              if (!c.isCustom) return;
              setColors((list) => list.filter((x) => x !== c));
              edit((d) => replaceColor(d, c, null));
            }}
          />
        </TabsContent>
      </Tabs>
    </main>
  );
  const preview = (
    <PreviewPanel
      opened={opened}
      weave={shownWeave}
      title={doc.title}
      view={view}
      onView={onView}
      canTurn={wide}
      full={full}
      onFull={setFull}
      focusPick={focusPick}
      onHover={setHovered}
      onThread={onThread}
    />
  );

  return (
    <>
      <div className="flex h-dvh flex-col" inert={onLoom}>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <img src={logo} alt="" className="w-[30px] select-none" />
          <h1
            ref={heading}
            tabIndex={-1}
            className="outline-none truncate text-xl max-lg:sr-only"
          >
            Inkle Loom Pattern Designer
          </h1>
          <nav className="ml-auto flex items-center">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              aria-disabled={!designer.canUndo}
              onClick={undo}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              aria-disabled={!designer.canRedo}
              onClick={redo}
            >
              <Redo2 />
            </Button>
            <input
              type="file"
              ref={fileInput}
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) open(file);
                e.target.value = "";
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" id="new">
                  New <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-64"
                onCloseAutoFocus={(e) => {
                  // The word box takes the focus instead
                  if (toWord.current) e.preventDefault();
                  toWord.current = false;
                }}
              >
                <DropdownMenuItem onSelect={() => navigate("/patterns")}>
                  <LayoutGrid /> Start from a pattern
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => startNew("basic")}>
                  <FilePlus /> Blank band
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => startNew("krokbragd")}>
                  <FilePlus /> Blank krokbragd band
                </DropdownMenuItem>
                {PICKUP && (
                  <DropdownMenuItem
                    onSelect={() => {
                      replaceDoc(
                        (d) => letteringDoc(d.creator),
                        "New band for words",
                      );
                      setSection(1);
                      setTab("pickup");
                      toWord.current = true;
                    }}
                  >
                    <Type /> Band with a word
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={surprise}>
                  <Sparkles /> Surprise me
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
                  <FolderOpen /> Open a pattern file
                </DropdownMenuItem>
                {recent.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Your recent bands</DropdownMenuLabel>
                    {recent.map((band, i) => (
                      <DropdownMenuItem
                        key={i}
                        onSelect={() =>
                          replaceDoc(
                            () => band,
                            `Brought back “${band.title || "Band without a name"}”`,
                          )
                        }
                      >
                        <span
                          aria-hidden
                          className="flex size-4 shrink-0 overflow-hidden rounded-sm border border-gray-400"
                        >
                          {summarize(band)
                            .colors.slice(0, 4)
                            .map(({ color: c }) => (
                              <span
                                key={c.name + c.hex}
                                className="flex-1"
                                style={{ backgroundColor: c.hex }}
                              />
                            ))}
                        </span>
                        <span className="truncate">
                          {band.title || "Band without a name"}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button asChild variant="ghost" className="max-md:hidden">
              <Link to="/patterns">Patterns</Link>
            </Button>
            <HelpMenu onTour={startTour} />
            <Button
              id="watch"
              variant="outline"
              className="mx-2 max-sm:size-9 max-sm:p-0"
              title="Simulate on loom"
              onClick={watch}
            >
              <Play />
              <span className="max-sm:sr-only">Simulate on loom</span>
            </Button>
            <SaveDialog
              title={doc.title}
              creator={doc.creator}
              uncolored={summary.unset}
              onTitle={(title) => edit((d) => ({ ...d, title }), "title")}
              onCreator={(creator) =>
                edit((d) => ({ ...d, creator }), "creator")
              }
              onPdf={exportPdf}
              onFile={save}
            />
          </nav>
        </header>
        <SplitView
          sideBySide={view.orientation === "vertical"}
          initial={{ sideBySide: 38, stacked: 34 }}
          asideOnly={full}
          main={editor}
          aside={preview}
        />
        {tour === "offer" && !full && (
          <TourOffer onStart={startTour} onDismiss={endTour} />
        )}
        {tour === "on" && <Tour onDone={endTour} />}
      </div>
      {onLoom && (
        <LoomView
          weave={weave}
          title={doc.title}
          onClose={() => {
            if (from === "designer") navigate(-1);
            else navigate("/", { replace: true });
          }}
        />
      )}
    </>
  );
}

export default App;
