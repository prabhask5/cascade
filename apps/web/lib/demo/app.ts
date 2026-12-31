// The app as the demo has it: the real one, on invented stories, with a server in the page (server.ts),
// and with stand-ins for what a page cannot have there: the files of the episodes, and their sound.
import type {
  CatalogueCounts,
  CatalogueEntry,
  Episode,
  Item,
  ItemKind,
  Listen,
  Settings,
  Source,
} from "@cascade/shared/api";
import { DEFAULTS, type Store } from "@cascade/local";
import { App, REAL } from "../client/app";
import { recall } from "../client/device";
import { log, watch } from "../client/watch";
import { files, isHere } from "./files";
import { Sound } from "./sound";
import { anew, changes, id, onChange, textOf, world } from "./world";

export type Sample = [
  kind: ItemKind,
  title: string,
  label: string,
  blurb: string,
  minutes: number,
  art: string,
  words?: string,
];
export const SAMPLES: Sample[] = [
  [
    "wiki",
    "Blood Falls",
    "Wikipedia",
    "A glacier in Antarctica that pours out rust-red water.",
    6,
    "f-wiki",
    "<p>At the edge of Taylor Glacier, in one of the driest valleys on Earth, a slow red stream runs out of the ice and stains it all the way down to the lake below.</p><p>The geologist Griffith Taylor found it in 1911, and the colour was first put down to red algae. It is iron. Salty water trapped under the glacier carries it dissolved, and it rusts the moment it meets the air.</p><h2>Life without light</h2><p>That water has been sealed away for more than a million years.</p>",
  ],
  [
    "scp",
    "SCP-1772",
    "SCP page, Safe",
    "A pocket dictionary with flaws no other printing has.",
    5,
    "b-scp",
    "<details open><summary>Special containment procedures</summary><p>SCP-1772 is kept in a locked plexiglass box in the High-Value Documents section of the Site-19 Archives.</p></details><p><strong>Description.</strong> SCP-1772 is a copy of the 1983 edition of the ███████-███████ Pocket Spanish-English Dictionary, though it has been discovered to have flaws not present in any printings released by the publisher.</p>",
  ],
  [
    "tale",
    "Introductory Antimemetics",
    "SCP tale by qntm",
    "",
    14,
    "f-tale1",
    "<p>Marion had the note in her own handwriting, and no memory of writing it. It said: you have asked about this before, and you were right to. Behind the door the meeting had already begun, and she was late for something that nobody had told her of.</p>",
  ],
  [
    "wiki",
    "The Emu War",
    "Wikipedia",
    "In 1932 Australia sent soldiers against emus. The emus did well.",
    7,
    "f-emu",
    "<p>In late 1932, farmers in Western Australia were losing their wheat to some twenty thousand emus. The army sent soldiers with two machine guns.</p><p>The birds scattered into small groups, ran fast, and took a great deal of stopping. After about a month the soldiers were called home.</p>",
  ],
  ["feed", "The last lighthouse keeper’s log", "Slow Signals", "", 9, "f-feed1"],
  [
    "wiki",
    "Toynbee tiles",
    "Wikipedia",
    "Messages pressed into city streets, and nobody is sure by whom.",
    5,
    "f-tiles",
  ],
  [
    "scp",
    "SCP-7328",
    "SCP page, Neutralized",
    "An immense interstellar spacecraft of unknown origin.",
    2,
    "f-scp2",
  ],
  [
    "wiki",
    "Dancing plague of 1518",
    "Wikipedia",
    "People in Strasbourg danced for days and could not stop.",
    8,
    "f-dance",
  ],
  ["tale", "Quiet Days", "SCP tale by Dmatix", "", 11, "f-tale2"],
  ["scp", "SCP-1389", "SCP page, Safe", "A gilded icon of a saint.", 3, "f-scp3"],
  ["feed", "Why old maps drew the sea in stripes", "Field Notes", "", 6, "f-feed2"],
];
export const itemOf = (sample: Sample, n: number): Item & { html: string } => {
  const [kind, title, label, blurb, minutes, art, words] = sample;
  return {
    id: id(n + 1),
    source_id: null,
    kind,
    title,
    label,
    blurb,
    minutes,
    art: `/demo/board/${art}.webp`,
    author: /by (.+)$/.exec(label)?.[1] ?? (title === "SCP-1772" ? "Drewbear" : null),
    class: /^SCP page, (.+)$/.exec(label)?.[1] ?? null,
    url: "https://example.com/",
    credit:
      kind === "wiki"
        ? "Wikipedia, CC BY-SA 4.0"
        : kind === "feed"
          ? label
          : "SCP Wiki, CC BY-SA 3.0",
    published_at: null,
    state: "table",
    kept: false,
    place: 0,
    dealt: 1000 - n,
    at: "2026-12-20T08:00:00Z",
    finished_at: null,
    html: words ?? "",
  };
};

