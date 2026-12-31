// Browse: many things at once, to pick from. Pulling down fetches new ones on top; the end of
// the table fetches more under it.
import type { Item } from "@cascade/shared/api";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { late } from "@/lib/client/again";
import type { Filter } from "@/lib/client/app";
import { open, useApp, useStore, useView } from "@/lib/client/go";
import { COLOUR, type Laid } from "@/lib/client/masonry";
import { useLive } from "@/lib/client/live";
import { Chips, Icon, MiniRiver, Passing, Pause, Play, Round } from "./paper";
import type { Library } from "./library";
import { usePull } from "./pull";
import { openItem } from "./reader-open";
import { isWide, Table } from "./table";

const Nothing = late(() => import("./block"), "Nothing");
const LibraryHead = late(() => import("./library"), "LibraryHead");
const NONE: Library = { entries: [], busy: false, more: () => {} };
const FILTERS = [
  ["all", "All"],
  ["wiki", "Wikipedia"],
  ["scp", "SCP"],
  ["tale", "Tales"],
  ["feed", "Feeds"],
] as const;
function HeadButtons() {
  const app = useApp();
  return (
    <div className="head-buttons">
      <Round label="Search" bg="var(--sheet)" onClick={() => open(app, "search")}>
        <Icon name="search" />
      </Round>
      <Round label="Settings" bg="var(--sheet)" onClick={() => open(app, "settings")}>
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
  // With nothing switched on, the shell asks for that instead.
  const chosen = useStore((s) => s.sources.length > 0);
  const top = useTop(scroller, items);
  const table = useMemo(
    () => onTable(items, filter, part, cls).filter((i) => i.dealt <= top),
    [items, filter, part, cls, top],
  );
  // What the library has beside the table; under SCP alone.
  const [found, setLibrary] = useState<Library>(NONE);
  const library = filter === "scp" ? found : NONE;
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
  return (
    <div className="page" ref={scroller} data-pulling={pull.active || undefined}>
      <header className="head">
        <h1>Browse</h1>
        <HeadButtons />
      </header>
      <div className="stick">
        <Chips label="Show" items={FILTERS} on={filter} pick={pick} />
      </div>
      {filter === "scp" && (
        <Suspense>
          <LibraryHead part={part} cls={cls} tell={setLibrary} />
        </Suspense>
      )}
      <div className="under" data-lane={dealing || late || undefined}>
        <div className="lane">
          {(dealing || late) && (
            <Passing width={typeof innerWidth === "number" ? innerWidth : 390} />
          )}
        </div>
        {pull.water}
        <div className="under-table" ref={pull.moved}>
          {filter === "all" && !late && chosen && <CarryOn />}
          <Table
            key={filter === "scp" ? `scp-${part}-${cls}` : filter}
            cards={cards}
            scroller={scroller}
            dealing={dealing}
            bones={late ? (isWide() ? 10 : 6) : 0}
          />
          {!wanting && !cards.length && first === null && chosen && (
            <Suspense>
              <Nothing signal={signal} filter={filter} />
            </Suspense>
          )}
          <div ref={end} className="end" />
          {cards.length > 0 && filter !== "scp" && signal && (
            <p className="end-more">
              <button
                type="button"
                className="act"
                data-waits={dealing || undefined}
                aria-busy={dealing || undefined}
                onClick={() => void (dealing || app.deal({ count: 12, below: true }))}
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
  const row = useRef<HTMLElement>(null);
  const latest = list[0]?.key;
  // What was read last stands first, in sight, wherever the row had been left.
  useLayoutEffect(() => void row.current?.scrollTo(0, 0), [latest]);
  if (!list.length) return null;
  return (
    <section
      ref={row}
      className="carry"
      aria-label="Carry on"
      data-one={list.length === 1 || undefined}
    >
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
            data-number={e.number}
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
