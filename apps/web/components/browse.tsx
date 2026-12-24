// Browse: many things at once, to pick from. Pulling down fetches new ones on top; the end of
// the table fetches more under it.
import type { CatalogueCounts, CatalogueEntry, Item } from "@cascade/shared/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Filter } from "@/lib/client/app";
import { note, recall } from "@/lib/client/device";
import { open, useApp, useStore, useView } from "@/lib/client/go";
import { COLOUR, type Laid } from "@/lib/client/masonry";
import { useLive } from "@/lib/client/live";
import { Boat, Chips, Icon, MiniRiver, Passing, Pause, Play, Round, Water } from "./paper";
import { usePull } from "./pull";
import { openItem } from "./reader-open";
import { isWide, Table } from "./table";

const FILTERS = [
  ["all", "All"],
  ["wiki", "Wikipedia"],
  ["scp", "SCP"],
  ["tale", "Tales"],
  ["feed", "Feeds"],
] as const;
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

function HeadButtons() {
  const app = useApp();
  return (
    <div className="head-buttons">
      <Round label="Search" bg="var(--sheet)" onClick={() => open(app, "search")}>
        <Icon name="search" />
      </Round>
      <Round label="Sources and settings" bg="var(--sheet)" onClick={() => open(app, "sources")}>
        <Icon name="gear" />
      </Round>
    </div>
  );
}

const onTable = (
  items: ReadonlyMap<string, Item>,
  filter: Filter,
  part: string,
  cls: string | null,
): Item[] =>
  [...items.values()]
    .filter(
      (i) =>
        i.state === "table" &&
        (filter === "all" ||
          (filter === "scp"
            ? i.kind === part && (!cls || i.class === cls)
            : filter === "tale"
              ? i.kind === "tale" || i.kind === "group"
              : i.kind === filter)),
    )
    .sort((a, b) => b.dealt - a.dealt);

