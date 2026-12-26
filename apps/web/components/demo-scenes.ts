// Every screen, state and movement of Cascade, each with what brings it about. What can be done by
// using the app is done here by using it: the same buttons, the same gestures.
import type { Item } from "@cascade/shared/api";
import type { App } from "@/lib/client/app";
import { type Begin, DEMO_SOURCES, table } from "@/lib/client/demo";
import { DEMO_PIN, world } from "@/lib/client/demo-server";
import { note } from "@/lib/client/device";
import { close, open } from "@/lib/client/go";
import { updateLock } from "@/lib/client/lock";
import { log, watch } from "@/lib/client/watch";
import { openEntry } from "./reader-open";

/** What a scene can do. Each stops by itself when another scene begins. */
export interface Stage {
  /** The app, once it is there. */
  app: App;
  wait: (ms: number) => Promise<void>;
  /** Waits for something on the page. */
  see: (selector: string) => Promise<HTMLElement>;
  press: (selector: string, text?: string | RegExp) => Promise<void>;
  type: (label: string, value: string) => Promise<void>;
}
export interface Scene {
  name: string;
  /** What to look at, or what can be tried. */
  says?: string;
  on?: "app" | "setup" | "signin";
  begin?: Begin;
  /** Before anything of it is drawn. */
  before?: () => void;
  play?: (stage: Stage) => Promise<void>;
  /** How long there is something to see once it has played, in the show. */
  lasts?: number;
  /** A long page: the show goes down it. */
  through?: boolean;
  theme?: "night";
}

export const titled = (app: App, title: string): Item =>
  [...app.store.snapshot.items.values()].find((i) => i.title === title) as Item;
const cardOf = (title: string) =>
  [...document.querySelectorAll<HTMLElement>(".tab[data-on] .card")].find(
    (c) => c.querySelector(".card-title")?.textContent === title,
  ) as HTMLElement;
const connection = async (s: Stage) => {
  await s.see(".card");
  open(s.app, "sources");
  await s.wait(100);
  open(s.app, "connection");
  await s.see(".watched");
};
/** Four stories in Saved, one of them read. */
const shelve = async (s: Stage) => {
  for (const t of ["Blood Falls", "Quiet Days", "Toynbee tiles", "SCP-1389"])
    s.app.act({ kind: "keep", item: titled(s.app, t).id, kept: true });
  s.app.act({ kind: "done", item: titled(s.app, "Toynbee tiles").id });
  s.app.view.set({ toast: null, tab: "saved", shelf: "saved" });
};
const openCard = async (s: Stage, title: string) => {
  await s.see(".card");
  cardOf(title).querySelector<HTMLElement>(".card-open")?.click();
  await s.see(".reader");
};
const scroller = () => document.querySelector(".tab[data-on] .page") as HTMLElement;
const down = async (s: Stage, el: HTMLElement, to: number) => {
  el.scrollTo({ top: to, behavior: "smooth" });
  await s.wait(900);
};
const listen = async (s: Stage) => {
  s.app.view.set({ tab: "listen" });
  await s.see(".episode");
  await s.wait(500);
};
const player = async (s: Stage) => {
  await listen(s);
  open(s.app, "player");
  await s.see(".player");
  await s.wait(700);
};
const sources = async (s: Stage, group?: string) => {
  open(s.app, "sources");
  const panel = await s.see(".panel .page");
  if (!group) return;
  await s.wait(700);
  const at = [...panel.querySelectorAll("h2")].find((h) => h.textContent === group);
  at?.scrollIntoView({ behavior: "smooth", block: "start" });
  await s.wait(700);
};
const keys = async (s: Stage, digits: string) => {
  await s.see(".pin[data-ready]");
  for (const d of digits) {
    await s.press(".keys button", d);
    await s.wait(110);
  }
};
/** Drags something with a finger that is not there. */
async function drag(
  s: Stage,
  el: Element,
  from: { x: number; y: number },
  by: { x?: number; y?: number },
  speed = 16,
): Promise<void> {
  // A finger that is not there cannot be held on to.
  Object.assign(el, { setPointerCapture: () => {}, hasPointerCapture: () => true });
  const send = (type: string, part: number) =>
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        isPrimary: true,
        pointerId: 77,
        pointerType: "touch",
        clientX: from.x + (by.x ?? 0) * part,
        clientY: from.y + (by.y ?? 0) * part,
      }),
    );
  send("pointerdown", 0);
  for (let i = 1; i <= 22; i++) {
    send("pointermove", i / 22);
    await s.wait(speed);
  }
  await s.wait(260);
  send("pointerup", 1);
}
const push = (s: Stage, title: string, far: number, speed?: number) => {
  const el = cardOf(title);
  const box = el.getBoundingClientRect();
  return drag(s, el, { x: box.left + box.width / 2, y: box.top + 40 }, { x: far }, speed);
};
/** Pulls the table down with a finger that is not there. */
async function pull(s: Stage, far: number): Promise<void> {
  const el = scroller();
  const send = (type: string, dy: number) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { touches: [{ clientX: 180, clientY: 200 + dy }] });
    el.dispatchEvent(e);
  };
  send("touchstart", 0);
  for (let i = 1; i <= 34; i++) {
    send("touchmove", (far * i) / 34);
    await s.wait(18);
  }
  await s.wait(500);
  send("touchend", far);
}
const connect = async (s: Stage, address: string, anon: string, service: string) => {
  await s.press("button", "Get started");
  await s.wait(700);
  await s.type("Address", address);
  await s.type("Anon key", anon);
  await s.type("Service role key", service);
};
export const at =
  (stage: "connect" | "database" | "pin" | "complete", more = {}) =>
  () => {
    world.setup = { stage, secret_from: "file", ...more };
  };