const episode = (
  number: number,
  title: string,
  minutes: number,
  year: number,
  acts: Episode["acts"] = [],
): Episode => ({
  number,
  title,
  minutes,
  acts,
  aired: `${year}-06-01`,
  summary: "",
  url: "https://www.thisamericanlife.org/",
});
const EPISODES: Episode[] = [
  {
    ...episode(904, "There’s a Word for That", 53, 2026, [
      { title: "Prologue", minutes: 6 },
      { title: "Act One: Grandmother Tongue", minutes: 24 },
      { title: "Act Two: Homo se Dice?", minutes: 12 },
      { title: "Act Three: The Details Are Left Up to the Reader", minutes: 11 },
    ]),
    aired: "2026-12-18",
    summary:
      "Stories about the words we have, the ones we borrow, and the moments when none of them is right. A family invents a language at the dinner table, and a man looks for the one word his father never said.",
  },
  episode(550, "Three Miles", 46, 2015),
  episode(513, "129 Cars", 60, 2013),
  episode(355, "The Giant Pool of Money", 59, 2008),
  episode(109, "Notes on Camp", 60, 1998),
  episode(487, "Harper High School, Part One", 60, 2013),
  episode(218, "Act V", 60, 2002),
  episode(241, "20 Acts in 60 Minutes", 60, 2003),
];
const heard = (number: number, order: number, change: Partial<Listen> = {}): Listen => ({
  number,
  second: 0,
  furthest: 0,
  duration: null,
  heard: false,
  heard_at: null,
  on_list: true,
  list_order: order,
  at: "2026-12-20T08:00:00Z",
  device: null,
  ...change,
});
const LISTENS = [
  heard(904, 0, { second: 1390, furthest: 1390, duration: 3180, on_list: false }),
  heard(550, 1),
  heard(513, 2, { second: 2520, furthest: 2520, duration: 3600 }),
  heard(355, 3, { heard: true, heard_at: "2026-12-01T08:00:00Z" }),
  heard(109, 4),
  heard(487, 5),
  heard(218, 6),
  heard(241, 7),
];
export const source = (
  n: number,
  kind: Source["kind"],
  title: string,
  subtitle: string,
): Source => ({
  id: id(900 + n),
  kind,
  title,
  subtitle,
  address: kind === "feed" ? "https://example.com/feed" : null,
  enabled: true,
  removed: false,
  last_checked_at: null,
  last_error: null,
  created_at: `2026-01-0${n}T00:00:00Z`,
});
const SOURCES = [
  source(1, "wiki-unusual", "Unusual Wikipedia", "The strange ones"),
  source(2, "wiki-best", "Best of Wikipedia", "Featured and good articles"),
  source(3, "scp-page", "SCP pages", "By series and class"),
  source(4, "scp-tale", "SCP tales", "Stories, by their authors"),
  source(5, "feed", "Slow Signals", "Checked 12 min ago"),
  source(6, "feed", "Field Notes", "Checked 12 min ago"),
];
export const COUNTS: CatalogueCounts = {
  scp: { all: 9990, classes: { Safe: 3100, Euclid: 3600, Keter: 2100, Thaumiel: 90 } },
  tale: { all: 6858, classes: {} },
  group: { all: 848, classes: {} },
};

export const entry = (
  key: string,
  kind: CatalogueEntry["kind"],
  title: string,
  change: Partial<CatalogueEntry> = {},
): CatalogueEntry => ({
  key,
  kind,
  title,
  list: null,
  author: null,
  class: null,
  url: "https://example.com/",
  words: null,
  item_id: null,
  state: null,
  finished_at: null,
  at: null,
  minutes: null,
  blurb: null,
  ...change,
});
export const LIBRARY = [
  entry("scp:goi-the-factory", "group", "A Letter from the Factory"),
  entry("scp:introductory-antimemetics", "tale", "Introductory Antimemetics", {
    author: "qntm",
    minutes: 14,
    item_id: id(3),
    state: "table",
  }),
  entry("scp:we-need-to-talk-about-fifty-five", "tale", "We Need to Talk About Fifty-Five", {
    author: "qntm",
    state: "finished",
    item_id: id(501),
    finished_at: "2026-12-12T08:00:00Z",
  }),
  entry("scp:scp-055", "scp", "SCP-055", { class: "Keter" }),
  entry("scp:scp-3125", "scp", "SCP-3125", {
    class: "Keter",
    state: "removed",
    item_id: id(502),
    at: "2026-12-20T08:00:00Z",
  }),
  entry("scp:scp-7250", "scp", "SCP-7250", {
    class: "Pending",
    minutes: 21,
    blurb: "A person, or a group, that has infiltrated the Foundation.",
  }),
  entry("scp:scp-7280", "scp", "SCP-7280", {
    class: "Euclid",
    minutes: 14,
    blurb: "A soldier in black combat gear.",
  }),
];

