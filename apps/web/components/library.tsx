// SCP in Browse: its kinds and classes, and what the library has of them, under what is on the table.
import type { CatalogueCounts, CatalogueEntry } from "@cascade/shared/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { note, recall } from "@/lib/client/device";
import { useApp, useView } from "@/lib/client/go";
import { Chips } from "./paper";

export interface Library {
  entries: CatalogueEntry[];
  busy: boolean;
  more: () => void;
}
const PARTS = [
  ["scp", "Pages"],
  ["tale", "Tales"],
  ["group", "Groups"],
] as const;
const MAIN_CLASSES = [
  "Safe",
  "Euclid",
  "Keter",
  "Thaumiel",
  "Neutralized",
  "Explained",
  "Esoteric",
  "Pending",
];

export function LibraryHead({
  part,
  cls,
  tell,
}: {
  part: (typeof PARTS)[number][0];
  cls: string | null;
  /** What there is under the table is drawn there. */
  tell: (library: Library) => void;
}) {
  const app = useApp();
  const counts = useCounts();
  const { entries, busy, more } = useLibrary(part, cls);
  useEffect(() => tell({ entries, busy, more }), [tell, entries, busy, more]);
  const classes = MAIN_CLASSES.filter((c) => counts?.scp?.classes[c]);
  return (
    <div className="second">
      <div className="segments" role="group" aria-label="Kind">
        {PARTS.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={part === id}
            onClick={() => app.view.set({ part: id, cls: null })}
          >
            {text} <span>{counts?.[id]?.all.toLocaleString("en-US") ?? ""}</span>
          </button>
        ))}
      </div>
      {part === "scp" && (
        <Chips
          label="Class"
          items={[["", "Any class"] as const, ...classes.map((c) => [c, c] as const)]}
          on={cls ?? ""}
          pick={(c) => app.view.set({ cls: c || null })}
        />
      )}
    </div>
  );
}

function useCounts(): CatalogueCounts | null {
  const app = useApp();
  const signal = useView((v) => v.signal);
  const wanted = useView((v) => v.filter === "scp");
  const [counts, setCounts] = useState<CatalogueCounts | null>(null);
  useEffect(() => setCounts((c) => c ?? recall<CatalogueCounts | null>("counts", null)), []);
  useEffect(() => {
    if (!wanted || !signal) return;
    app.backend.call<{ counts: CatalogueCounts }>("GET", "/catalogue/counts").then(
      ({ counts }) => {
        setCounts(counts);
        if (!app.backend.demo) note("counts", counts);
      },
      () => {},
    );
  }, [app, wanted, signal]);
  return counts;
}

/** What the library has of one kind, by title, a page at a time. */
function useLibrary(
  kind: string | null,
  cls: string | null,
): { entries: CatalogueEntry[]; busy: boolean; more: () => void } {
  const app = useApp();
  const signal = useView((v) => v.signal);
  const [state, setState] = useState<{ of: string; entries: CatalogueEntry[]; over: boolean }>({
    of: "",
    entries: [],
    over: true,
  });
  const [busy, setBusy] = useState(false);
  const under = useRef(false);
  const of = kind ? `${kind}|${cls ?? ""}` : "";
  const fetchMore = useCallback(
    async (last: CatalogueEntry | undefined, before: CatalogueEntry[]) => {
      if (under.current || !kind) return;
      under.current = true;
      setBusy(true);
      try {
        const q = new URLSearchParams({
          kind,
          limit: "40",
          ...(cls ? { class: cls } : {}),
          ...(last ? { after_title: last.title, after_key: last.key } : {}),
        });
        const { entries } = await app.backend.call<{ entries: CatalogueEntry[] }>(
          "GET",
          `/catalogue?${q}`,
        );
        const fresh = entries.filter((e) => e.state !== "finished" && e.state !== "removed");
        setState({ of, entries: [...before, ...fresh], over: entries.length < 40 });
      } catch {
        setState((s) => ({ ...s, over: true }));
      } finally {
        under.current = false;
        setBusy(false);
      }
    },
    [app, kind, cls, of],
  );
  useEffect(() => {
    if (!of) return;
    setState({ of, entries: [], over: false });
    if (signal) void fetchMore(undefined, []);
  }, [of, signal, fetchMore]);
  const now = state.of === of ? state : { of, entries: NONE, over: true };
  const more = useCallback(() => {
    if (!state.over && state.of === of && signal && state.entries.length)
      void fetchMore(state.entries.at(-1), state.entries);
  }, [state, of, signal, fetchMore]);
  return { entries: now.entries, busy, more };
}
const NONE: CatalogueEntry[] = [];