const locked =
  (more = () => {}) =>
  () => {
    updateLock({ after: 0, fails: 0, until: 0, stale: false });
    more();
    document.documentElement.dataset.lock = "locked";
  };

export const SCENES: readonly (readonly [string, readonly Scene[]])[] = [
  [
    "The beginning",
    [
      {
        name: "The first time on a device",
        lasts: 4500,
        says: "The boat goes down the cascade",
        begin: { first: true },
      },
      { name: "Setup: hello", on: "setup", before: at("connect") },
      {
        name: "Setup: the server does not answer",
        on: "setup",
        before: () => (world.answers = "no"),
      },
      {
        name: "Setup: connect, by yourself",
        says: "Any address and keys will do. With “wrong” in one, it is wrong",
        on: "setup",
        before: at("connect"),
        play: (s) => s.press("button", "Get started"),
      },
      {
        name: "Setup: everything is right",
        on: "setup",
        before: at("connect"),
        play: async (s) => {
          await connect(s, "https://supabase.example.com", "anon-key", "service-key");
          await s.type("Postgres connection", "postgres://postgres:secret@db:5432/postgres");
        },
      },
      {
        name: "Setup: an address nobody answers at",
        on: "setup",
        before: at("connect"),
        play: async (s) => {
          await s.press("button", "Get started");
          await s.wait(700);
          await s.type("Address", "https://wrong.example.com");
        },
      },
      {
        name: "Setup: wrong keys, and Set up pressed",
        lasts: 3500,
        on: "setup",
        before: at("connect"),
        play: async (s) => {
          await connect(s, "https://supabase.example.com", "my-service-key", "wrong");
          await s.press(".setup-go button", "Set up the database");
        },
      },
      {
        name: "Setup: an address with too much in it",
        on: "setup",
        before: at("connect"),
        play: (s) => connect(s, "supabase.example.com/rest/v1/", "anon-key", ""),
      },
      {
        name: "Setup: set by the server, or saved",
        says: "The keys come from the environment",
        on: "setup",
        before: at("connect", {
          supabase_url: "https://supabase.example.com",
          from_env: {
            supabase_url: false,
            anon_key: true,
            service_role_key: true,
            database_url: false,
          },
        }),
      },
      {
        name: "Setup: the saved settings cannot be read",
        on: "setup",
        before: at("connect", { unreadable: true }),
      },
      { name: "Setup: make the tables", on: "setup", before: at("database") },
      {
        name: "Setup: making them",
        lasts: 7000,
        says: "Each sheet says what is done while it is done",
        on: "setup",
        before: at("database"),
        play: (s) => s.press("button", "Set up the database"),
      },
      {
        name: "Setup: a step goes wrong",
        lasts: 4500,
        on: "setup",
        before: () => (at("database")(), (world.migrate = "fails")),
        play: (s) => s.press("button", "Set up the database"),
      },
      {
        name: "Setup: by hand, with SQL to paste",
        lasts: 3500,
        on: "setup",
        before: () => (at("database")(), (world.migrate = "by hand")),
        play: (s) => s.press("button", "Set up the database"),
      },
      { name: "Setup: choose a PIN", on: "setup", before: at("pin") },
      {
        name: "Setup: two PINs that differ",
        on: "setup",
        before: at("pin"),
        play: async (s) => {
          await keys(s, "123456");
          await s.press(".setup-go button", "Continue");
          await s.wait(500);
          await keys(s, "111111");
          await s.press(".setup-go button", "Set the PIN");
        },
      },
      { name: "Setup: what do you like?", on: "setup", before: at("complete") },
      {
        name: "Setup: your feeds",
        on: "setup",
        before: at("complete"),
        play: (s) => s.press(".likes button", /Your feeds/),
      },
      {
        name: "Setup: filling the table",
        lasts: 8000,
        on: "setup",
        before: at("complete"),
        play: (s) => s.press("button", "Fill my table"),
      },
      {
        name: "Setup: a source does not answer",
        lasts: 8000,
        on: "setup",
        before: () => (at("complete")(), (world.library = "one fails")),
        play: (s) => s.press("button", "Fill my table"),
      },
      {
        name: "Setup: the table is set",
        on: "setup",
        before: () => (at("complete")(), history.replaceState(null, "", "/demo/setup?step=done")),
      },
      {
        name: "A PIN that was taken away: a new one",
        on: "setup",
        before: at("pin", { pin_reset: true, reset_pin_env: true }),
      },
      {
        name: "After that: one thing is left",
        on: "setup",
        before: () => (
          at("complete", { reset_pin_env: true })(),
          history.replaceState(null, "", "/demo/setup?step=done")
        ),
      },
    ],
  ],
  [
    "Signing in",
    [
      { name: "Sign in", says: `The demo’s PIN is ${DEMO_PIN}`, on: "signin" },
      { name: "Sign in: a wrong PIN", on: "signin", play: (s) => keys(s, "111111") },
      {
        name: "Sign in: too many tries",
        on: "signin",
        before: () => (world.wrong = 4),
        play: (s) => keys(s, "111111"),
      },
      {
        name: "Sign in: the server is not reached",
        on: "signin",
        before: () => (world.answers = "no"),
      },
    ],
  ],
  [
    "Browse",
    [
      { name: "Browse", through: true, says: "All as it is on an ordinary day" },
      {
        name: "Waiting for it: blank sheets, then dealt",
        lasts: 5000,
        begin: { bare: "unread" },
      },
      {
        name: "New things are dealt on top",
        lasts: 3200,
        play: async (s) => {
          await s.see(".card");
          await s.app.deal({ count: 6 });
        },
      },
      {
        name: "Pulled down, and let go",
        lasts: 4200,
        says: "On a phone a finger does it",
        play: async (s) => {
          await s.see(".card");
          await pull(s, 190);
        },
      },
      {
        name: "Pulled a little, and it springs back",
        play: async (s) => {
          await s.see(".card");
          await pull(s, 70);
        },
      },
      {
        name: "The end: more is dealt under it",
        lasts: 3000,
        play: async (s) => {
          await s.see(".card");
          await down(s, scroller(), 1e5);
          await s.app.deal({ count: 6, below: true });
        },
      },
      {
        name: "Nothing new is ready yet",
        before: () => {},
        play: async (s) => {
          table.deals = "nothing";
          await s.see(".card");
          await s.app.deal({ count: 6 });
        },
      },
      {
        name: "New things were not reached",
        play: async (s) => {
          table.deals = "no answer";
          await s.see(".card");
          await s.app.deal({ count: 6 });
        },
      },
      {
        name: "Done: the card folds and sails off",
        lasts: 4500,
        play: async (s) => {
          await s.see(".card");
          await s.press(`[aria-label="Done with Blood Falls"]`);
        },
      },
      {
        name: "Undo: the boat comes back and unfolds",
        lasts: 3000,
        play: async (s) => {
          await s.see(".card");
          await s.press(`[aria-label="Done with Blood Falls"]`);
          await s.wait(2000);
          await s.press(".toast button", "Undo");
        },
      },
      {
        name: "Pushed off the table",
        lasts: 2600,
        play: async (s) => {
          await s.see(".card");
          await push(s, "Blood Falls", 210);
        },
      },
      {
        name: "Pushed a little, and it springs back",
        play: async (s) => {
          await s.see(".card");
          await push(s, "Blood Falls", 48, 26);
        },
      },
      {
        name: "Undo: it slides back",
        play: async (s) => {
          await s.see(".card");
          await push(s, "Blood Falls", 210);
          await s.wait(1500);
          await s.press(".toast button", "Undo");
        },
      },
      {
        name: "A card is held: its menu",
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ menu: { item: titled(s.app, "SCP-1772").id } });
        },
      },
      {
        name: "The menu goes down again",
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ menu: { item: titled(s.app, "SCP-1772").id } });
          await s.wait(1400);
          (await s.see(".over-away")).dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true }),
          );
        },
      },
      {
        name: "Saved, from its menu: it leaves Browse",
        play: async (s) => {
          await s.see(".card");
          s.app.save(titled(s.app, "Blood Falls").id);
        },
      },
      {
        name: "Carry on, with several begun",
        play: async (s) => {
          await s.see(".card");
          for (const [title, place] of [
            ["Blood Falls", 0.4],
            ["Quiet Days", 0.7],
          ] as const) {
            const { id } = titled(s.app, title);
            s.app.act({ kind: "open", item: id });
            s.app.act({ kind: "place", item: id, place });
          }
        },
      },
      {
        name: "From tab to tab",
        play: async (s) => {
          await s.see(".card");
          for (const tab of ["listen", "saved", "browse"] as const) {
            s.app.view.set({ tab });
            await s.wait(1100);
          }
        },
      },
      {
        name: "SCP: by kind and class",
        play: async (s) => {
          await s.see(".card");
          await s.press(".chip", "SCP");
        },
      },
      {
        name: "You have seen it all",
        begin: { bare: "empty" },
      },
      {
        name: "You have seen it all, with no signal",
        begin: { bare: "empty" },
        play: async (s) => {
          await s.see(".block");
          s.app.view.set({ signal: false });
          s.app.show({ kind: "off" });
        },
      },
      { name: "Nothing is switched on", begin: { bare: "empty", sources: [] } },
    ],
  ],
  [
    "Reading",
    [
      {
        name: "A card opens",
        through: true,
        says: "The card grows into the page",
        play: (s) => openCard(s, "Blood Falls"),
      },
      {
        name: "And closes",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(1500);
          close();
        },
      },
      {
        name: "Closed halfway: it turns round",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(170);
          close();
        },
      },
      {
        name: "An SCP page",
        through: true,
        says: "Its class, and parts that open",
        play: (s) => openCard(s, "SCP-1772"),
      },
      {
        name: "A tale, and its next part",
        play: async (s) => {
          await openCard(s, "Introductory Antimemetics");
          await s.wait(900);
          await down(s, await s.see(".reader-scroll"), 1e5);
        },
      },
      {
        name: "On to the next part",
        lasts: 2600,
        play: async (s) => {
          await openCard(s, "Introductory Antimemetics");
          await s.wait(1300);
          await s.press(".another");
        },
      },
      { name: "A story from a feed", play: (s) => openCard(s, "The last lighthouse keeper’s log") },
      {
        name: "Its text is on its way, and writes itself in",
        lasts: 6000,
        play: async (s) => {
          await s.see(".card");
          await s.app.store.dropTexts([titled(s.app, "The Emu War").id]);
          await openCard(s, "The Emu War");
        },
      },
      {
        name: "Its text did not come",
        lasts: 6000,
        play: async (s) => {
          await s.see(".card");
          table.text = "never";
          await s.app.store.dropTexts([titled(s.app, "The Emu War").id]);
          await openCard(s, "The Emu War");
        },
      },
      {
        name: "Not on this device, and no signal",
        play: async (s) => {
          await s.see(".card");
          table.text = "not here";
          s.app.view.set({ signal: false });
          await s.app.store.dropTexts([titled(s.app, "The Emu War").id]);
          await openCard(s, "The Emu War");
        },
      },
      {
        name: "One that was never fetched",
        lasts: 4500,
        says: "Water, until its paper is cut",
        play: async (s) => {
          await s.see(".card");
          openEntry(s.app, {
            key: "scp:scp-055",
            kind: "scp",
            title: "SCP-055",
            list: null,
            author: null,
            class: "Keter",
            url: "https://example.com/",
            words: null,
            item_id: null,
            state: null,
            finished_at: null,
            at: null,
            minutes: null,
            blurb: null,
          });
        },
      },
      {
        name: "Text size",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(700);
          await s.press(".reader-top .aa");
          await s.wait(600);
          await s.press(".sizes button:last-child");
          await s.wait(600);
          await s.press(".sizes button:last-child");
        },
      },
      {
        name: "Saved with one touch",
        says: "A ribbon drops over the picture",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(900);
          await s.press(".bookmark");
        },
      },
      {
        name: "And taken out again",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(700);
          await s.press(".bookmark");
          await s.wait(1500);
          await s.press(".bookmark");
        },
      },
      {
        name: "Read on, and closed from there",
        says: "The picture comes back behind the text that leaves",
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(900);
          await down(s, await s.see(".reader-scroll"), 1e5);
          await s.wait(500);
          close();
        },
      },
      {
        name: "Done with it, from inside",
        lasts: 3500,
        play: async (s) => {
          await openCard(s, "Blood Falls");
          await s.wait(1300);
          await s.press(".reader-foot .big");
        },
      },
      {
        name: "One that is finished",
        play: async (s) => {
          await s.see(".card");
          s.app.act({ kind: "done", item: titled(s.app, "Blood Falls").id });
          s.app.view.set({ tab: "saved", shelf: "finished" });
          await s.wait(900);
          await openCard(s, "Blood Falls");
        },
      },
    ],
  ],
  [
    "Listen",
    [
      { name: "Listen: the strips slide in", through: true, play: listen },
      {
        name: "Waiting for it: blank strips",
        lasts: 3000,
        begin: { bare: "unread" },
        before: () => {},
        play: async (s) => s.app.view.set({ tab: "listen" }),
      },
      {
        name: "The archive is on its way",
        begin: { episodes: "none", listed: false },
        play: async (s) => s.app.view.set({ tab: "listen" }),
      },
      {
        name: "Your list is empty",
        begin: { listed: false },
        play: async (s) => {
          s.app.view.set({ tab: "listen" });
          await s.wait(400);
          await s.press(".listen .chip", /My list/);
        },
      },
      {
        name: "A download is removed",
        lasts: 3000,
        says: "The water runs out of the strip",
        play: async (s) => {
          await listen(s);
          await s.press(`[aria-label="Remove the download of Three Miles"]`);
          await s.wait(1100);
          await s.press(".episode-act .yes");
        },
      },
      {
        name: "Nothing is downloaded",
        play: async (s) => {
          s.app.shelf.live.set({ all: new Map() });
          await listen(s);
          await s.press(".listen .chip", /^On this/);
        },
      },
      {
        name: "A download: water fills the strip",
        lasts: 9000,
        says: "And the strip jumps when it is here",
        play: async (s) => {
          await listen(s);
          await s.press(`[aria-label^="Download"]`);
        },
      },
      {
        name: "Every way a download can be",
        says: "Waiting, on the server, coming, failed, here, heard",
        play: async (s) => {
          await listen(s);
          const put = (
            number: number,
            step: "wanted" | "server" | "coming" | "failed" | "here",
            part = 0,
          ) =>
            [
              number,
              {
                number,
                step,
                part,
                size: 55e6,
                message: step === "failed" ? "This device has no room for it." : null,
              },
            ] as const;
          s.app.shelf.live.set({
            all: new Map([
              put(550, "wanted"),
              put(513, "server"),
              put(109, "coming", 0.6),
              put(487, "failed"),
              put(218, "here", 1),
            ]),
          });
        },
      },
      {
        name: "An episode is held: its menu",
        play: async (s) => {
          await listen(s);
          s.app.view.set({ menu: { episode: 550 } });
        },
      },
      {
        name: "By year",
        through: true,
        play: async (s) => {
          await listen(s);
          await s.press(".listen .chip", "By year");
        },
      },
      {
        name: "Nothing is called that",
        play: async (s) => {
          await listen(s);
          await s.type("Find an episode", "zebra");
        },
      },
    ],
  ],
  [
    "The player",
    [
      {
        name: "It plays, small, above the bar",
        lasts: 4000,
        says: "On a computer it is always along the bottom",
        play: async (s) => {
          await listen(s);
          await s.app.player.play();
        },
      },
      { name: "The player comes up", through: true, play: player },
      {
        name: "Playing: the paper drifts, and settles",
        play: async (s) => {
          await player(s);
          await s.press(".player .play");
          await s.wait(5000);
          await s.press(".player .play");
        },
      },
      {
        name: "It goes down again",
        play: async (s) => {
          await player(s);
          await s.wait(900);
          close();
        },
      },
      {
        name: "Pulled down with a finger",
        says: "On a phone",
        play: async (s) => {
          await player(s);
          await s.wait(500);
          const top = await s.see(".player-pull");
          await drag(s, top, { x: innerWidth / 2, y: 60 }, { y: 320 }, 22);
        },
      },
      {
        name: "Another place: along the river",
        play: async (s) => {
          await player(s);
          await s.wait(400);
          const river = await s.see(".player .river");
          const box = river.getBoundingClientRect();
          const from = { x: box.left + box.width * 0.42, y: box.top + box.height / 2 };
          await drag(s, river, from, { x: box.width * 0.4 }, 40);
        },
      },
      {
        name: "Faster",
        play: async (s) => {
          await player(s);
          for (let i = 0; i < 3; i++) {
            await s.wait(700);
            await s.press(`.player-top [aria-label^="Speed"]`);
          }
        },
      },
      {
        name: "Asked to play, and nothing is heard yet",
        lasts: 3000,
        play: async (s) => {
          await player(s);
          s.app.player.live.set({ waiting: true });
        },
      },
      {
        name: "Heard further on another device",
        play: async (s) => {
          await player(s);
          s.app.player.live.set({ ask: { here: 640, there: 1390 } });
        },
      },
      {
        name: "Not here yet: it is coming",
        play: async (s) => {
          await listen(s);
          await s.app.listenTo(109, false);
          open(s.app, "player");
        },
      },
      {
        name: "The sound stopped",
        play: async (s) => {
          await player(s);
          s.app.player.live.set({ trouble: "The sound stopped. Press play to go on." });
        },
      },
      {
        name: "Not on this device, and no signal",
        play: async (s) => {
          await player(s);
          s.app.view.set({ signal: false });
          s.app.player.live.set({ trouble: "It is not on this device, and there is no signal." });
        },
      },
      {
        name: "The sleep timer",
        play: async (s) => {
          await player(s);
          await s.press(`.player-top [aria-label="Sleep timer"]`);
        },
      },
      {
        name: "The sleep timer is on",
        play: async (s) => {
          await player(s);
          s.app.player.setSleep({ at: Date.now() + 30 * 60000 });
          await s.wait(300);
          await s.press(`.player-top [aria-label="Sleep timer is on"]`);
        },
      },
      {
        name: "An episode with no parts",
        play: async (s) => {
          await listen(s);
          await s.app.listenTo(355, false);
          open(s.app, "player");
        },
      },
    ],
  ],
  [
    "Saved and search",
    [
      {
        name: "Saved, full",
        through: true,
        play: async (s) => {
          await s.see(".card");
          await shelve(s);
        },
      },
      {
        name: "Saved: one is read, and stays",
        play: async (s) => {
          await s.see(".card");
          await shelve(s);
          await s.wait(1300);
          await s.press(`.tab[data-on] [aria-label="Done with Quiet Days"]`);
        },
      },
      {
        name: "Saved: a card is held",
        play: async (s) => {
          await s.see(".card");
          await shelve(s);
          await s.wait(1100);
          s.app.view.set({ menu: { item: titled(s.app, "SCP-1389").id } });
        },
      },
      { name: "Saved: nothing is there", play: async (s) => s.app.view.set({ tab: "saved" }) },
      {
        name: "Saved: nothing is finished",
        play: async (s) => s.app.view.set({ tab: "saved", shelf: "finished" }),
      },
      { name: "Search opens", play: async (s) => (await s.see(".card"), open(s.app, "search")) },
      {
        name: "And closes again",
        play: async (s) => {
          await s.see(".card");
          open(s.app, "search");
          await s.wait(1400);
          close();
        },
      },
      {
        name: "Search: found, read and removed",
        play: async (s) => {
          await s.see(".card");
          open(s.app, "search");
          await s.wait(700);
          await s.type("Search everything", "antimem");
        },
      },
      {
        name: "Search: it takes a while",
        lasts: 3500,
        play: async (s) => {
          await s.see(".card");
          table.search = "slowly";
          open(s.app, "search");
          await s.wait(700);
          await s.type("Search everything", "zebra");
        },
      },
      {
        name: "Search: nothing is called that",
        play: async (s) => {
          await s.see(".card");
          open(s.app, "search");
          await s.wait(700);
          await s.type("Search everything", "zebra");
        },
      },
      {
        name: "Search with no signal",
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ signal: false });
          open(s.app, "search");
          await s.wait(700);
          await s.type("Search everything", "blood");
        },
      },
    ],
  ],
  [
    "Sources and settings",
    [
      {
        name: "Sources",
        through: true,
        says: "Drag an edge between two colours",
        play: (s) => sources(s),
      },
      {
        name: "More of one: an edge is dragged",
        play: async (s) => {
          await sources(s);
          await s.wait(900);
          const edge = await s.see(".mix-edge");
          const box = edge.getBoundingClientRect();
          const from = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
          await drag(s, edge, from, { x: 38 }, 40);
        },
      },
      {
        name: "A source that does not answer",
        begin: {},
        play: async (s) => {
          const [first, ...rest] = DEMO_SOURCES();
          void s.app.store.ingest({
            seq: 2,
            more: false,
            sources: [
              {
                ...(first as NonNullable<typeof first>),
                last_error: "en.wikipedia.org answered 503.",
              },
              ...rest,
            ],
          });
          await sources(s);
          await s.wait(700);
          await s.press(".sources .row-open", /Unusual Wikipedia/);
        },
      },
      {
        name: "Adding a feed",
        play: async (s) => {
          await sources(s);
          await s.wait(700);
          await s.press("button.add");
          await s.type("Address of a feed or a website", "example.com");
        },
      },
      {
        name: "The browser may clear what is here",
        play: async (s) => {
          s.app.shelf.live.set({ lasting: false });
          await sources(s, "Looks");
        },
      },
      {
        name: "What is asked twice",
        says: "Sign out, and an address that is taken away",
        play: async (s) => {
          await sources(s, "This device");
          await s.press(".group button", "Sign out");
        },
      },
      {
        name: "An API token, just made",
        play: async (s) => {
          await sources(s, "API tokens");
          await s.type("Name of the token", "Shortcuts");
          await s.press(".group button", "Make one");
        },
      },
      {
        name: "Changing the PIN",
        says: `It is ${DEMO_PIN} now`,
        play: async (s) => {
          await sources(s, "PIN");
          await s.press("button", "Change the PIN");
        },
      },
      {
        name: "The lock, switched on",
        play: async (s) => {
          await sources(s, "Lock");
          await s.press(`[aria-label="Lock Cascade"]`);
        },
      },
      {
        name: "The lock, on a device that was signed in before",
        before: () => note("lock", null),
        play: async (s) => {
          await sources(s, "Lock");
          await s.press(`[aria-label="Lock Cascade"]`);
        },
      },
      { name: "The way to Connection", play: (s) => sources(s, "Connection") },
      {
        name: "Connection, watched",
        through: true,
        says: "A boat goes over with each question",
        play: connection,
      },
      {
        name: "Connection: between the server and Supabase",
        play: async (s) => {
          await connection(s);
          await s.wait(900);
          await s.press(".segments.two button:last-child");
        },
      },
      {
        name: "Connection: a story changed on another device",
        lasts: 3500,
        play: async (s) => {
          await connection(s);
          for (const path of ["cr_states saved ", "cr_listens  iPhone"]) {
            await s.wait(1600);
            const at = Date.now();
            watch.live = { on: true, heard: watch.live.heard + 1, last: at };
            log({ at, method: "LIVE", path, status: null, ms: 0 });
          }
        },
      },
      {
        name: "Connection, tested",
        lasts: 2600,
        play: async (s) => {
          await connection(s);
          await s.press("button", "Test the connection");
          await s.wait(900);
          await down(s, await s.see(".watched"), 1e5);
        },
      },
      {
        name: "Connection: the tables are behind",
        says: "And they have to be updated by hand",
        before: () => {
          world.connection = { schema_version: 2 };
          world.migrate = "by hand";
        },
        play: async (s) => {
          await connection(s);
          await s.press("button", "Update the tables");
          await s.wait(2300);
          await down(s, await s.see(".watched"), 1e5);
        },
      },
      {
        name: "Connection: Supabase does not answer",
        lasts: 4000,
        before: () => {
          world.connection = { reachable: false, schema_version: null, reset_pin_env: true };
          world.traffic = "no answer";
        },
        play: connection,
      },
      {
        name: "Connection: the server is not reached",
        lasts: 4500,
        play: async (s) => {
          await connection(s);
          await s.wait(1800);
          world.answers = "no";
          s.app.view.set({ signal: false });
        },
      },
    ],
  ],
  [
    "Signal and notices",
    [
      {
        name: "No signal: the boat drops anchor",
        lasts: 3500,
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ signal: false });
          s.app.show({ kind: "off" });
        },
      },
      {
        name: "Back online: what was done is sent",
        lasts: 3500,
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ signal: false });
          s.app.show({ kind: "off" });
          await s.wait(2600);
          s.app.view.set({ signal: true });
          s.app.show({ kind: "on", sent: 3, fresh: 5 });
        },
      },
      {
        name: "Back online, with nothing to send",
        play: async (s) => {
          await s.see(".card");
          s.app.show({ kind: "on", sent: 0, fresh: 0 });
        },
      },
      {
        name: "The server has trouble",
        play: async (s) => {
          await s.see(".card");
          s.app.show({ kind: "trouble", text: "Could not reach Supabase. Try again in a moment." });
        },
      },
      {
        name: "A word at the bottom",
        play: async (s) => {
          await s.see(".card");
          s.app.say("Kept on this device");
        },
      },
      {
        name: "A new version of the app",
        says: "It stays until it is answered. An app nobody has touched yet takes it by itself",
        play: async (s) => {
          await s.see(".card");
          s.app.say("There is a new version", () => s.app.hush(), "Reload");
        },
      },
      {
        name: "This device was signed out",
        play: async (s) => {
          await s.see(".card");
          s.app.view.set({ signedOut: true });
          await s.see(".signed-out");
        },
      },
    ],
  ],
  [
    "The lock",
    [
      { name: "Locked", says: `The demo’s PIN is ${DEMO_PIN}`, before: locked() },
      {
        name: "Locked: the right PIN, and it opens",
        before: locked(),
        play: async (s) => {
          await s.wait(700);
          await keys(s, DEMO_PIN);
        },
      },
      {
        name: "Locked: a wrong PIN",
        before: locked(),
        play: async (s) => {
          await s.wait(700);
          await keys(s, "111111");
        },
      },
      {
        name: "Locked: too many tries",
        before: locked(() => updateLock({ fails: 4 })),
        play: async (s) => {
          await s.wait(700);
          await keys(s, "111111");
        },
      },
      {
        name: "Locked: the PIN was changed elsewhere",
        says: "Six digits and Open; with no signal the old one is asked for",
        before: locked(() => {
          updateLock({ stale: true, version: 0 });
          world.answers = "no";
        }),
        play: async (s) => {
          await s.wait(700);
          await keys(s, "111111");
          await s.press(".keys button", "Open");
        },
      },
      {
        name: "Out of sight: hidden from the open apps",
        says: "For three seconds",
        play: async (s) => {
          await s.see(".card");
          document.documentElement.dataset.lock = "cover";
          await s.wait(3000);
          delete document.documentElement.dataset.lock;
        },
      },
    ],
  ],
  [
    "Day and night",
    [
      {
        name: "Night rises over the page",
        lasts: 2600,
        play: async (s) => {
          await s.see(".card");
          s.app.settings({ theme: "day" });
          await s.wait(700);
          s.app.settings({ theme: "night" });
        },
      },
      {
        name: "And day",
        lasts: 2600,
        play: async (s) => {
          await s.see(".card");
          s.app.settings({ theme: "night" });
          await s.wait(700);
          s.app.settings({ theme: "day" });
        },
      },
      {
        name: "As the phone",
        play: async (s) => {
          await s.see(".card");
          s.app.settings({ theme: "system" });
        },
      },
    ],
  ],
  [
    "By night",
    [
      { name: "Night: Browse", through: true },
      { name: "Night: a story", play: (s: Stage) => openCard(s, "Blood Falls"), through: true },
      { name: "Night: an SCP page", play: (s: Stage) => openCard(s, "SCP-1772"), through: true },
      { name: "Night: a tale", play: (s: Stage) => openCard(s, "Introductory Antimemetics") },
      {
        name: "Night: a card is held",
        play: async (s: Stage) => {
          await s.see(".card");
          s.app.view.set({ menu: { item: titled(s.app, "SCP-1772").id } });
        },
      },
      { name: "Night: Listen", play: listen, through: true },
      { name: "Night: the player", play: player, through: true },
      {
        name: "Night: Saved",
        play: async (s: Stage) => {
          await s.see(".card");
          await shelve(s);
        },
      },
      {
        name: "Night: Search",
        play: async (s: Stage) => {
          await s.see(".card");
          open(s.app, "search");
          await s.wait(700);
          await s.type("Search everything", "antimem");
        },
      },
      { name: "Night: Sources", play: (s: Stage) => sources(s), through: true },
      { name: "Night: Connection", play: connection, through: true },
      {
        name: "Night: no signal",
        play: async (s: Stage) => {
          await s.see(".card");
          s.app.view.set({ signal: false });
          s.app.show({ kind: "off" });
        },
      },
      { name: "Night: locked", before: locked() },
      { name: "Night: signing in", on: "signin" as const },
      { name: "Night: setup", on: "setup" as const, before: at("connect") },
      {
        name: "Night: filling the table",
        on: "setup" as const,
        before: at("complete"),
        play: (s: Stage) => s.press("button", "Fill my table"),
        lasts: 5000,
      },
    ].map((scene) => ({ ...scene, theme: "night" as const })),
  ],
];