/** How a visit to the demo, or a journey, begins. */
export interface Begin {
  /** The first time on this device: nothing of it is here yet. */
  first?: boolean;
  /** How long it takes until what is on the device is read. */
  slow?: number;
  /** Closed and opened again: what is on the device is as it was, and so is the server. */
  same?: boolean;
  /** Come to from setup, or from signing in: the server is as it was. */
  arrives?: boolean;
  /** What there is, where it is not all of it. */
  stories?: string[];
  episodes?: "none";
  listed?: false;
  sources?: Source[];
  settings?: Partial<Settings>;
  /** The episodes that are on the phone. */
  here?: readonly number[];
}
const HERE = [904, 550, 513, [109, 0.6]] as const;
let last: App | undefined;
let begun: Begin = {};

/** The server for this visit, and nothing of the visit before. */
export async function prepare(begin: Begin): Promise<void> {
  // (Whose session only ended has everything on the device still.)
  if (begin.arrives) begin = last ? { same: true } : { ...begin, first: true };
  begun = begin;
  if (begin.same) return;
  last = undefined;
  // A new device is given it in a few answers, as if there were thousands.
  const first = { rows: 5, slow: 620 };
  if (begin.arrives) return void Object.assign(world, first);
  watch.log.length = 0;
  const { TEXTS } = await import("./more");
  anew({
    items: SAMPLES.map(itemOf)
      .filter(({ title }) => !begin.stories || begin.stories.includes(title))
      .map((item) => ({ ...item, html: item.html || (TEXTS[item.title] ?? "") })),
    sources: begin.sources ?? SOURCES,
    episodes: begin.episodes === "none" ? [] : EPISODES,
    listens:
      begin.episodes === "none"
        ? []
        : begin.listed === false
          ? LISTENS.map((l) => ({ ...l, on_list: false }))
          : LISTENS,
    settings: {
      ...DEFAULTS,
      speed: 1.2,
      theme: recall("theme", DEFAULTS.theme),
      ...begin.settings,
    },
  });
  if (begin.first) Object.assign(world, first);
}

export function demoApp(): App {
  const begin = begun;
  const app: App = new App({
    ...REAL,
    // As if every story had its pictures here, beside the episodes.
    used: () => {
      const { items, texts } = app.store.snapshot;
      const stories = [...items.values()].filter(({ id }) => texts.has(id)).length;
      return Promise.resolve(app.shelf.bytes() + stories * 3.2e6);
    },
    keep: { pictures: () => {}, art: () => {} },
    hear: (changed) => {
      watch.live = { ...watch.live, on: world.live };
      return onChange((path) => {
        const at = Date.now();
        watch.live = { on: true, heard: watch.live.heard + 1, last: at };
        log({ at, method: "LIVE", path, status: null, ms: 0 });
        changed();
      });
    },
    open: async () => {
      if (begin.slow) await new Promise((read) => setTimeout(read, begin.slow));
      const { store } = app;
      if (last) take(store, last.store);
      else if (!begin.first) {
        const all = changes(0, Infinity);
        void store.ingest(all);
        void store.keepTexts(
          (all.items ?? []).map(({ id }) => ({ id, html: textOf(id) ?? "", words: 100 })),
        );
      }
      store.begin();
      last = app;
      // What was paused a moment ago is still in the player. (Closed and opened again, it is not.)
      const [episode] = EPISODES;
      if (episode && !begin.first && !begin.same && begin.episodes !== "none")
        void app.player.load(episode);
    },
    files: files(begin.same ? undefined : begin.episodes === "none" ? [] : (begin.here ?? HERE)),
    file: (number) => Promise.resolve(isHere(number) ? `demo:${number}` : null),
    forget: () => (last = undefined),
    sound: () => new Sound() as unknown as HTMLAudioElement,
  });
  return app;
}
/** What the store of the app before this one had, which a real one has in its database. */
function take(store: Store, from: Store): void {
  const { said, outbox, nextN, cursor, held, snapshot } = from as unknown as Record<string, object>;
  Object.assign(store, { said, outbox, nextN, cursor, held, snapshot });
}
