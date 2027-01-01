import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ALL_COLORS, findPreset, presetPatterns } from "@/assets/presets";
import { parsePattern, presetToDoc, serializePattern } from "@/lib/document";
import { redrawParts } from "@/lib/lettering";
import { readStore, writeStore } from "@/lib/storage";
import { reconcile } from "@/lib/weave";
import type { BandDoc, Color } from "@/types/inkle";

const MAX_HISTORY = 100;

type State = {
  doc: BandDoc;
  past: BandDoc[];
  future: BandDoc[];
  /** Edits sharing a key become one undo step: a paint stroke, typing a title. */
  key: string | null;
};

type Action =
  | { type: "edit"; change: (doc: BandDoc) => BandDoc; key?: string }
  | { type: "undo" }
  | { type: "redo" };

function reducer(state: State, action: Action): State {
  const { doc, past, future } = state;
  if (action.type === "undo") {
    const prev = past.at(-1);
    if (!prev) return state;
    return {
      doc: prev,
      past: past.slice(0, -1),
      future: [doc, ...future],
      key: null,
    };
  }
  if (action.type === "redo") {
    if (!future.length) return state;
    return {
      doc: future[0],
      past: [...past, doc],
      future: future.slice(1),
      key: null,
    };
  }
  const next = redrawParts(reconcile(action.change(doc), doc), doc);
  if (next === doc) return state;
  const merge = action.key !== undefined && action.key === state.key;
  return {
    doc: next,
    past: merge ? past : [...past, doc].slice(-MAX_HISTORY),
    future: [],
    key: action.key ?? null,
  };
}

const linkedPreset = () => {
  const slug = new URLSearchParams(window.location.search).get("pattern");
  return slug ? findPreset(slug) : undefined;
};

/** Nothing to lose: a blank band, or a gallery pattern as it came. */
function isUntouched(doc: BandDoc): boolean {
  if (doc.rows.every((r) => r.colors.every((c) => !c))) return true;
  const preset = presetPatterns.find((p) => p.name === doc.title);
  if (!preset) return false;
  const content = ({ creator: _, ...rest }: BandDoc) => JSON.stringify(rest);
  return content(presetToDoc(preset)) === content(doc);
}

const MAX_RECENT = 10;

const storedRecent = (): unknown[] => {
  const list = readStore<unknown>("recent") ?? [readStore("previous")];
  return Array.isArray(list) ? list.filter(Boolean) : [];
};

/** Keep a band that is about to be replaced, so it can be brought back. */
function keepRecent(doc: BandDoc) {
  if (isUntouched(doc)) return;
  const entry = serializePattern(doc, []);
  const content = (v: unknown) =>
    JSON.stringify({ ...(v as object), savedAt: null });
  writeStore(
    "recent",
    [
      entry,
      ...storedRecent().filter((v) => content(v) !== content(entry)),
    ].slice(0, MAX_RECENT),
  );
}

/** A band to bring back, and how it is stored, which tells it from the rest. */
type Recent = { doc: BandDoc; key: string };

const readRecent = (): Recent[] =>
  storedRecent().flatMap((v) => {
    try {
      return [{ doc: parsePattern(v).doc, key: JSON.stringify(v) }];
    } catch {
      return [];
    }
  });

function initialState(): State {
  let saved: BandDoc | null = null;
  const stored = readStore<unknown>("doc");
  if (stored)
    try {
      saved = parsePattern(stored).doc;
    } catch {
      // Keep what this version cannot read rather than saving over it
      writeStore("unreadable", stored);
    }
  const linked = linkedPreset();
  if (linked) {
    if (saved) keepRecent(saved);
    return {
      doc: presetToDoc(linked, saved?.creator),
      past: saved ? [saved] : [],
      future: [],
      key: null,
    };
  }
  const fallback =
    presetPatterns.find((p) => p.name === "Adjacent Flowers") ??
    presetPatterns[0];
  return {
    doc: saved ?? presetToDoc(fallback),
    past: [],
    future: [],
    key: null,
  };
}

function initialColors(): Color[] {
  try {
    const mine =
      parsePattern({
        version: "1.2",
        band: [{ colors: [null] }],
        colors: readStore<unknown>("colors"),
      }).colors ?? [];
    return [
      ...mine,
      ...ALL_COLORS.filter((c) => !mine.some((m) => m.name === c.name)),
    ];
  } catch {
    return ALL_COLORS;
  }
}

export function useDesigner() {
  const [state, dispatch] = useReducer(reducer, null, initialState);
  const [colors, setColors] = useState(initialColors);
  const { doc } = state;

  const edit = useCallback(
    (change: (doc: BandDoc) => BandDoc, key?: string) =>
      dispatch({ type: "edit", change, key }),
    [],
  );
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);

  // Save shortly after a change, and at once when leaving. A tab with nothing
  // new must not save: it would overwrite newer work from another tab.
  const current = useRef(doc);
  current.current = doc;
  const [opened] = useState(() => (linkedPreset() ? null : doc));
  const saved = useRef<BandDoc | null>(opened);
  const save = useCallback(() => {
    if (saved.current === current.current) return;
    saved.current = current.current;
    writeStore("doc", serializePattern(current.current, []));
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each change
  useEffect(() => {
    const timer = setTimeout(save, 300);
    return () => clearTimeout(timer);
  }, [doc, save]);
  useEffect(() => {
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  const savedColors = useRef(colors);
  useEffect(() => {
    if (savedColors.current === colors) return;
    savedColors.current = colors;
    writeStore("colors", colors);
  }, [colors]);

  const [recent, setRecent] = useState(readRecent);
  /** Swap in a whole other band, keeping the old one within reach. */
  const replace = useCallback(
    (next: (doc: BandDoc) => BandDoc, keep = true) => {
      if (keep) keepRecent(current.current);
      setRecent(readRecent());
      edit(next);
    },
    [edit],
  );

  /** Drop a recent band for good. Returns a way to put it back. */
  const forget = useCallback(({ key }: Recent) => {
    const list = storedRecent();
    const at = list.findIndex((v) => JSON.stringify(v) === key);
    if (at >= 0) writeStore("recent", list.toSpliced(at, 1));
    setRecent(readRecent());
    return () => {
      if (at < 0) return;
      const now = storedRecent();
      if (now.some((v) => JSON.stringify(v) === key)) return;
      writeStore(
        "recent",
        now.toSpliced(at, 0, JSON.parse(key)).slice(0, MAX_RECENT),
      );
      setRecent(readRecent());
    };
  }, []);

  return {
    doc,
    edit,
    replace,
    recent,
    forget,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    colors,
    setColors,
  };
}

export type Designer = ReturnType<typeof useDesigner>;
