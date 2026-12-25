// Search: the whole library and every episode when there is signal, and this device when
// there is none.
import type { CatalogueEntry, Item, Titles } from "@cascade/shared/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { close, open, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { COLOUR } from "@/lib/client/masonry";
import { place } from "@/lib/client/place";
import { Chips, Icon, Passing, Round } from "./paper";
import { openEntry, openItem } from "./reader-open";
import { usePanel } from "./panel";

type Which = "all" | "unread" | "here" | "read";
interface Found {
  key: string;
  title: string;
  says: string;
  colour: string;
  item?: Item;
  entry?: CatalogueEntry;
  episode?: number;
  here: boolean;
  read: boolean;
  removed: boolean;
}
const WHAT = {
  scp: "SCP page",
  tale: "SCP tale",
  group: "SCP group piece",
  wiki: "Wikipedia",
} as const;
const day = (at: string | null) =>
  at && at !== "-infinity"
    ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "";

export function Search() {
  const app = useApp();
  const panel = usePanel("search");
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [which, setWhich] = useState<Which>("all");
  const [library, setLibrary] = useState<{ q: string; entries: CatalogueEntry[] }>({
    q: "",
    entries: [],
  });
  const [titles, setTitles] = useState<Titles | null>(null);
  const [busy, setBusy] = useState(false);
  const [getting, setGetting] = useState<ReadonlySet<string>>(new Set());
  const signal = useView((v) => v.signal);
  const items = useStore((s) => s.items);
  const texts = useStore((s) => s.texts);
  const episodes = useStore((s) => s.episodes);
  const shelf = useLive(app.shelf.live, (s) => s.all);
  const words = q.trim();

  useEffect(() => {
    const id = setTimeout(() => input.current?.focus({ preventScroll: true }), 380);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => void app.store.titles().then(setTitles), [app]);
  useEffect(() => {
    if (words.length < 2 || !signal) return;
    let live = true;
    const wait = setTimeout(() => {
      const slow = setTimeout(() => live && setBusy(true), 120);
      app.backend
        .call<{ entries: CatalogueEntry[] }>(
          "GET",
          `/catalogue?limit=60&q=${encodeURIComponent(words)}`,
        )
        .then(
          ({ entries }) => live && setLibrary({ q: words, entries }),
          () => {},
        )
        .finally(() => {
          clearTimeout(slow);
          if (live) setBusy(false);
        });
    }, 220);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [app, words, signal]);

  const found = useMemo<Found[]>(() => {
    if (words.length < 2) return [];
    const has = (text: string | null | undefined) =>
      text?.toLowerCase().includes(words.toLowerCase()) ?? false;
    const out: Found[] = [];
    const seen = new Set<string>();
    const add = (f: Found, id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push(f);
    };
    const fromItem = (i: Item): Found => ({
      key: i.id,
      title: i.title,
      colour: COLOUR[i.kind],
      item: i,
      here: texts.has(i.id),
      read: i.state === "finished",
      removed: i.state === "removed",
      says: `${i.label}, ${i.state === "finished" ? `read ${day(i.finished_at)}` : i.state === "removed" ? `removed ${day(i.at)}` : `${i.minutes} min`}`,
    });
    // What the owner has touched first, then the library, then the archive.
    for (const i of items.values()) if (has(i.title) || has(i.author)) add(fromItem(i), i.id);
    for (const e of library.q === words || words.startsWith(library.q) ? library.entries : []) {
      const mine = e.item_id ? items.get(e.item_id) : undefined;
      if (mine) add(fromItem(mine), mine.id);
      else
        add(
          {
            key: e.key,
            title: e.title,
            colour: COLOUR[e.kind],
            entry: e,
            here: false,
            read: e.state === "finished",
            removed: e.state === "removed",
            says: [
              `${WHAT[e.kind]}${e.author && e.kind !== "scp" ? ` by ${e.author}` : ""}`,
              e.class,
              e.state === "finished"
                ? `read ${day(e.finished_at)}`
                : e.state === "removed"
                  ? `removed ${day(e.at)}`
                  : e.minutes
                    ? `${e.minutes} min`
                    : null,
            ]
              .filter(Boolean)
              .join(", "),
          },
          e.item_id ?? e.key,
        );
    }
    if (!signal)
      for (const [key, title, author, cls] of titles?.titles ?? []) {
        if (out.length > 80) break;
        if (has(title) || has(author))
          add(
            {
              key,
              title,
              colour: "rose",
              here: false,
              read: false,
              removed: false,
              says: `${["SCP", cls, author && `by ${author}`].filter(Boolean).join(", ")}, not on this ${place()}`,
            },
            title,
          );
      }
    for (const e of episodes.values()) {
      if (
        !has(e.title) &&
        !(/^\d+$/.test(words) && String(e.number) === words) &&
        !(words.length > 3 && has(e.summary))
      )
        continue;
      const step = shelf.get(e.number)?.step;
      const listen = app.store.snapshot.listens.get(e.number);
      add(
        {
          key: `e${e.number}`,
          title: e.title,
          colour: "but",
          episode: e.number,
          here: step === "here",
          read: listen?.heard ?? false,
          removed: false,
          says: `This American Life ${e.number}${listen?.heard ? ", heard" : e.minutes ? `, ${e.minutes} min` : ""}`,
        },
        `e${e.number}`,
      );
    }
    return out
      .filter((f) =>
        which === "all" ? true : which === "unread" ? !f.read : which === "here" ? f.here : f.read,
      )
      .slice(0, 120);
  }, [words, items, library, texts, episodes, titles, signal, which, shelf, app]);

  const get = async (f: Found) => {
    if (f.episode) return app.shelf.get(f.episode);
    if (!f.entry) return;
    setGetting((s) => new Set(s).add(f.key));
    try {
      await app.fetchEntry(f.entry.key);
      app.say("Here, and on the table");
    } catch (error) {
      app.say((error as Error).message);
    } finally {
      setGetting((s) => {
        const next = new Set(s);
        next.delete(f.key);
        return next;
      });
    }
  };
  const choose = (f: Found, el: Element) => {
    if (f.episode) {
      void app.listenTo(f.episode, false);
      open(app, "player");
    } else if (f.item) openItem(app, f.item.id, el);
    else if (f.entry) openEntry(app, f.entry, el);
    else app.say(`Not on this ${place()}. It opens when there is signal.`);
  };
  return (
    <div className="panel" ref={panel} role="dialog" aria-modal="true" aria-label="Search">
      <div className="page">
        <header className="head">
          <h1>Search</h1>
          <div className="head-buttons">
            <Round label="Close" bg="var(--sheet)" onClick={close}>
              <Icon name="x" />
            </Round>
          </div>
        </header>
        <div className="stick tall">
          <label className="field">
            <Icon name="search" size={20} />
            <input
              ref={input}
              type="search"
              aria-label="Search everything"
              placeholder="Search everything"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
            />
          </label>
          <Chips<Which>
            label="Which"
            items={[
              ["all", "All"],
              ["unread", "Not read"],
              ["here", `On this ${place()}`],
              ["read", "Read"],
            ]}
            on={which}
            pick={setWhich}
          />
        </div>
        {busy && !found.length && (
          <Passing width={typeof innerWidth === "number" ? innerWidth : 390} />
        )}
        <ul className="rows">
          {found.map((f) => (
            <li key={f.key} style={{ background: `var(--${f.colour})` }}>
              <button
                type="button"
                className="row-open"
                onClick={(e) => choose(f, e.currentTarget.parentElement as Element)}
              >
                <strong>{f.title}</strong>
                <span>{f.says}</span>
              </button>
              {f.removed && (f.item || f.entry?.item_id) ? (
                <button
                  type="button"
                  className="row-act"
                  onClick={() => (f.item ? app.putBack(f.item.id) : void get(f))}
                >
                  Put back
                </button>
              ) : f.read ? (
                <span className="row-says">{f.episode ? "Heard" : "Read"}</span>
              ) : f.item ? (
                f.item.state === "later" ? (
                  <span className="row-says">Later</span>
                ) : (
                  <Round label={`Save ${f.title}`} onClick={() => app.later((f.item as Item).id)}>
                    <Icon name="save" />
                  </Round>
                )
              ) : f.here ? null : f.entry || f.episode ? (
                getting.has(f.key) ? (
                  <span className="row-says">Coming</span>
                ) : f.entry?.kind === "tale" && f.entry.minutes && app.backend.demo ? (
                  <Round label={`Save ${f.title}`} onClick={() => void get(f)}>
                    <Icon name="save" />
                  </Round>
                ) : (
                  <Round label={`Get ${f.title} for offline`} onClick={() => void get(f)}>
                    <Icon name="dl" />
                  </Round>
                )
              ) : null}
            </li>
          ))}
        </ul>
        {words.length >= 2 && !busy && !found.length && (library.q === words || !signal) && (
          <p className="hint">Nothing is called that.</p>
        )}
        <p className="hint">
          {signal
            ? `Searches the whole SCP library and every episode, not only what is on the table. With no signal it searches this ${place()}.`
            : `No signal: this searches what is on this ${place()}, and the names of the whole SCP library.`}
        </p>
      </div>
    </div>
  );
}
