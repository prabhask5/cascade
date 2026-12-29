// The device's own copy of everything it shows: the first home of whatever the owner does. The
// screens read this and nothing else, so they work the same with no signal. In memory while the
// app is open, in IndexedDB for the next time.
//
// Two copies of each row are kept apart: what the server last said, and that with the notes
// still to be sent applied to it, which is what is shown. A pull never undoes, even for a
// moment, something done on this device that the server has not heard of yet.
import type {
  Body,
  Changes,
  Episode,
  Item,
  Listen,
  Note,
  NoteResult,
  Settings,
  Source,
  Titles,
} from "@cascade/shared/api";
import { openDatabase, request, type Stores, transact } from "./idb.ts";
import { applyToItem, applyToListen, applyToSettings, DEFAULTS, unheard } from "./rules.ts";

const NAME = "cascade";
const VERSION = 1;
const TABLES = ["items", "bodies", "sources", "episodes", "listens", "outbox", "meta"] as const;

type NewNote = Note extends infer N ? (N extends Note ? Omit<N, "id" | "at"> : never) : never;
export type { NewNote };

export interface Snapshot {
  /** False until the device's copy has been read. */
  loaded: boolean;
  /** False until a first pull has ever finished: there is nothing to show yet. */
  filled: boolean;
  items: ReadonlyMap<string, Item>;
  sources: readonly Source[];
  episodes: ReadonlyMap<number, Episode>;
  listens: ReadonlyMap<number, Listen>;
  settings: Settings;
  /** Ids of the items whose text is on this device. */
  texts: ReadonlySet<string>;
  /** Notes not yet sent. */
  waiting: number;
  /** Notes the server did not take, with the reason: kept until the owner decides. */
  refused: readonly Refused[];
}
export interface Refused {
  note: Note;
  why: string;
  at: string;
}
/** What was done on another device, as it comes. */
export interface Elsewhere {
  /** Those that were here, and are others now. */
  items: string[];
  /** Those that have come to the table. */
  come: string[];
  listens: Listen[];
  sources: string[];
}

export interface Clock {
  now: () => Date;
  id: () => string;
}

export class Store {
  private db: IDBDatabase | null = null;
  private said = {
    items: new Map<string, Item>(),
    listens: new Map<number, Listen>(),
    settings: DEFAULTS,
  };
  private outbox: { n: number; note: Note }[] = [];
  private nextN = 1;
  private cursor = 0;
  private listeners = new Set<() => void>();
  private last = 0;
  private clock: Clock;
  private factory: IDBFactory | undefined;
  private name: string;
  private writing: Promise<unknown> = Promise.resolve();
  /** Texts, for a store that was never opened: the demo's, which is gone when its page is. */
  private held = new Map<string, Body>();
  snapshot: Snapshot = {
    loaded: false,
    filled: false,
    items: new Map(),
    sources: [],
    episodes: new Map(),
    listens: new Map(),
    settings: DEFAULTS,
    texts: new Set(),
    waiting: 0,
    refused: [],
  };

  private onElsewhere: ((news: Elsewhere) => void) | undefined;
  private onRefused: (() => void) | undefined;

