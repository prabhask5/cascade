// What the demo's server keeps, in the page: stories, sources, episodes and what was done with them.
// It numbers every change and gives what is newer than a device has, as the real one does, and does
// what a note says by the same rules. So the app that talks to it is the real one, all of it.
import type {
  Changes,
  Episode,
  Item,
  Listen,
  Note,
  NoteResult,
  Settings,
  Source,
} from "@cascade/shared/api";
import type { NewNote } from "@cascade/local";
import {
  applyToItem,
  applyToListen,
  applyToSettings,
  DEFAULTS,
  unheard,
} from "@cascade/local/rules";
import type { Passkey, SetupState, Connection } from "@cascade/shared/api";

export const PASSCODE = "123456";
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Row =
  | { items: Item }
  | { sources: Source }
  | { episodes: Episode }
  | { listens: Listen }
  | { settings: Settings };

/** How everything around the app is when nothing is wrong. */
const WELL = {
  /** Whether it answers at all; and if it does, whether it is the server as it should be. */
  answers: "well" as "well" | "badly" | "gone" | "no",
  /** How it takes what was done: with a reason, not at all. */
  refuses: null as string | null,
  /** This device is signed in. */
  signedIn: true,
  passcode: PASSCODE,
  wrong: 0,
  closedUntil: 0,
  setup: {} as Partial<SetupState>,
  migrate: "well" as "well" | "fails" | "by hand",
  /** The SQL was run by hand. */
  pasted: false,
  live: true,
  passkeys: [] as Passkey[],
  /** The phone's own window is closed again without a face. */
  face: "well" as "well" | "no",
  connection: {} as Partial<Connection>,
  /** What Connection sees: all well, or a moment ago it was not. */
  traffic: "well" as "well" | "no answer",
  /** Its past is made up when it is first looked at. */
  seen: false,
  /** How the first filling of the library goes. */
  library: "well" as "well" | "one fails",
  /** What was switched off in setup. */
  not: [] as string[],
  began: 0,
  deals: "well" as "well" | "nothing",
  /** How a text that is not on the device comes. */
  text: "slowly" as "slowly" | "never",
  /** Stories whose texts are not brought along, and only come when they are opened. */
  bare: [] as string[],
  /** How long an answer takes, in milliseconds, and how long the library is searched. */
  slow: 140,
  searching: 250,
  /** How many rows one answer has, and how long the first ones take: for a device that has none yet. */
  rows: 500,
  /** The version that the server is of by now, if it is another. */
  newer: undefined as string | undefined,
  /** How an episode gets to the phone. */
  sound: "well" as "well" | "not there" | "no room",
};
export const world = structuredClone(WELL);

let rows: { seq: number; row: Row }[] = [];
let seq = 0;
const texts = new Map<string, string>();
type Hears = (path: string) => void;
let listeners: Hears[] = [];
/** Hears that something has changed, a moment after it has, and what kind of thing it was. */
export function onChange(changed: Hears): () => void {
  listeners.push(changed);
  return () => void (listeners = listeners.filter((each) => each !== changed));
}
const tell = (path: string) =>
  setTimeout(() => listeners.forEach((each) => world.live && each(path)), 180);

const keyOf = (row: Row): string =>
  "items" in row
    ? row.items.id
    : "sources" in row
      ? row.sources.id
      : "episodes" in row
        ? `e${row.episodes.number}`
        : "listens" in row
          ? `l${row.listens.number}`
          : "settings";
function put(...all: Row[]): void {
  for (const row of all) {
    const key = keyOf(row);
    rows = [...rows.filter((each) => keyOf(each.row) !== key), { seq: ++seq, row }];
  }
}
const all = <K extends "items" | "sources" | "episodes" | "listens">(
  kind: K,
): Extract<Row, Record<K, unknown>>[K][] =>
  rows.flatMap(({ row }) => (kind in row ? [(row as never)[kind]] : []));
const settings = (): Settings =>
  rows.map(({ row }) => ("settings" in row ? row.settings : null)).find(Boolean) ?? DEFAULTS;