export function Browse() {
  const app = useApp();
  const scroller = useRef<HTMLDivElement>(null);
  const filter = useView((v) => v.filter);
  const part = useView((v) => v.part);
  const cls = useView((v) => v.cls);
  const dealing = useView((v) => v.dealing);
  const signal = useView((v) => v.signal);
  const first = useView((v) => v.first);
  const items = useStore((s) => s.items);
  const loaded = useStore((s) => s.loaded);
  const filled = useStore((s) => s.filled);
  const counts = useCounts();
  const top = useTop(scroller, items);
  const table = useMemo(
    () => onTable(items, filter, part, cls).filter((i) => i.dealt <= top),
    [items, filter, part, cls, top],
  );
  const library = useLibrary(filter === "scp" ? part : null, cls);
  const cards = useMemo<Laid[]>(() => {
    const laid: Laid[] = table.map((item) => ({ key: item.id, item }));
    for (const entry of library.entries)
      if (!entry.item_id || !items.has(entry.item_id)) laid.push({ key: entry.key, entry });
    return laid;
  }, [table, library.entries, items]);
  const pull = usePull(scroller, () => app.deal({ count: 12 }));

  // Waited for longer than a blink: blank sheets, and the boat.
  const wanting = !cards.length && (!loaded || !filled || dealing || library.busy);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!wanting) return setLate(false);
    const id = setTimeout(() => setLate(true), 120);
    return () => clearTimeout(id);
  }, [wanting]);

  // The end of the table: more is put under it, while whoever scrolls is still on the way.
  const end = useRef<HTMLDivElement>(null);
  const more = library.more;
  useEffect(() => {
    const el = end.current;
    if (!el || !cards.length) return;
    const box = scroller.current;
    let near = false;
    let asked = 0;
    // On a wide screen the end can be near from the start: it is asked for once somebody moves on.
    const ask = () => {
      if (!near || app.view.value.tab !== "browse") return;
      if (filter === "scp") return more();
      if (!box || box.scrollTop < Math.min(200, (box.scrollHeight - box.clientHeight) / 2)) return;
      if (box.scrollTop <= 0 || !app.view.value.signal || app.view.value.dealing) return;
      // When nothing came, the next movement of the finger is no reason to ask again.
      if (Date.now() - asked < 20_000) return;
      asked = Date.now();
      void app.deal({ count: 12, below: true, quiet: true });
    };
    const watch = new IntersectionObserver(
      ([entry]) => {
        near = entry?.isIntersecting ?? false;
        ask();
      },
      { root: box, rootMargin: "600px" },
    );
    watch.observe(el);
    box?.addEventListener("scroll", ask, { passive: true });
    return () => {
      watch.disconnect();
      box?.removeEventListener("scroll", ask);
    };
  }, [app, cards.length, filter, more]);

  const pick = (id: Filter) => {
    app.view.set({ filter: id, cls: null, part: "scp" });
    const el = scroller.current;
    if (el && el.scrollTop > 60) el.scrollTo({ top: 60 });
  };
  const classes = MAIN_CLASSES.filter((c) => counts?.scp?.classes[c]);
  return (
    <div className="page" ref={scroller} data-pulling={pull.active || undefined}>
      <header className="head">
        <h1>{filter === "scp" ? "SCP" : "Browse"}</h1>
        <HeadButtons />
      </header>
      <div className="stick">
        {filter === "scp" ? (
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
        ) : (
          <Chips label="Show" items={FILTERS} on={filter} pick={pick} />
        )}
      </div>
      {filter === "scp" && (
        <div className="second">
          {part === "scp" ? (
            <Chips
              label="Class"
              items={[["", "Any class"] as const, ...classes.map((c) => [c, c] as const)]}
              on={cls ?? ""}
              pick={(c) => app.view.set({ cls: c || null })}
            >
              <button type="button" className="chip" onClick={() => pick("all")}>
                All sources
              </button>
            </Chips>
          ) : (
            <div className="chips">
              <button type="button" className="chip" onClick={() => pick("all")}>
                All sources
              </button>
            </div>
          )}
        </div>
      )}
      <div className="under" data-lane={dealing || late || undefined}>
        <div className="lane">
          {(dealing || late) && (
            <Passing width={typeof innerWidth === "number" ? innerWidth : 390} />
          )}
        </div>
        {pull.water}
        <div className="under-table" ref={pull.moved}>
          {filter === "all" && !late && <CarryOn />}
          <Table
            key={filter === "scp" ? `scp-${part}-${cls}` : filter}
            cards={cards}
            scroller={scroller}
            dealing={dealing}
            bones={late ? (isWide() ? 10 : 6) : 0}
          />
          {!wanting && !cards.length && first === null && (
            <Nothing signal={signal} filter={filter} />
          )}
          <div ref={end} className="end" />
          {cards.length > 0 && !dealing && filter !== "scp" && signal && (
            <p className="end-more">
              <button
                type="button"
                className="act"
                onClick={() => void app.deal({ count: 12, below: true })}
              >
                Fetch more now
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * New things land on top, and never under the thumb of whoever has scrolled down: until they
 * come back up, only what was there is shown. The highest place on the table that is.
 */
function useTop(
  scroller: React.RefObject<HTMLElement | null>,
  items: ReadonlyMap<string, Item>,
): number {
  const [top, setTop] = useState(Infinity);
  const now = useRef(items);
  useEffect(() => {
    now.current = items;
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let down = false;
    const moved = () => {
      const is = el.scrollTop > (down ? 40 : 240);
      if (is === down) return;
      down = is;
      setTop(
        is
          ? Math.max(
              0,
              ...[...now.current.values()].filter((i) => i.state === "table").map((i) => i.dealt),
            )
          : Infinity,
      );
    };
    el.addEventListener("scroll", moved, { passive: true });
    return () => el.removeEventListener("scroll", moved);
  }, [scroller]);
  return top;
}

function Nothing({ signal, filter }: { signal: boolean; filter: Filter }) {
  const app = useApp();
  return (
    <Block
      colour="peri"
      title="You have seen it all"
      text={
        signal
          ? "New things are cut every hour. This is what is left of today."
          : `Nothing ${filter === "all" ? "" : "of this kind "}is left on this device. More comes when there is signal.`
      }
      act="Fetch more now"
      onAct={() => void app.deal({ count: 20 })}
    >
      <Boat scale={1.1} style={{ position: "absolute", left: "calc(50% + 35px)", top: 18 }} />
    </Block>
  );
}

/** A piece of paper that says what is wrong, or missing, and what can be done. */
export function Block({
  colour,
  title,
  text,
  act,
  onAct,
  children,
}: {
  colour: string;
  title: string;
  text: string;
  act?: string;
  onAct?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      className="block"
      style={{ background: `color-mix(in srgb, var(--${colour}) 40%, var(--ground))` }}
    >
      {children}
      <BlockWater colour={colour} />
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        {act && (
          <button type="button" className="act" onClick={onAct}>
            {act}
          </button>
        )}
      </div>
    </section>
  );
}
const BlockWater = ({ colour }: { colour: string }) => (
  <Water
    period={195}
    amplitude={8}
    height={60}
    width={900}
    seconds={9}
    top={58}
    fill={`var(--${colour})`}
    style={{ clipPath: "inset(0 0 26px 0)" }}
  />
);

// ── carry on ───────────────────────────────────────────────────────────────
/** What was begun: an episode, and stories, the latest first. */
function CarryOn() {
  const app = useApp();
  const items = useStore((s) => s.items);
  const listens = useStore((s) => s.listens);
  const episodes = useStore((s) => s.episodes);
  const playing = useLive(app.player.live, (p) => p.playing);
  const now = useLive(app.player.live, (p) => p.episode?.number ?? null);
  const list = useMemo(() => {
    const out: { key: string; at: number; item?: Item; number?: number }[] = [];
    // The last episode; the others that were begun say so under Listen.
    const [latest] = [...listens.values()]
      .filter((l) => !l.heard && l.second > 20 && episodes.has(l.number))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    if (latest)
      out.push({ key: `e${latest.number}`, at: Date.parse(latest.at), number: latest.number });
    for (const i of items.values())
      if (i.state === "open") out.push({ key: i.id, at: Date.parse(i.at), item: i });
    return out.sort((a, b) => b.at - a.at).slice(0, 12);
  }, [items, listens, episodes]);
  if (!list.length) return null;
  return (
    <section className="carry" aria-label="Carry on" data-one={list.length === 1 || undefined}>
      {list.map(({ key, item, number }) => {
        if (item)
          return (
            <article
              key={key}
              className="carry-card"
              data-item={item.id}
              data-colour={COLOUR[item.kind]}
              style={{ background: `var(--${COLOUR[item.kind]})` }}
              onContextMenu={(e) => {
                e.preventDefault();
                app.view.set({ menu: { item: item.id } });
              }}
            >
              <button
                type="button"
                onClick={(e) => openItem(app, item.id, e.currentTarget.parentElement)}
              >
                <span className="carry-round">
                  <Icon name="back" size={22} width={2.2} />
                </span>
                <span className="carry-text">
                  <strong>{item.title}</strong>
                  <span>
                    <MiniRiver
                      width={128}
                      done={item.place}
                      label={`${Math.round(item.place * 100)} percent read`}
                    />
                    {Math.max(1, Math.ceil(item.minutes * (1 - item.place)))} min left
                  </span>
                </span>
              </button>
              <Round
                label={`What to do with ${item.title}`}
                size={44}
                onClick={() => app.view.set({ menu: { item: item.id } })}
              >
                <Icon name="list" size={20} />
              </Round>
            </article>
          );
        const l = listens.get(number as number);
        const e = episodes.get(number as number);
        if (!l || !e) return null;
        const whole = l.duration ?? (e.minutes ?? 60) * 60;
        return (
          <article
            key={key}
            className="carry-card"
            data-episode
            style={{ background: "var(--but)" }}
          >
            <Round
              label={playing && now === e.number ? `Pause ${e.title}` : `Resume ${e.title}`}
              size={52}
              bg="var(--ink)"
              fg="var(--but)"
              onClick={() =>
                playing && now === e.number ? app.player.pause() : void app.listenTo(e.number)
              }
            >
              {playing && now === e.number ? <Pause size={24} /> : <Play size={24} />}
            </Round>
            <button
              type="button"
              className="carry-text"
              onClick={() => {
                void app.listenTo(e.number, false);
                open(app, "player");
              }}
            >
              <strong>{e.title}</strong>
              <span>
                <MiniRiver
                  width={128}
                  done={l.second / whole}
                  label={`${Math.round((l.second / whole) * 100)} percent heard`}
                />
                {Math.max(1, Math.round((whole - l.second) / 60))} min left
              </span>
            </button>
          </article>
        );
      })}
    </section>
  );
}

// ── the library, under the table ───────────────────────────────────────────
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