  constructor(
    options: {
      factory?: IDBFactory;
      clock?: Clock;
      name?: string;
      onElsewhere?: (news: Elsewhere) => void;
      onRefused?: () => void;
    } = {},
  ) {
    this.onElsewhere = options.onElsewhere;
    this.onRefused = options.onRefused;
    this.factory = options.factory;
    this.name = options.name ?? NAME;
    this.clock = options.clock ?? { now: () => new Date(), id: () => crypto.randomUUID() };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private show(change: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Begins empty and in memory only, with nothing on the device. */
  begin(): void {
    this.show({ loaded: true });
  }

  // ── reading what is here ─────────────────────────────────────────────────
  async open(): Promise<void> {
    this.db = await openDatabase(
      this.name,
      VERSION,
      (db) => {
        db.createObjectStore("items", { keyPath: "id" });
        db.createObjectStore("bodies", { keyPath: "id" });
        db.createObjectStore("sources", { keyPath: "id" });
        db.createObjectStore("episodes", { keyPath: "number" });
        db.createObjectStore("listens", { keyPath: "number" });
        db.createObjectStore("outbox", { keyPath: "n" });
        db.createObjectStore("meta");
      },
      this.factory,
    );
    const [items, bodies, sources, episodes, listens, outbox, settings, cursor, refused] = await transact(
      this.db,
      [...TABLES],
      "readonly",
      (s) =>
        Promise.all([
          request(s.items!.getAll()) as Promise<Item[]>,
          request(s.bodies!.getAllKeys()) as Promise<string[]>,
          request(s.sources!.getAll()) as Promise<Source[]>,
          request(s.episodes!.getAll()) as Promise<Episode[]>,
          request(s.listens!.getAll()) as Promise<Listen[]>,
          request(s.outbox!.getAll()) as Promise<{ n: number; note: Note }[]>,
          request(s.meta!.get("settings")) as Promise<Settings | undefined>,
          request(s.meta!.get("cursor")) as Promise<number | undefined>,
          request(s.meta!.get("refused")) as Promise<Refused[] | undefined>,
        ]),
    );
    this.outbox = outbox;
    this.nextN = (outbox.at(-1)?.n ?? 0) + 1;
    this.cursor = cursor ?? 0;
    this.said = {
      items: new Map(items.map((i) => [i.id, i])),
      listens: new Map(listens.map((l) => [l.number, l])),
      settings: settings ?? DEFAULTS,
    };
    this.show({
      loaded: true,
      filled: cursor !== undefined,
      sources,
      episodes: new Map(episodes.map((e) => [e.number, e])),
      texts: new Set(bodies),
      waiting: outbox.length,
      refused: refused ?? [],
      ...this.withNotes(),
    });
  }

  /** What the server said, with every note still waiting applied. */
  private withNotes(): Pick<Snapshot, "items" | "listens" | "settings"> {
    const items = new Map(this.said.items);
    const listens = new Map(this.said.listens);
    let settings = this.said.settings;
    for (const { note } of this.outbox) {
      if ("item" in note) {
        const item = items.get(note.item);
        if (item) items.set(item.id, applyToItem(item, note));
      } else if ("number" in note)
        listens.set(
          note.number,
          applyToListen(listens.get(note.number) ?? unheard(note.number), note),
        );
      else settings = applyToSettings(settings, note);
    }
    return { items, listens, settings };
  }

  /**
   * Given to the browser at once, which does those that touch the same things in this order: what
   * waited here for its turn would be lost when the app is closed. A failed one is said and does
   * not stop the next.
   */
  private write(names: string[], work: (s: Stores) => void): Promise<void> {
    const mine = this.db ? transact(this.db, names, "readwrite", work) : Promise.resolve();
    const said = mine.catch((error) => console.warn("[store] could not write", error));
    this.writing = Promise.all([this.writing, said]);
    return mine;
  }

  // ── what the owner does ──────────────────────────────────────────────────
  /** Applies a note at once, and keeps it to be sent. Resolves when it is safe on the device. */
  act(what: NewNote): Promise<void> {
    // Two things done in the same millisecond still have an order.
    this.last = Math.max(this.last + 1, this.clock.now().getTime());
    const note = { ...what, id: this.clock.id(), at: new Date(this.last).toISOString() } as Note;
    // What it goes on from: the server's word, whatever waits here.
    if (note.kind === "listen") note.base ??= this.said.listens.get(note.number)?.at ?? "-infinity";
    const drop: number[] = [];
    // Where one is in an episode or a text is said many times: only the last of those matters.
    if (note.kind === "listen" || note.kind === "place") {
      this.outbox = this.outbox.filter((entry, i) => {
        const same =
          entry.note.kind === note.kind &&
          this.sending < i &&
          ("item" in entry.note && "item" in note
            ? entry.note.item === note.item
            : "number" in entry.note && "number" in note && entry.note.number === note.number);
        if (same) drop.push(entry.n);
        return !same;
      });
    }
    const entry = { n: this.nextN++, note };
    this.outbox.push(entry);
    const { items, listens, settings } = this.snapshot;
    if ("item" in note) {
      const item = items.get(note.item);
      const next = item && applyToItem(item, note);
      this.show({
        waiting: this.outbox.length,
        ...(next && next !== item ? { items: new Map(items).set(next.id, next) } : {}),
      });
    } else if ("number" in note) {
      this.show({
        waiting: this.outbox.length,
        listens: new Map(listens).set(
          note.number,
          applyToListen(listens.get(note.number) ?? unheard(note.number), note),
        ),
      });
    } else this.show({ waiting: this.outbox.length, settings: applyToSettings(settings, note) });
    return this.write(["outbox"], (s) => {
      for (const n of drop) s.outbox!.delete(n);
      s.outbox!.put(entry);
    });
  }

  // ── sending ──────────────────────────────────────────────────────────────
  /** How many from the front are on their way: those are never merged into. */
  private sending = -1;
  pending(most = 100): { n: number; note: Note }[] {
    const batch = this.outbox.slice(0, most);
    this.sending = batch.length - 1;
    return batch;
  }
  /** Takes off what the server has. What it refused is kept beside, with the reason. */
  async settle(batch: { n: number; note: Note }[], results: NoteResult[] | null): Promise<void> {
    this.sending = -1;
    if (!results) return;
    const answered = new Map(results.map((r) => [r.id, r]));
    const done = new Set<number>();
    const items: Item[] = [];
    const listens: Listen[] = [];
    let settings: Settings | undefined;
    const refused: Refused[] = [];
    for (const { n, note } of batch) {
      const result = answered.get(note.id);
      if (!result) continue;
      done.add(n);
      if (result.status === "refused") {
        // Where one is in a text or an episode is said again by itself.
        if (note.kind !== "place" && note.kind !== "listen")
          refused.push({
            note,
            why: result.message ?? "Your server gave no reason.",
            at: this.clock.now().toISOString(),
          });
        continue;
      }
      // Until the next pull brings it back, this is what the server now says.
      if ("item" in note) {
        const item = this.said.items.get(note.item);
        if (item) {
          const next = applyToItem(item, note);
          this.said.items.set(next.id, next);
          items.push(next);
        }
      } else if ("number" in note) {
        const next = applyToListen(
          this.said.listens.get(note.number) ?? unheard(note.number),
          note,
        );
        this.said.listens.set(next.number, next);
        listens.push(next);
      } else this.said.settings = settings = applyToSettings(this.said.settings, note);
    }
    this.outbox = this.outbox.filter((entry) => !done.has(entry.n));
    this.show({
      waiting: this.outbox.length,
      ...(refused.length ? { refused: [...this.snapshot.refused, ...refused] } : {}),
      ...this.withNotes(),
    });
    if (refused.length) this.onRefused?.();
    await this.write(["outbox", "items", "listens", "meta"], (s) => {
      if (refused.length) s.meta!.put(this.snapshot.refused, "refused");
      for (const n of done) s.outbox!.delete(n);
      for (const item of items) s.items!.put(item);
      for (const listen of listens) s.listens!.put(listen);
      if (settings) s.meta!.put(settings, "settings");
    });
  }

  /** One that was refused: it is sent once more, as if it were done now, or let go. */
  async decide({ note }: Refused, again: boolean): Promise<void> {
    const refused = this.snapshot.refused.filter((each) => each.note.id !== note.id);
    this.show({ refused });
    const { id: _id, at: _at, ...what } = note;
    if (again) await this.act(what as NewNote);
    await this.write(["meta"], (s) => void s.meta!.put(refused, "refused"));
  }

  // ── what the server says ─────────────────────────────────────────────────
  after = (): number => this.cursor;

  async ingest(page: Changes): Promise<void> {
    const before = this.snapshot;
    for (const item of page.items ?? []) this.said.items.set(item.id, item);
    for (const listen of page.listens ?? []) this.said.listens.set(listen.number, listen);
    if (page.settings) this.said.settings = page.settings;
    this.cursor = page.seq;
    const change: Partial<Snapshot> = {};
    if (page.items?.length || page.listens?.length || page.settings)
      Object.assign(change, this.withNotes());
    if (page.sources?.length) {
      const sources = new Map(this.snapshot.sources.map((x) => [x.id, x]));
      for (const x of page.sources) sources.set(x.id, x);
      change.sources = [...sources.values()].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );
    }
    if (page.episodes?.length) {
      const episodes = new Map(this.snapshot.episodes);
      for (const e of page.episodes) episodes.set(e.number, e);
      change.episodes = episodes;
    }
    if (!page.more && !this.snapshot.filled) change.filled = true;
    if (Object.keys(change).length) this.show(change);
    if (before.filled) this.compare(before, page);
    await this.write(["items", "sources", "episodes", "listens", "meta"], (s) => {
      for (const x of page.items ?? []) s.items!.put(x);
      for (const x of page.sources ?? []) s.sources!.put(x);
      for (const x of page.episodes ?? []) s.episodes!.put(x);
      for (const x of page.listens ?? []) s.listens!.put(x);
      if (page.settings) s.meta!.put(page.settings, "settings");
      s.meta!.put(page.seq, "cursor");
    });
  }

  /** What this page has changed on the screen was done elsewhere: what is done here is shown at once. */
  private compare(was: Snapshot, page: Changes): void {
    const now = this.snapshot;
    const news: Elsewhere = { items: [], come: [], listens: [], sources: [] };
    for (const { id } of page.items ?? []) {
      const [a, b] = [was.items.get(id), now.items.get(id)];
      if (!a) {
        if (b?.state === "table") news.come.push(id);
      } else if (b && (a.state !== b.state || a.kept !== b.kept || b.place - a.place > 0.01))
        news.items.push(id);
    }
    for (const { number } of page.listens ?? []) {
      const [a, b] = [was.listens.get(number) ?? unheard(number), now.listens.get(number)];
      if (b && (a.second !== b.second || a.heard !== b.heard || a.on_list !== b.on_list))
        news.listens.push(b);
    }
    for (const { id, enabled, removed } of page.sources ?? []) {
      const a = was.sources.find((s) => s.id === id);
      if (a && (a.enabled !== enabled || a.removed !== removed)) news.sources.push(id);
    }
    if (news.items.length || news.come.length || news.listens.length || news.sources.length)
      this.onElsewhere?.(news);
  }

  /** Forgets the server's side, to take it afresh; what is waiting to be sent stays. */
  async startOver(): Promise<void> {
    this.said = { items: new Map(), listens: new Map(), settings: DEFAULTS };
    this.cursor = 0;
    this.show({ sources: [], episodes: new Map(), filled: false, ...this.withNotes() });
    await this.write(["items", "sources", "episodes", "listens", "meta"], (s) => {
      for (const name of ["items", "sources", "episodes", "listens"]) s[name]!.clear();
      s.meta!.delete("cursor");
    });
  }

  // ── texts ────────────────────────────────────────────────────────────────
  /** What should be readable with no signal, and is not here yet. */
  wanting(most = 60): string[] {
    const { items, texts } = this.snapshot;
    const out: Item[] = [];
    for (const item of items.values()) if (keeps(item) && !texts.has(item.id)) out.push(item);
    // The top of the table first.
    return out
      .sort((a, b) => b.dealt - a.dealt)
      .slice(0, most)
      .map((i) => i.id);
  }
  /** Texts of what is finished or removed, that nothing needs any more. */
  unneeded(): string[] {
    const { items, texts } = this.snapshot;
    return [...texts].filter((id) => {
      const item = items.get(id);
      // A day's grace, as on the server: undo, or a second look, needs no signal.
      return !item || (!keeps(item) && Date.parse(item.at) < this.clock.now().getTime() - 864e5);
    });
  }
  async keepTexts(bodies: Body[]): Promise<void> {
    if (!bodies.length) return;
    if (!this.db) for (const body of bodies) this.held.set(body.id, body);
    await this.write(["bodies"], (s) => {
      for (const body of bodies) s.bodies!.put(body);
    });
    this.show({ texts: new Set([...this.snapshot.texts, ...bodies.map((b) => b.id)]) });
  }
  async dropTexts(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const texts = new Set(this.snapshot.texts);
    for (const id of ids) {
      texts.delete(id);
      this.held.delete(id);
    }
    this.show({ texts });
    await this.write(["bodies"], (s) => {
      for (const id of ids) s.bodies!.delete(id);
    });
  }
  async text(id: string): Promise<Body | null> {
    if (!this.db) return this.held.get(id) ?? null;
    return (
      (await transact(this.db, ["bodies"], "readonly", (s) =>
        request(s.bodies!.get(id) as IDBRequest<Body | undefined>),
      )) ?? null
    );
  }

  // ── the library's titles ─────────────────────────────────────────────────
  async titles(): Promise<Titles | null> {
    if (!this.db) return null;
    return (
      (await transact(this.db, ["meta"], "readonly", (s) =>
        request(s.meta!.get("titles") as IDBRequest<Titles | undefined>),
      )) ?? null
    );
  }
  keepTitles = (titles: Titles): Promise<void> =>
    this.write(["meta"], (s) => void s.meta!.put(titles, "titles"));

  /** Resolves when everything done so far is safe on the device. */
  settled = (): Promise<void> => this.writing.then(() => undefined);
  close(): void {
    this.db?.close();
    this.db = null;
  }
}

/** Whether an item's text is kept on the device: on the table, begun, for later, or kept. */
export const keeps = (item: Item): boolean =>
  item.kept || item.state === "table" || item.state === "open" || item.state === "later";