export interface Stock {
  items: (Item & { html?: string })[];
  sources: Source[];
  episodes: Episode[];
  listens: Listen[];
  settings: Settings;
}
export const keep = {
  item({ html, ...item }: Item & { html?: string }): Item {
    if (html) texts.set(item.id, html);
    put({ items: item });
    return item;
  },
  source: (source: Source) => (put({ sources: source }), source),
};
/** Everything as it was, and what is well is well. */
export function anew(stock: Stock): void {
  Object.assign(world, structuredClone(WELL));
  [rows, seq] = [[], 0];
  listeners = [];
  // Settings first: what is shown first is shown in them. Then stories, and the archive.
  put({ settings: stock.settings }, ...stock.sources.map((sources) => ({ sources })));
  stock.items.forEach(keep.item);
  put(
    ...stock.listens.map((listens) => ({ listens })),
    ...stock.episodes.map((episodes) => ({ episodes })),
  );
}

/** What was switched off never comes to the table. */
export function without(kinds: string[]): void {
  world.not = kinds;
  rows = rows.filter(({ row }) => !("items" in row && kinds.includes(row.items.kind)));
}

export const items = () => all("items");
export const episodes = () => all("episodes");
export const sources = () => all("sources");
export const textOf = (item: string) => texts.get(item);

/** What is newer than a device has, the oldest first. */
export function changes(after: number, most = world.rows): Changes {
  const newer = rows.filter((each) => each.seq > after);
  const page = newer.slice(0, most);
  const answer: Changes = {
    seq: page.at(-1)?.seq ?? Math.max(after, seq),
    more: newer.length > most,
  };
  if (after === 0) answer.total = all("items").length + all("episodes").length;
  for (const { row } of page)
    if ("settings" in row) answer.settings = row.settings;
    else if ("items" in row) (answer.items ??= []).push(row.items);
    else if ("sources" in row) (answer.sources ??= []).push(row.sources);
    else if ("episodes" in row) (answer.episodes ??= []).push(row.episodes);
    else (answer.listens ??= []).push(row.listens);
  return answer;
}

const applied = new Set<string>();
/** Does what a note says, once. */
export function take(note: Note): NoteResult {
  if (applied.has(note.id)) return { id: note.id, status: "replayed" };
  if (world.refuses && note.kind !== "place" && note.kind !== "listen")
    return { id: note.id, status: "refused", code: "conflict", message: world.refuses };
  applied.add(note.id);
  tell(
    "item" in note
      ? `cr_states ${{ keep: "saved", done: "finished", remove: "removed", open: "open", place: "open", later: "saved", undo: "table" }[note.kind]} `
      : "number" in note
        ? `cr_listens  ${note.kind === "listen" ? (note.device ?? "").replace(/,.*| \w{3}$/g, "") : ""}`
        : "cr_settings",
  );
  if ("item" in note) {
    const item = all("items").find((each) => each.id === note.item);
    const next = item && applyToItem(item, note);
    if (next && next !== item) put({ items: next });
  } else if ("number" in note) {
    const listen = all("listens").find((each) => each.number === note.number);
    const next = applyToListen(listen ?? unheard(note.number), note);
    if (next !== listen) put({ listens: next });
  } else put({ settings: applyToSettings(settings(), note) });
  return { id: note.id, status: "applied" };
}
/** Something is done on another device of the owner's. */
export function elsewhere(...notes: NewNote[]): void {
  for (const note of notes)
    take({ ...note, id: crypto.randomUUID(), at: new Date().toISOString() } as Note);
}
/** A source is switched, or checked, from another device. */
export function fromElsewhere(source: Source): void {
  keep.source({ ...source });
  tell("cr_sources");
}
/** A story is put on the table from another device. */
export function dealtElsewhere(...stories: (Item & { html?: string })[]): void {
  stories.forEach(keep.item);
  tell("cr_states table ");
}

/** The signal goes, or is back. The browser says so, as it would. */
export function signal(is: boolean): void {
  world.answers = is ? "well" : "no";
  if (is) Reflect.deleteProperty(navigator, "onLine");
  else Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  dispatchEvent(new Event(is ? "online" : "offline"));
}
/** The phone is put away, or taken out again. */
export function inHand(is: boolean): void {
  if (is) Reflect.deleteProperty(document, "hidden");
  else Object.defineProperty(document, "hidden", { value: true, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}
