// The demo's own data: what the board shows, in the browser and nowhere else. Nothing done in
// it is kept, and it asks the server for nothing.
import type {
  ApiToken,
  CatalogueCounts,
  CatalogueEntry,
  DealResponse,
  Episode,
  Item,
  ItemKind,
  Listen,
  Source,
} from "@cascade/shared/api";
import { DEFAULTS } from "@cascade/local";
import { ask, type Method } from "./api";
import { home, recall } from "./device";
import { App, type Backend } from "./app";
import { world } from "./demo-server";
import { hop } from "./hop";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export type Sample = [
  kind: ItemKind,
  title: string,
  label: string,
  blurb: string,
  minutes: number,
  art: string,
  words?: string,
];
const SAMPLES: Sample[] = [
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
  [
    "feed",
    "The last lighthouse keeper’s log",
    "Slow Signals",
    "",
    9,
    "f-feed1",
    "<p>The light was made automatic on a Tuesday, and nobody came to tell him. He wrote it down with the weather: wind from the west, visibility good, no longer needed.</p><p>He stayed for eleven more years. The lamp turned by itself, and he went up every evening all the same, to look at it.</p><p>The log ends in the middle of a line. The last word in it is a ship’s name, and she passed that night, in a flat sea, an hour after he had written it.</p>",
  ],
  [
    "wiki",
    "Toynbee tiles",
    "Wikipedia",
    "Messages pressed into city streets, and nobody is sure by whom.",
    5,
    "f-tiles",
    "<p>The first ones were seen in the 1980s, pressed into the asphalt of busy crossings. They are about the size of a number plate, and most say the same thing, about resurrecting the dead on planet Jupiter.</p><p>Several hundred have been counted since, in some two dozen cities of the United States and a few in South America.</p><p>How they are laid was worked out by looking at a fresh one: tar paper goes on top, and the traffic does the rest. Who laid them has been guessed at, and never shown.</p>",
  ],
  [
    "scp",
    "SCP-7328",
    "SCP page, Neutralized",
    "An immense interstellar spacecraft of unknown origin.",
    2,
    "f-scp2",
    "<p>SCP-7328 is a vessel some four hundred kilometres long, adrift beyond the orbit of Neptune. Nothing aboard it moves, and nothing has for a very long time.</p><p>The object is considered neutralized. Observation goes on, for want of anything else to do about it.</p>",
  ],
  [
    "wiki",
    "Dancing plague of 1518",
    "Wikipedia",
    "People in Strasbourg danced for days and could not stop.",
    8,
    "f-dance",
    "<p>In July 1518 a woman stepped into a street in Strasbourg and began to dance. Within a week some three dozen others had joined her, and by August there were hundreds.</p><p>The city’s physicians ruled out the stars and settled on hot blood. The cure was more dancing: halls were cleared, a stage was built and musicians were paid.</p><p>It stopped in September, about as suddenly as it had begun.</p>",
  ],
  [
    "tale",
    "Quiet Days",
    "SCP tale by Dmatix",
    "",
    11,
    "f-tale2",
    "<p>On the quiet days they tested the alarms. It took all morning, and in the afternoon there was tea.</p><p>Nobody said that it had been quiet. It was a rule, and the oldest one, and it was not written down anywhere.</p>",
  ],
  [
    "scp",
    "SCP-1389",
    "SCP page, Safe",
    "A gilded icon of a saint.",
    3,
    "f-scp3",
    "<p>SCP-1389 is an icon on limewood, gilded, of a saint whom no calendar names. The gilding is warm to the touch.</p><p>It is kept with its face to the wall.</p>",
  ],
  [
    "feed",
    "Why old maps drew the sea in stripes",
    "Field Notes",
    "",
    6,
    "f-feed2",
    "<p>An engraver has no grey. All there is on a copper plate is a line, or no line, and so the sea was drawn with many of them, close together at the coast and further apart further out.</p><p>It said where the land ended, at a glance and by candlelight. The stripes went when printers learned to lay down a flat blue, and the maps lost their tide.</p>",
  ],
];
const itemOf = (sample: Sample, n: number): Item & { html: string } => {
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
    html: words ?? `<p>${blurb}</p>`,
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
const EPISODES = [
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
const source = (n: number, kind: Source["kind"], title: string, subtitle: string): Source => ({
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
  source(2, "wiki-best", "Best of Wikipedia", "7,046 featured, 45,633 good"),
  source(3, "feed", "Slow Signals", "Checked 12 min ago"),
  source(4, "feed", "Field Notes", "Checked 12 min ago"),
];
const COUNTS: CatalogueCounts = {
  scp: { all: 9990, classes: { Safe: 3100, Euclid: 3600, Keter: 2100, Thaumiel: 90 } },
  tale: { all: 6858, classes: {} },
  group: { all: 848, classes: {} },
};

const entry = (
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
const LIBRARY = [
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

/** How the demo begins, when it is not with everything in its place. */
export interface Begin {
  /** Nothing has been read from the device yet, or nothing has ever come. `held`: it waits until
   *  `table.come` is called. */
  bare?: "unread" | "empty" | "held";
  /** The first time on this device. */
  first?: boolean;
  episodes?: "none" | "unread";
  listed?: boolean;
  sources?: Source[];
}
/** What the pretend server says to the app itself. A scene of the guide changes it. */
export const table = {
  deals: "well" as "well" | "nothing" | "no answer",
  /** How a text that is not on the device comes. */
  text: "slowly" as "slowly" | "never" | "not here",
  search: "well" as "well" | "slowly",
  signal: true,
  /** What the app begins with comes now. */
  come: () => {},
};
export const DEMO_SOURCES = (): Source[] => SOURCES;

export function demoApp(begin: Begin = {}): App {
  Object.assign(table, {
    deals: "well",
    text: "slowly",
    search: "well",
    signal: true,
  });
  const wait = <T>(value: T, ms = 700): Promise<T> =>
    new Promise((resolve) => setTimeout(() => resolve(value), ms / world.hurry));
  /** Underground nothing gets through. */
  const line = <T>(value: T): Promise<T> =>
    table.signal ? Promise.resolve(value) : Promise.reject(new TypeError("Failed to fetch"));
  let app: App | null = null;
  let more = 0;
  const tokens: ApiToken[] = [];
  const backend: Backend = {
    demo: true,
    transport: {
      notes: (notes) => line(notes.map((n) => ({ id: n.id, status: "applied" as const }))),
      changes: (after) => line({ seq: after, more: false }),
      bodies: () => line({ bodies: [], missing: [] }),
      body: () => Promise.reject(new Error("There is no more in the demo.")),
      titles: () => Promise.resolve({ version: "demo", titles: [] }),
    },
    call: async <T>(method: string, path: string, body?: unknown): Promise<T> => {
      if (path === "/table/deal") {
        // What was finished comes round again, as something new: the demo has no more to give.
        const { count, below } = body as { count: number; below: boolean };
        if (table.deals === "no answer") {
          await wait(null, 900);
          throw new Error("The server was not reached.");
        }
        if (table.deals === "nothing")
          return wait({ dealt: 0, ready: 0 } satisfies DealResponse as T, 900);
        const { MORE } = await import("./demo-more");
        const dealt = Array.from({ length: Math.min(count, 6) }, () => {
          const n = SAMPLES.length + 20 + more++;
          return {
            ...itemOf(MORE[more % MORE.length] as Sample, n),
            dealt: below ? -n : 1000 + n,
          };
        });
        await wait(null, 1200);
        await app?.store.ingest({ seq: 1, more: false, items: dealt });
        await app?.store.keepTexts(dealt.map((d) => ({ id: d.id, html: d.html, words: 100 })));
        return { dealt: dealt.length, ready: 40 } satisfies DealResponse as T;
      }
      if (path.startsWith("/catalogue/counts")) return { counts: COUNTS } as T;
      if (path.startsWith("/catalogue/fetch")) {
        const { key } = body as { key: string };
        const { FETCHED } = await import("./demo-more");
        const { title, class: cls } = LIBRARY.find((e) => e.key === key) ?? {};
        const made = itemOf(SAMPLES[key.includes("scp-") ? 6 : 2] as Sample, 300 + more++);
        const found = {
          ...made,
          ...(title && { title }),
          ...(cls && { class: cls, label: `SCP page, ${cls}` }),
          ...FETCHED[key],
        };
        return wait({ item: found, body: { id: found.id, html: found.html, words: 100 } } as T);
      }
      if (path.endsWith("/next")) {
        const mine = path.includes(id(3));
        return {
          series: mine ? "Antimemetics Division" : null,
          next: mine
            ? entry("scp:unforgettable", "tale", "Unforgettable, That’s What You Are", {
                author: "qntm",
                minutes: 12,
              })
            : null,
        } as T;
      }
      if (path.startsWith("/catalogue")) {
        const asked = new URLSearchParams(path.split("?")[1]);
        const q = asked.get("q")?.toLowerCase() ?? "";
        // The library knows what a page is about, not only its name.
        const about = (e: CatalogueEntry) =>
          `${e.title} ${["SCP-055", "SCP-3125", "We Need to Talk About Fifty-Five"].includes(e.title) ? "antimemetics" : ""}`.toLowerCase();
        const only = asked.get("after_key")
          ? []
          : LIBRARY.filter(
              (e) =>
                (q
                  ? about(e).includes(q)
                  : e.kind === asked.get("kind") && !e.state && e.minutes) &&
                (!asked.get("class") || e.class === asked.get("class")),
            );
        return wait({ entries: only } as T, table.search === "slowly" ? 3500 : 0);
      }
      if (path === "/devices")
        return {
          devices: [
            {
              id: id(1),
              name: "iPhone",
              kind: "pwa",
              last_seen_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
              current: true,
            },
          ],
        } as T;
      if (path === "/tokens" && method === "GET") return { tokens: [...tokens] } as T;
      if (path === "/tokens") {
        const { name } = body as { name: string };
        tokens.push({
          id: id(700 + tokens.length),
          name,
          hint: "5d38",
          created_at: new Date().toISOString(),
          last_used_at: null,
        });
        return wait({ token: "cr_demo_4f1c9a72e6b05d38" } as T);
      }
      if (path.startsWith("/tokens/")) {
        tokens.splice(
          tokens.findIndex((t) => path.endsWith(t.id)),
          1,
        );
        return wait({} as T);
      }
      if (path === "/episodes/list") {
        const { numbers } = body as { numbers: number[] };
        const known = numbers.filter((n) => app?.store.snapshot.episodes.has(n));
        for (const n of known) app?.act({ kind: "list", number: n, on: true, order: 100 + n });
        return wait({
          added: known.length,
          unknown: numbers.filter((n) => !known.includes(n)),
        } as T);
      }
      if (path === "/sources") {
        const { address } = body as { address: string };
        const name = address.replace(/^https?:\/\/(www\.)?|\/.*$/g, "");
        const made: Source = {
          ...source(40 + more++, "feed", name, "Checked just now"),
          address: `https://${name}/feed.xml`,
        };
        await wait(null, 900);
        await app?.store.ingest({
          seq: 1,
          more: false,
          sources: [...app.store.snapshot.sources, made],
        });
        return made as T;
      }
      if (path.startsWith("/sources/") && method !== "POST") {
        await app?.store.ingest({
          seq: 1,
          more: false,
          sources: app.store.snapshot.sources.map((s) =>
            path.endsWith(s.id)
              ? { ...s, ...(method === "DELETE" ? { removed: true } : (body as object)) }
              : s,
          ),
        });
        return wait({} as T, 200);
      }
      if (path === "/storage")
        return { episodes: [], pictures_bytes: 4e6, library_bytes: 9e7 } as T;
      if (/^\/items\/[^/]+$/.test(path)) {
        await wait(null, 2600);
        if (table.text !== "slowly") throw new Error("Wikipedia did not answer in time.");
        const mine = path.slice(7);
        const item = app?.store.snapshot.items.get(mine);
        return {
          body: {
            id: mine,
            html: itemOf(SAMPLES[item?.kind === "scp" ? 1 : 3] as Sample, 0).html,
            words: 100,
          },
        } as T;
      }
      if (path.startsWith("/sources")) return wait({ added: 2, already: 0, failed: [] } as T);
      return ask<T>(method as Method, path, body);
    },
  };
  app = new App(backend);
  const { store, shelf, player, view } = app;
  const items = begin.bare === "empty" ? [] : SAMPLES.map(itemOf);
  const fill = () => {
    store.begin();
    void store.ingest({
      seq: 1,
      more: false,
      items,
      episodes: begin.episodes === "none" ? [] : EPISODES,
      listens: begin.listed === false ? [] : LISTENS,
      sources: begin.sources ?? SOURCES,
      settings: { ...DEFAULTS, speed: 1.2, theme: recall("theme", DEFAULTS.theme) },
    });
    void store.keepTexts(items.map((i) => ({ id: i.id, html: i.html, words: 100 })));
  };
  table.come = fill;
  if (begin.bare === "unread" || begin.first)
    setTimeout(fill, (begin.first ? 3600 : 4500) / world.hurry);
  else if (begin.bare !== "held") fill();
  shelf.live.set({
    known: true,
    lasting: true,
    all: new Map([
      [904, { number: 904, step: "here" as const, part: 1, size: 45e6, message: null }],
      [550, { number: 550, step: "here" as const, part: 1, size: 40e6, message: null }],
      [513, { number: 513, step: "here" as const, part: 1, size: 44e6, message: null }],
      [109, { number: 109, step: "coming" as const, part: 0.6, size: 57e6, message: null }],
    ]),
  });
  // The demo has no sound: its clock runs as if there were.
  player.live.set({ episode: EPISODES[0] as Episode, second: 1390, duration: 3180 });
  let ticking: ReturnType<typeof setInterval> | undefined;
  const live = player.live;
  player.load = (e) => {
    if (live.value.episode?.number !== e.number) {
      const l = store.snapshot.listens.get(e.number);
      live.set({
        episode: e,
        second: l?.second ?? 0,
        duration: l?.duration ?? (e.minutes ?? 60) * 60,
        playing: false,
      });
    }
    return Promise.resolve();
  };
  player.play = async (e) => {
    if (e) await player.load(e);
    clearInterval(ticking);
    ticking = setInterval(
      () =>
        live.set({
          second: Math.min(
            live.value.duration,
            live.value.second + 0.25 * store.snapshot.settings.speed,
          ),
        }),
      250,
    );
    live.set({ playing: true });
  };
  player.pause = () => {
    clearInterval(ticking);
    live.set({ playing: false });
  };
  shelf.get = (number) => {
    const put = (part: number) =>
      shelf.live.set({
        all: new Map(shelf.live.value.all).set(number, {
          number,
          step: part >= 1 ? "here" : "coming",
          part,
          size: 55e6,
          message: null,
        }),
      });
    put(0);
    let part = 0;
    const id = setInterval(() => {
      put((part += 0.03));
      if (part >= 1) clearInterval(id);
    }, 130 / world.hurry);
  };
  shelf.drop = (number) => {
    const all = new Map(shelf.live.value.all);
    all.delete(number);
    shelf.live.set({ all });
  };
  app.signOut = () => {
    app?.stop();
    hop(home("signin"));
    return Promise.resolve();
  };
  if (begin.first) {
    view.set({ first: 0 });
    setTimeout(() => view.set({ first: 1 }), 1400 / world.hurry);
    setTimeout(() => view.set({ first: 2 }), 4200 / world.hurry);
    setTimeout(() => view.set({ first: null }), 5400 / world.hurry);
  } else view.set({ first: null });
  return app;
}
