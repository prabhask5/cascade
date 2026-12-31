// The journeys: all of Cascade, as somebody comes by it. Each is one walk through the app from where it is
// opened, and gets everywhere by pressing what is on the page; nothing jumps. What goes wrong in life goes
// wrong on the way. Everything Cascade can show is in one of them, once by day, and the walk by night has
// all of the look again.
//
// A new screen, movement or message gets its moment here, where it would happen: a test plays them all, and
// says what the app can show and none of them does (tests/e2e/shown.spec.ts).
import type { App } from "@/lib/client/app";
import { close } from "@/lib/client/go";
import { updateLock } from "@/lib/client/lock";
import { place } from "@/lib/client/place";
import { watch } from "@/lib/client/watch";
import { type Begin, itemOf, type Sample } from "@/lib/demo/app";
import { forward } from "@/lib/demo/clock";
import { MORE } from "@/lib/demo/more";
import type { Sound } from "@/lib/demo/sound";
import { viewersTheme } from "@/lib/demo/door";
import {
  dealtElsewhere,
  elsewhere,
  fromElsewhere,
  inHand,
  items,
  keep,
  PASSCODE,
  signal,
  sources,
  world,
} from "@/lib/demo/world";
import { film, passesBy, sky } from "./films";
import {
  all,
  beside,
  choose,
  code,
  drag,
  gone,
  holdDown,
  isWide,
  key,
  lift,
  named,
  press,
  pull,
  read,
  rest,
  see,
  settled,
  sight,
  told,
  until,
  write,
} from "./hand";
import { type Opening, opens, type Page } from "./player";

interface Moment {
  /** The part of the journey that begins with it. */
  part?: string;
  /** Said at the top of the page while it happens. */
  says: string;
  does?: () => unknown;
  /** What a jump to further on does in its place, where that comes to the same (see player.ts). */
  passed?: () => unknown;
  /** How long it is looked at when nothing moves any more. */
  hold?: number;
  /** Only a phone has it, or only a computer. */
  touch?: boolean;
  wide?: boolean;
}
export interface Journey {
  name: string;
  about: string;
  /** Where it is opened, with what. */
  on?: Page;
  begin?: Begin;
  before?: Opening["before"];
  night?: boolean;
  moments: Moment[];
}

// ── where things are ───────────────────────────────────────────────────────
const app = () => (window as unknown as { cascade: App }).cascade;
/** It leaves nothing behind: whoever is on the way to somewhere else passes it over. */
const nothing = () => undefined;
const tab = async (name: "Browse" | "Listen" | "Saved") => {
  await press([isWide() ? ".side button" : ".bar button", name]);
  await settled();
};
const TITLE = ":is(.card-title, .carry-text strong)";
const card = (title: string) =>
  until(
    () =>
      all(".tab[data-on] :is(.card, .carry-card)").find(
        (each) => each.querySelector(TITLE)?.textContent === title,
      ),
    `card ${title}`,
  );
/** The card at the top left: whatever becomes of it is well in sight. */
const first = async () => {
  await see(".tab[data-on] .card");
  await settled();
  const line = all(".tab[data-on] .stick").at(-1)?.getBoundingClientRect().bottom ?? 0;
  const at = (el: Element) => {
    const { top, left } = el.getBoundingClientRect();
    return (top < line ? 1e6 : 0) + top + left;
  };
  return all(".tab[data-on] .card").sort((a, b) => at(a) - at(b))[0] as HTMLElement;
};
const openCard = async (title: string) => {
  const at = await card(title);
  await press(at.querySelector(":is(.card-open, .carry-text, button)") as Element);
  await see(".reader");
};
const back = async () => {
  await named("Back", ".reader-top");
  await gone(".reader");
};
const strip = (title: string) => see([".episode", new RegExp(title)]);
const openStrip = async (title: string) => {
  await press((await strip(title)).querySelector(".episode-open") as Element);
  await see(".player");
};
const openPlayer = async () => {
  await press(isWide() ? ".desk-name" : ".mini > button");
  await see(".player");
};
const foldPlayer = async () => {
  await named("Fold it down", ".player");
  await gone(".player");
};
const searching = async () => {
  await (isWide() ? press([".side button", "Search"]) : named("Search", ".head"));
  await see('[aria-label="Search everything"]');
};
const FIND = "Search everything";
/** Settings, and one of its pages. */
const settings = async () => {
  await (isWide() ? press([".side button", "Settings"]) : named("Settings", ".head"));
  await see('[aria-label="Settings"] .row');
  await settled();
};
const row = (name: string) =>
  until(
    () => all(".panel .row").find((each) => each.querySelector("strong")?.textContent === name),
    `row ${name}`,
  );
const to = async (name: string, title = name) => {
  await press(await row(name));
  await see([".panel h1", title]);
  await settled();
};
/** Back to the page this one was opened from. */
const out = async () => {
  await press(all(".panel .set-back button").at(-1) ?? ".set-back button");
  await settled();
};
const answer = (verb: string) => press([".asking .key", verb]);
const story = (title: string) => {
  const found = items().find((each) => each.title === title);
  if (!found) throw new Error(`There is no story ${title}.`);
  return found.id;
};
/** Stories that nobody has seen here yet. */
const newer = (many: number) =>
  MORE.filter(([, title]) => !items().some((each) => each.title === title))
    .slice(-many)
    .map((each: Sample, i) => ({
      ...itemOf(each, 70 + i),
      dealt: Date.now() + i,
      at: new Date().toISOString(),
    }));
/** Its text did not come along, and is fetched when it is opened. */
const notHere = async (title: string) => {
  world.bare = [story(title)];
  await app().store.dropTexts([story(title)]);
};
const putAway = () => named("Put this away", ".message");
const top = () => all(".tab[data-on] .page")[0]?.scrollTo({ top: 0, behavior: "smooth" });
/** The sound that plays, for what becomes of it. */
const sound = () => (app().player as unknown as { audio: Sound | null }).audio;
/** A file is chosen: the phone's own window for it is the phone's, and is not shown. */
const file = async (label: string, name: string, words: string) => {
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  await press(input?.closest("label") as Element);
  const chosen = new DataTransfer();
  chosen.items.add(new File([words], name));
  if (!input) return;
  input.files = chosen.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
/** The next tries are not waited for. */
const waited = () => forward(31_000);
const setUp = ".setup h1";

// ── a new Cascade ──────────────────────────────────────────────────────────
const SETUP: Journey = {
  name: "Setting it up",
  about: "A new Cascade on your own server, and what you like.",
  on: "setup",
  before: () => {
    world.setup = { stage: "connect", secret_from: "file" };
    world.migrate = "fails";
  },
  moments: [
    {
      part: "Where it lives",
      says: "Cascade keeps everything in your own Supabase. It asks where that is.",
      does: async () => {
        await write("Supabase address", "supabase", { leave: true });
        await see([".entry em", /not an address/]);
      },
      hold: 2400,
    },
    {
      says: "That was no address. This is one, and the first of its keys.",
      does: async () => {
        await write("Supabase address", "https://supabase.example.com", { instead: true });
        await write("Publishable key (anon)", "eyJhbGciOi.anon");
      },
      hold: 700,
    },
    {
      says: "Each is looked at as you leave it. This one is the same key again.",
      does: async () => {
        await write("Secret key (service role)", "eyJhbGciOi.anon", { leave: true });
        await see([".entry em", /publishable key again/]);
      },
      hold: 2600,
    },
    {
      part: "A wrong key",
      says: "Then it tries all of it. One of the keys is refused, and it says which.",
      does: async () => {
        await write("Secret key (service role)", "eyJhbGciOi.wrong", {
          instead: true,
          leave: true,
        });
        await key("Connect", ".setup");
        await see([".setup-said", /did not accept the secret key/]);
      },
      hold: 2800,
    },
    {
      says: "Where the tables need it, there is one more field. This Supabase does not.",
      passed: nothing,
      does: async () => {
        await press(".setup-more");
        await rest(1900);
        await press(".setup-more");
      },
      hold: 600,
    },
    {
      part: "Making the tables",
      says: "The right key. It ticks off what works, and a table goes wrong.",
      does: async () => {
        await write("Secret key (service role)", "eyJhbGciOi.right", {
          instead: true,
          leave: true,
        });
        await key("Connect", ".setup");
        await see([".setup-said", /permission denied/], 20);
      },
      hold: 2600,
    },
    {
      says: "Tried again, it goes on from there, and all four are ticked.",
      does: async () => {
        world.migrate = "well";
        await key("Connect", ".setup");
        await see([setUp, "Choose a passcode"], 30);
      },
      hold: 1200,
    },
    {
      part: "A passcode",
      says: "Six digits, and then once more. The second time you slip.",
      does: async () => {
        await code(PASSCODE);
        await see([setUp, "Once more"]);
        await code("123465");
        await see([".code-said", /another one/]);
      },
      hold: 1600,
    },
    {
      says: "The same one twice this time.",
      does: async () => {
        await code(PASSCODE);
        await see([setUp, "Once more"]);
        await code(PASSCODE);
        await see([setUp, "Add a passkey?"], 20);
      },
      hold: 2400,
    },
    {
      part: "A passkey, or not",
      says: "Your face can open it, too. The phone asks, and you close that again.",
      passed: () => key("Not now", ".setup"),
      does: async () => {
        world.face = "no";
        await key("Add a passkey", ".setup");
        await rest(1600);
        await until(() => !all(".setup [aria-disabled]").length, "end of the phone’s question");
        world.face = "well";
        await key("Not now", ".setup");
        await see([setUp, "What do you like?"]);
      },
      hold: 1800,
    },
    {
      says: "You look back. Nothing of it is lost.",
      passed: nothing,
      does: async () => {
        await named("Back", ".setup");
        await see([setUp, "Choose a passcode"]);
        await rest(1200);
        await named("Back", ".setup");
        await see([setUp, "Where does your table stand?"]);
        await rest(1600);
        await key("Connect", ".setup");
        await see([setUp, "Choose a passcode"], 30);
        await code(PASSCODE);
        await see([setUp, "Once more"]);
        await code(PASSCODE);
        await see([setUp, "Add a passkey?"], 20);
        await key("Not now", ".setup");
        await see([setUp, "What do you like?"]);
      },
    },
    {
      part: "What you like",
      says: "Tales are not for you. A feed of your own comes along.",
      does: async () => {
        await named("SCP tales", ".setup");
        await rest(500);
        await press(".setup-more");
        await write("Addresses of feeds or websites", "fieldnotes.example", { leave: true });
      },
      hold: 1800,
    },
    {
      says: "The table is set: sheet by sheet, while a boat waits on top.",
      does: async () => {
        await sight(await see([".setup button", "Fill my table"]));
        await key("Fill my table", ".setup");
        await see(".layers");
        lift();
        await gone(".layers");
      },
      hold: 100,
    },
    {
      part: "The first time",
      says: "Cascade opens on this phone for the first time. The boat goes down the falls.",
      does: async () => {
        await see(".cascade", 20);
        await gone(".cascade");
        await see(".card");
      },
      hold: 2800,
    },
  ],
};

// ── browse ─────────────────────────────────────────────────────────────────
const MORNING: Journey = {
  name: "A morning at the table",
  about: "Cards, cut fresh, and what you do with them.",
  before: sky,
  moments: [
    {
      part: "Opening it",
      says: "You start Cascade. The boat goes through the wave, and you are at the table.",
      passed: nothing,
      does: async () => {
        await film();
      },
      hold: 1500,
    },
    {
      says: "On a slow day there are blank sheets first, and then the cards are dealt.",
      does: async () => {
        await opens("app", { same: true, slow: 2600 });
        await see(".card .art", 20);
      },
      passed: nothing,
      hold: 1800,
    },
    { says: "Everything here is on the phone already.", does: () => read(2), passed: nothing },
    {
      part: "Only one kind",
      says: "SCP only. Then only the safe ones.",
      does: async () => {
        await key("SCP", ".stick");
        await rest(1500);
        await press([".second .chip", /Safe/]);
      },
      hold: 1800,
    },
    {
      says: "Under the table is the whole library. Any page of it opens.",
      passed: nothing,
      does: async () => {
        await key("Any class", ".second");
        await rest(500);
        await sight(await see(".card.plain"));
        await rest(1200);
        await press([".segments button", /^Tales/]);
        await rest(1300);
        await press([".segments button", /^Groups/]);
        await rest(1300);
        await press([".segments button", /^Pages/]);
      },
    },
    {
      says: "And everything again.",
      does: async () => {
        await key("All", ".stick");
      },
    },
    {
      part: "New ones",
      says: "Pulled a little, the water springs back.",
      touch: true,
      passed: nothing,
      does: () => pull(70),
      hold: 900,
    },
    {
      says: "Pulled down far enough, it brings new stories.",
      touch: true,
      does: async () => {
        const before = items().length;
        await pull(190);
        await until(() => items().length > before, "new story");
        await rest(900);
      },
      hold: 2400,
    },
    {
      part: "More of them",
      says: "New stories are dealt on top.",
      wide: true,
      does: async () => {
        const before = items().length;
        void app().deal({ count: 6 });
        await until(() => items().length > before, "new story");
        await rest(900);
      },
      hold: 2400,
    },
    {
      part: "Done, and undone",
      says: "Done with one. Its card folds into a boat and sails off.",
      does: async () => {
        await press((await first()).querySelector(".card-done") as Element);
        await told(/Undo/);
        await rest(1300);
      },
      hold: 1400,
    },
    {
      says: "Undo: it comes back, and unfolds.",
      does: () => key("Undo", ".message"),
      hold: 2400,
    },
    {
      says: "Pushed only a little, a card springs back.",
      touch: true,
      passed: nothing,
      does: async () => drag(await first(), { x: 46, ms: 600, from: [0.4, 0.3] }),
      hold: 900,
    },
    {
      says: "Under a mouse a card has a cross, too: it slides off the table. And back it comes.",
      wide: true,
      does: async () => {
        await press((await first()).querySelector(".card-x") as Element);
        await told(/Removed/);
        await rest(1500);
        await key("Undo", ".message");
      },
      hold: 2000,
    },
    {
      says: "Pushed further, it slides off the table. And back it comes.",
      touch: true,
      does: async () => {
        const el = await first();
        await drag(el, { x: el.offsetWidth, ms: 520, stay: 60, from: [0.3, 0.3] });
        await told(/Removed/);
        await rest(1500);
        await key("Undo", ".message");
      },
      hold: 2000,
    },
    {
      part: "What a card can do",
      says: "Held, it shows what can be done with it. A touch beside it, and that goes.",
      passed: nothing,
      does: async () => {
        await holdDown((await first()).querySelector(".card-open") as Element);
        await see(".choices");
        await rest(2200);
        await beside();
        await gone(".sheet");
      },
      hold: 900,
    },
    {
      says: "Saved, it leaves the table and waits in Saved.",
      does: async () => {
        await holdDown((await first()).querySelector(".card-open") as Element);
        await press([".choices button", /^Save it/]);
        await told(/It stays until/);
      },
      hold: 2400,
    },
    {
      part: "To the end, and beyond",
      says: "At the end of the table, more is put under it.",
      does: async () => {
        const before = items().length;
        await read(12, false);
        await until(() => items().length > before, "more", 9).catch(async () => {
          await key("More", ".end-more").catch(nothing);
        });
        await rest(900);
        await read(1, false);
      },
      hold: 1500,
    },
    {
      says: "Browse, touched again, goes back up.",
      does: async () => {
        await tab("Browse");
        await rest(900);
      },
    },
    {
      part: "From tab to tab",
      says: "Listen, Saved with the story you just put there, and back.",
      does: async () => {
        await tab("Listen");
        await rest(1700);
        await tab("Saved");
        await rest(1900);
        await tab("Browse");
      },
      hold: 1500,
    },
  ],
};

// ── reading ────────────────────────────────────────────────────────────────
const READING: Journey = {
  name: "Reading",
  about: "A story from the first line to the last.",
  moments: [
    {
      part: "A card opens",
      says: "The card grows into its page.",
      does: () => openCard("Blood Falls"),
      hold: 2200,
    },
    {
      says: "Closed at once, it turns round on its way, and is a card again.",
      passed: back,
      does: async () => {
        await back();
        await rest(700);
        await press((await card("Blood Falls")).querySelector(".card-open") as Element);
        await rest(170);
        close();
        await gone(".reader");
      },
      hold: 1200,
    },
    {
      part: "Your letters",
      says: "Opened again. Two steps larger, and as they were.",
      does: async () => {
        await openCard("Blood Falls");
        await rest(600);
        await press(".reader-top .aa");
        await see(".sizes");
        for (const step of ["Larger", "Larger", "Smaller", "Smaller"]) {
          await named(step, ".sizes");
          await rest(600);
        }
        await press(".reader-top .aa");
      },
      hold: 900,
    },
    {
      part: "Saved",
      says: "The bookmark saves it. Touched again, it is taken out.",
      passed: nothing,
      does: async () => {
        await press(".bookmark");
        await rest(2300);
        await press(".bookmark");
      },
      hold: 1800,
    },
    {
      says: "Down to the end. The river at the foot says how much is left.",
      does: async () => {
        await read(4, false);
        await rest(900);
        await back();
      },
      hold: 1500,
    },
    {
      part: "An SCP page",
      says: "It has its class, and parts that open and close.",
      passed: nothing,
      does: async () => {
        await openCard("SCP-1772");
        await rest(1500);
        await press(".prose summary");
        await rest(1100);
        await press(".prose summary");
        await read(3, false);
        await rest(700);
        await back();
      },
      hold: 1200,
    },
    {
      part: "A tale in parts",
      says: "At its end is the next part. On to it, without going back first.",
      does: async () => {
        await openCard("Introductory Antimemetics");
        await see(".another");
        await rest(1300);
        await press(".another");
        await see([".reader h1", /Unforgettable/], 20);
        await see(".reader .prose p", 20);
      },
      hold: 2400,
    },
    { says: "Back to the table. Both are on it.", does: back, hold: 1500 },
    {
      part: "Done with it",
      says: "A story from a feed, read to its end. The page folds up and sails off.",
      does: async () => {
        await openCard("The last lighthouse keeper’s log");
        await rest(1200);
        await read(3, false);
        await press(".reader-foot .big");
        await gone(".reader");
        await rest(1200);
      },
      hold: 2200,
    },
    {
      part: "Begun, and left",
      says: "One whose text is not here yet. It writes itself in when it comes.",
      does: async () => {
        await notHere("The Emu War");
        await openCard("The Emu War");
        await see(".reader .prose p", 20);
      },
      hold: 2400,
    },
    {
      says: "Left in the middle, it waits at the top: Carry on.",
      does: async () => {
        const at = story("The Emu War");
        const box = all(".reader-scroll")[0];
        await read(0.4, false);
        app().act({ kind: "place", item: at, place: Math.max(0.35, box ? 0.35 : 0) });
        await back();
        top();
        for (const [title, how] of [
          ["Quiet Days", 0.7],
          ["Toynbee tiles", 0.2],
        ] as const) {
          app().act({ kind: "open", item: story(title) });
          app().act({ kind: "place", item: story(title), place: how });
        }
        await see(".carry-card");
        await rest(1400);
        const last = all(".carry-card").at(-1);
        if (last) await sight(last);
      },
      hold: 2200,
    },
  ],
};

// ── no signal ──────────────────────────────────────────────────────────────
const SUBWAY: Journey = {
  name: "On the subway",
  about: "No signal, and everything still here.",
  moments: [
    {
      part: "Into the tunnel",
      says: "The signal goes. It says so once, the colours calm down, and a small sign stays.",
      does: async () => {
        await see(".card");
        signal(false);
        await told(/No signal/);
        await see(".no-signal");
      },
      hold: 2400,
    },
    {
      says: "What is here opens as ever.",
      passed: nothing,
      does: async () => {
        await openCard("Blood Falls");
        await rest(500);
        await read(1);
        await back();
      },
      hold: 900,
    },
    {
      part: "What you do is kept",
      says: "Done with one, and one is saved. The sign counts what waits.",
      does: async () => {
        await named("Done with SCP-1772").catch(() => named("Remove SCP-1772"));
        await rest(1500);
        await holdDown((await card("Toynbee tiles")).querySelector(".card-open") as Element);
        await press([".choices button", /^Save it/]);
        await see([".no-signal", /waiting/], 20);
      },
      hold: 2200,
    },
    {
      part: "What is not here",
      says: "A story that was not fetched says so, and can be saved for later.",
      passed: nothing,
      does: async () => {
        await notHere("The Emu War");
        await openCard("The Emu War");
        await see(".reader .trouble", 20);
        await rest(2600);
        await back();
      },
      hold: 900,
    },
    {
      says: "Search looks through what is on the phone.",
      passed: nothing,
      does: async () => {
        await searching();
        await write(FIND, "blood", { leave: true });
        await rest(2200);
        await (isWide() ? tab("Browse") : named("Back", ".panel .head"));
        await gone(".panel");
      },
      hold: 700,
    },
    {
      says: "Fetching now for the ride: too late. What is here is here.",
      passed: nothing,
      does: async () => {
        await settings();
        await to(`On this ${place()}`);
        await key("Fetch now for a ride", ".panel");
        await told(/What is here is here/);
        await rest(1900);
        await tab("Browse");
        await gone(".panel");
      },
      hold: 500,
    },
    {
      says: "An episode that is not here cannot play. One that is asked for waits for signal.",
      does: async () => {
        await tab("Listen");
        await openStrip("Harper High");
        await see([".player-sheet .from", /no signal/], 20);
        await rest(2300);
        await foldPlayer();
        await named("Download Act V");
      },
      hold: 1800,
    },
    {
      part: "Closed and opened",
      says: "You close Cascade and open it again. All of it is still here.",
      does: async () => {
        await opens("app", { same: true });
        await see(".card", 20);
        await see(".no-signal", 20);
        await tab("Browse");
      },
      hold: 2400,
    },
    {
      part: "Out of the tunnel",
      says: "Back online. What you did is sent, and what was asked for comes.",
      does: async () => {
        signal(true);
        await told(/Back online/);
      },
      hold: 3000,
    },
    {
      says: "A short tunnel. There was nothing to send.",
      does: async () => {
        signal(false);
        await told(/No signal/);
        await rest(1400);
        signal(true);
        await told(/Back online/);
      },
      hold: 2600,
    },
  ],
};

// ── listening ──────────────────────────────────────────────────────────────
const ARCHIVE: Journey = {
  name: "Something to listen to",
  about: "An episode, looked for and found.",
  begin: { here: [904, 513] },
  moments: [
    {
      part: "The archive",
      says: "Listen. Before the list is read there are blank strips. Then they slide in.",
      does: async () => {
        await opens("app", { same: true, slow: 3400 });
        await press([isWide() ? ".side button" : ".bar button", "Listen"]);
        await see(".episode", 20);
      },
      hold: 1800,
    },
    {
      says: "Every episode there is, year by year.",
      passed: nothing,
      does: async () => {
        await key("By year", ".listen");
        await rest(1200);
        await read(2);
      },
      hold: 700,
    },
    {
      part: "Looked for",
      says: "Nothing is called that. This one is.",
      does: async () => {
        await write("Find an episode", "zebra");
        await rest(1500);
        await write("Find an episode", "miles", { instead: true, leave: true });
      },
      hold: 1600,
    },
    {
      part: "A download",
      says: "First your server gets it, and then it comes. Water fills the strip.",
      does: async () => {
        await named("Download Three Miles");
        lift();
        await see([".episode", /Three Miles.*on this/], 30);
      },
      hold: 1800,
    },
    {
      says: "Held, it can be kept for good, or put on your list.",
      does: async () => {
        await holdDown((await strip("Three Miles")).querySelector(".episode-open") as Element);
        await see(".choices");
        await rest(2300);
        await press([".choices button", /^Keep on this/]);
        await told(/Kept on this/);
      },
      hold: 1600,
    },
    {
      says: "Heard, it has its check mark, and goes a day later after all.",
      does: async () => {
        await holdDown((await strip("Three Miles")).querySelector(".episode-open") as Element);
        await press([".choices button", /^Heard it/]);
        await rest(1200);
        await holdDown((await strip("Three Miles")).querySelector(".episode-open") as Element);
        await see([".choices strong", "Not heard after all"]);
        await rest(1900);
        await press([".choices button", /^Let it go/]);
        await told(/a day after it is heard/);
      },
      hold: 1500,
    },
    {
      says: "Removed by its menu, too. And one that is on no list is put on yours.",
      passed: nothing,
      does: async () => {
        await holdDown((await strip("Three Miles")).querySelector(".episode-open") as Element);
        await press([".choices button", /^Remove from this/]);
        await told(/Removed from this device/);
        await rest(1300);
        await write("Find an episode", "word", { instead: true, leave: true });
        await holdDown((await strip("There’s a Word")).querySelector(".episode-open") as Element);
        await see([".choices strong", "Put on My list"]);
        await rest(1500);
        await press([".choices button", /^Put on My list/]);
        await write("Find an episode", "", { instead: true, leave: true });
      },
      hold: 1300,
    },
    {
      part: "Let go again",
      says: "The bin asks on the spot, and the water runs out of the strip.",
      does: async () => {
        await key(/^My list/, ".listen");
        await named("Remove the download of 129 Cars");
        await rest(1500);
        await key("Remove", ".episode-act");
      },
      hold: 2200,
    },
    {
      part: "When it does not come",
      says: "One the show no longer gives, and one there is no room for.",
      passed: nothing,
      does: async () => {
        world.sound = "not there";
        await named("Download Act V");
        await see([".episode", /did not give it/], 20);
        world.sound = "no room";
        await named("Download 129 Cars");
        await see([".episode", /no room/], 20);
        world.sound = "well";
      },
      hold: 2400,
    },
    {
      part: "Stopped on the way",
      says: "One that is coming can be stopped.",
      does: async () => {
        await holdDown((await strip("Notes on Camp")).querySelector(".episode-open") as Element);
        await rest(1300);
        await press([".choices button", /^Download/]);
        await see('.episode [aria-label$="Stop?"]', 20);
        await rest(700);
        await press('.episode [aria-label$="Stop?"]');
        await press([".choices button", /^Stop the download/]);
      },
      hold: 1500,
    },
    {
      says: "What is on this phone, by itself.",
      does: () => key(/^On this/, ".listen"),
      hold: 1800,
    },
  ],
};

const HOME: Journey = {
  name: "On the way home",
  about: "Listening on one device, and going on with another.",
  begin: { here: [904, 550, 513] },
  moments: [
    {
      part: "Play",
      says: "It goes on where you left it, small, above the bar.",
      does: async () => {
        await tab("Listen");
        await press(isWide() ? '.desk-player [aria-label="Play"]' : '.mini [aria-label="Play"]');
        lift();
      },
      hold: 2800,
    },
    {
      says: "Touched, it unfolds into the player. The paper drifts while it plays.",
      does: openPlayer,
      hold: 3600,
    },
    {
      part: "Another place",
      says: "Along the river. Or straight to a part, or half a minute on.",
      does: async () => {
        await drag(".player .river", { from: [0.42, 0.5], x: 120, ms: 1400, stay: 400 });
        await rest(900);
        await press([".acts button", /Homo se Dice/]);
        await rest(1100);
        await named("Forward 30 seconds", ".player");
        await rest(400);
        await named("Back 15 seconds", ".player");
      },
      hold: 1500,
    },
    {
      part: "Faster, or to sleep",
      says: "A little faster with each touch.",
      passed: nothing,
      does: async () => {
        for (let i = 0; i < 3; i++) {
          await press('.player-top [aria-label^="Speed"]');
          await rest(450);
        }
      },
      hold: 900,
    },
    {
      says: "In half an hour it stops by itself. Or not, after all.",
      passed: nothing,
      does: async () => {
        await named("Sleep timer", ".player-top");
        await see(".choices");
        await rest(1900);
        await press([".choices button", /^In 30 minutes/]);
        await gone(".sheet");
        await rest(900);
        await named("Sleep timer is on", ".player-top");
        await rest(1900);
        await press([".choices button", /^Do not stop/]);
        await gone(".sheet");
      },
      hold: 700,
    },
    {
      says: "Paused, the paper settles. Further down is what it is about.",
      does: async () => {
        await named("Pause", ".player");
        await rest(1500);
        await read(3);
      },
      hold: 700,
    },
    {
      part: "Folded down",
      says: "Small again.",
      does: foldPlayer,
      hold: 1400,
    },
    {
      says: "It goes down under a finger as well.",
      touch: true,
      passed: nothing,
      does: async () => {
        await openPlayer();
        await rest(900);
        await drag(".player-pull", { from: [0.5, 0.35], y: 330, ms: 800, stay: 120 });
        await gone(".player");
      },
      hold: 1400,
    },
    {
      part: "Further on the iPad",
      says: "You went on with it on the iPad. It says so, and goes there if you like.",
      does: async () => {
        await openPlayer();
        elsewhere({
          kind: "listen",
          number: 904,
          second: 2610,
          duration: 3180,
          device: "iPad",
          base: "9999",
        });
        await told(/further on the iPad/);
        await rest(2300);
        await key("Go there", ".message");
      },
      hold: 1800,
    },
    {
      says: "Another episode was heard further than where it stands. From here, or from there?",
      passed: foldPlayer,
      does: async () => {
        await foldPlayer();
        elsewhere(
          { kind: "listen", number: 550, second: 1840, duration: 2760, device: "iPad" },
          { kind: "listen", number: 550, second: 610, duration: 2760, device: "iPad" },
        );
        await rest(500);
        await openStrip("Three Miles");
        await see(".ask");
        await rest(2400);
        await press(all(".ask button").at(-1) as Element);
        await rest(900);
        await foldPlayer();
      },
      hold: 700,
    },
    {
      part: "From your server",
      says: "One that is not here yet. Your server gets it, and it plays as soon as it comes.",
      does: async () => {
        await openStrip("The Giant Pool of Money");
        await named("Play", ".player");
        lift();
        await see('.player [aria-label="Pause"]', 20);
      },
      hold: 3400,
    },
    {
      says: "In a tunnel there is no more of it. Play goes on from there.",
      does: async () => {
        signal(false);
        await see([".player-sheet .from", /could not be played/], 20);
        await rest(1900);
        signal(true);
        await rest(1300);
        await named("Play", ".player");
        await see('.player [aria-label="Pause"]', 20);
      },
      hold: 1500,
    },
    {
      says: "It is on the phone soon, and off again. And on My list, or off it.",
      does: async () => {
        await see([".about-it button", "Remove"], 30);
        await rest(900);
        await key("Remove", ".about-it");
        await told(/Your place is kept/);
        await rest(1200);
        await key("Undo", ".message");
        await key("Take off", ".about-it");
        await rest(1200);
        await named("Pause", ".player");
        await foldPlayer();
      },
    },
  ],
};

// ── kept, and looked for ───────────────────────────────────────────────────
const KEPT: Journey = {
  name: "What you keep",
  about: "Saved, finished, and found again.",
  moments: [
    {
      part: "Nothing yet",
      says: "Saved, before anything is in it. Nor is anything finished.",
      does: async () => {
        await tab("Saved");
        await rest(1900);
        await key(/^Finished/, ".stick");
        await rest(1500);
        await key(/^Saved/, ".stick");
      },
      hold: 700,
    },
    {
      part: "A few days later",
      says: "There is more in it by now.",
      does: async () => {
        for (const title of ["Blood Falls", "Quiet Days", "Toynbee tiles", "SCP-1389"])
          app().act({ kind: "keep", item: story(title), kept: true });
        app().act({ kind: "done", item: story("Toynbee tiles") });
        app().act({ kind: "done", item: story("The Emu War") });
        await see(".card");
        await rest(1100);
        await read(1);
      },
      hold: 700,
    },
    {
      says: "One is read. It stays here, and says so.",
      does: () =>
        named("Done with Quiet Days", ".tab[data-on]").catch(async () => {
          await holdDown((await card("Quiet Days")).querySelector(".card-open") as Element);
          await press([".choices button", /^Done with it/]);
        }),
      hold: 2200,
    },
    {
      says: "Taken out now, it is still in Finished.",
      does: async () => {
        await holdDown((await card("Toynbee tiles")).querySelector(".card-open") as Element);
        await see([".choices small", "It is still in Finished"]);
        await rest(1700);
        await press([".choices button", /^Take it out/]);
        await told(/still in Finished/);
      },
      hold: 1700,
    },
    {
      says: "Another is taken out. It goes back to Browse.",
      does: async () => {
        await holdDown((await card("SCP-1389")).querySelector(".card-open") as Element);
        await press([".choices button", /^Take it out/]);
        await told(/Out of Saved/);
      },
      hold: 1800,
    },
    {
      part: "Finished",
      says: "What was finished can be read again, or put back on the table.",
      does: async () => {
        await key(/^Finished/, ".stick");
        await rest(900);
        await openCard("The Emu War");
        await rest(1700);
        await back();
        await holdDown((await card("The Emu War")).querySelector(".card-open") as Element);
        await press([".choices button", /^Put it back/]);
        await told(/Back on the table/);
      },
      hold: 1600,
    },
    {
      part: "Search",
      says: "It finds what is on the table, what is read or removed, and all of the library.",
      does: async () => {
        await tab("Browse");
        await searching();
        await write(FIND, "antimem", { leave: true });
      },
      hold: 3000,
    },
    {
      says: "One that was never fetched. Water, until its paper is cut.",
      does: async () => {
        await press([".row-open", /SCP-055/]);
        await see(".reader");
        await see(".reader .prose p", 20);
      },
      hold: 2200,
    },
    {
      says: "Another is fetched for the ride, without opening it.",
      does: async () => {
        await back();
        await write(FIND, "scp-72", { instead: true, leave: true });
        await named("Get SCP-7250 for offline");
        await see('[aria-label="Save SCP-7250"]', 20);
      },
      hold: 1200,
    },
    {
      part: "Nothing found",
      says: "A word that takes its time, and is in nothing.",
      does: async () => {
        world.searching = 2600;
        await write(FIND, "zebra", { instead: true, leave: true });
        await see([".hint", /Nothing is called that/], 20);
        world.searching = 250;
      },
      hold: 1800,
    },
    {
      says: "Closed again.",
      does: async () => {
        await (isWide() ? tab("Browse") : named("Back", ".panel .head"));
        await gone(".panel");
      },
      hold: 900,
    },
  ],
};

// ── settings ───────────────────────────────────────────────────────────────
const YOURS: Journey = {
  name: "Making it yours",
  about: "What comes to the table, and how it looks.",
  before: () => {
    const [one] = sources();
    if (one)
      keep.source({
        ...one,
        last_error: "en.wikipedia.org answered 503.",
        last_checked_at: new Date(Date.now() - 12 * 60_000).toISOString(),
      });
  },
  moments: [
    {
      part: "Settings",
      says: "One list. Every row opens its own page.",
      does: async () => {
        await settings();
        await read(2);
      },
      hold: 600,
    },
    {
      part: "Night",
      says: "Night is one switch. It goes over the page, and back again.",
      passed: nothing,
      does: async () => {
        await named("Night", ".panel");
        await rest(2600);
        await named("Night", ".panel");
      },
      hold: 1800,
    },
    {
      says: "Or the size of the letters, with a line to see it by.",
      passed: nothing,
      does: async () => {
        await to("Looks");
        for (const step of ["Larger", "Larger", "Smaller", "Smaller"]) {
          await named(step, ".size-keys");
          await rest(500);
        }
        // The last one is what the viewer has.
        const own = { night: "Night", day: "Day", system: /^As the/ }[viewersTheme()];
        for (const which of ["Night", "Day", /^As the/, own].filter(
          (each, i) => i === 3 || String(each) !== String(own),
        )) {
          await key(which, ".segments");
          await rest(1500);
        }
        await out();
      },
      hold: 500,
    },
    {
      part: "Sources",
      says: "More Wikipedia: an edge is dragged. One source is off, and on again.",
      does: async () => {
        await to("Sources");
        await drag(".mix-edge", { x: 40, ms: 1200, stay: 500 });
        await rest(700);
        await named("Slow Signals", ".sources");
        await rest(1100);
        await named("Slow Signals", ".sources");
      },
      hold: 900,
    },
    {
      says: "One does not answer. What came from it is still here. It is asked again.",
      does: async () => {
        await press([".sources .row-open", /Unusual Wikipedia/]);
        await rest(2200);
        await key("Check now", ".row-more");
        await told(/Checked/);
        await rest(700);
        await press([".sources .row-open", /Unusual Wikipedia/]).catch(nothing);
      },
      hold: 700,
    },
    {
      part: "A feed of your own",
      says: "Not every address has one. This one does.",
      does: async () => {
        await press("button.add");
        await write("Address of a feed or a website", "nothing.example", { leave: true });
        await key("Add", "form.add");
        await told(/no feed/);
        await rest(1300);
        await write("Address of a feed or a website", "tides.example", {
          instead: true,
          leave: true,
        });
        await key("Add", "form.add");
        await told(/Added/);
      },
      hold: 1500,
    },
    {
      says: "Taking one away asks first. What came of it stays.",
      does: async () => {
        await press([".sources .row-open", /tides.example/]);
        await key("Take it away", ".row-more");
        await see(".asking");
        await rest(2300);
        await answer("Take it away");
        await gone(".asking");
      },
      hold: 1200,
    },
    {
      says: "Episodes by their numbers, as a friend writes them down.",
      passed: nothing,
      does: async () => {
        await write("Their numbers", "904, 81", { leave: true });
        await key("Put them on My list", ".my-list");
        await told(/on My list/);
      },
      hold: 1800,
    },
    {
      part: "What is kept here",
      says: "How much is on this phone, and what your server holds.",
      does: async () => {
        await out();
        await to(`On this ${place()}`);
        elsewhere({ kind: "heard", number: 513, heard: true });
        await key("Fetch now for a ride", ".panel");
        await told(/for the ride/);
        await rest(1300);
        await press([".panel .key", /^Clear \d/]);
        await told(/cleared/);
        await rest(1200);
        await key("Clear its episodes", ".panel");
        await rest(2000);
        await answer("Clear them");
        await told(/episodes are cleared/);
      },
      hold: 1500,
    },
    {
      part: "In and out",
      says: "Everything as one file, and feeds from another reader.",
      does: async () => {
        await out();
        await to("Bring in and take out");
        await rest(900);
        await file("Bring in feeds", "feeds.opml", "<opml/>");
        await told(/2 added/);
        await rest(1500);
        await file("Bring everything back", "cascade.json", "{}");
        await told(/brought back/);
        await rest(1500);
        await file("Bring everything back", "letter.txt", "Dear all");
        await told(/not a file from here/);
      },
      hold: 1500,
    },
    {
      says: "And what this is, with its version.",
      does: async () => {
        world.newer = "9.9.9";
        await out();
        await to("About");
      },
      hold: 2200,
    },
  ],
};

const KEYS: Journey = {
  name: "Keys to the door",
  about: "Your passcode, a passkey, a token, and the devices.",
  moments: [
    {
      part: "Another passcode",
      says: "Settings, Passcode. To change it, it asks for the one you have.",
      does: async () => {
        await settings();
        await to("Passcode");
        await rest(1100);
        await press(await row("Change it"));
        await see(".choosing[data-ready]");
        await code("111111");
        await see([".code-said", /Not that one/]);
      },
      hold: 1500,
    },
    {
      says: "This is it. Then a new one, two digits longer, and once more.",
      does: async () => {
        for (const [title, digits] of [
          ["Your passcode now", PASSCODE],
          ["A new one", "24681012"],
          ["Once more", "24681012"],
        ] as const) {
          await see([".choosing h1", title]);
          if (title === "A new one") for (let i = 0; i < 2; i++) await key("Longer", ".choosing");
          await code(digits);
        }
        await told(/passcode is changed/);
      },
      hold: 1500,
    },
    {
      part: "A passkey",
      says: "Your face opens it, too. It is on the list then.",
      does: async () => {
        await key("Add a passkey", ".panel");
        await see([".panel .row", /not used yet/], 20);
      },
      hold: 1800,
    },
    {
      says: "Taken away, it opens nothing any more. That is asked first.",
      passed: nothing,
      does: async () => {
        await key("Remove", ".panel");
        await see(".asking");
        await rest(1900);
        await answer("Stay");
        await gone(".asking");
        await key("Remove", ".panel");
        await answer("Remove it");
        await gone(".asking");
      },
      hold: 1100,
    },
    {
      part: "The lock",
      says: "How soon it asks: at once, whenever Cascade was out of sight.",
      does: async () => {
        await sight('[aria-label="Ask for it when you come back after"]');
        await choose('[aria-label="Ask for it when you come back after"]', "0");
        await rest(1700);
        await out();
        await sight(await row("Lock"));
        await rest(900);
        await named("Lock", ".panel");
      },
      hold: 1200,
    },
    {
      part: "Your iPhone app",
      says: "A token for it. It is shown once, beside the address, and each can be copied.",
      does: async () => {
        await to("API tokens");
        await key("Make a token", ".panel");
        await see(".panel-box");
        await rest(1500);
        await press('[aria-label="Copy: Token"]');
      },
      hold: 1900,
    },
    {
      says: "The list knows it now. Stopped, whatever uses it is shut out at once.",
      does: async () => {
        await out();
        await see([".panel .row", /1 in use/], 20);
        await rest(1200);
        await to("API tokens");
        await press('[aria-label^="Stop it"]');
        await see(".asking");
        await rest(2000);
        await answer("Stop it");
        await gone(".asking");
      },
      hold: 1200,
    },
    {
      part: "Your devices",
      says: "Each with when it was last seen. An old one is signed out.",
      does: async () => {
        await out();
        await to("Devices");
        await see([".panel .row", /This one/], 20);
        await rest(1200);
        await press('[aria-label="Sign out: iPad"]');
        await see(".asking");
        await rest(1900);
        await answer("Sign out");
        await see([".panel", /iPad is signed out/], 20);
      },
      hold: 1600,
    },
    {
      says: "Signing out everywhere takes this one along.",
      does: async () => {
        await key("Sign out everywhere", ".panel");
        await see(".asking");
        await rest(2100);
        await answer("Sign out");
        await see(".code[data-ready]", 20);
      },
      hold: 2000,
    },
  ],
};

const DOOR: Journey = {
  name: "Behind the lock",
  about: "The passcode, right and wrong, and signing in again.",
  begin: { settings: { lock_after_s: 0 } },
  before: () => {
    world.passkeys = [
      {
        id: "demo-1",
        name: "iPhone",
        host: location.hostname,
        created_at: new Date(Date.now() - 9e8).toISOString(),
        last_used_at: null,
      },
    ];
    updateLock({ after: 0, passkeys: ["demo-1"] });
  },
  moments: [
    {
      part: "Out of sight",
      says: "Among your open apps, Cascade shows nothing of what you read.",
      passed: nothing,
      does: async () => {
        await see(".card");
        inHand(false);
        await rest(1600);
      },
      hold: 700,
    },
    {
      says: "Taken out again, it asks. The boat goes a little further with each digit.",
      does: async () => {
        inHand(false);
        await rest(60);
        inHand(true);
        await see(".lock .code[data-ready]");
        await code("111");
      },
      hold: 1100,
    },
    {
      part: "Wrong, and right",
      says: "Not that one. The dots shake.",
      does: async () => {
        await code("111");
        await see([".code-said", /Not that one/]);
      },
      hold: 1500,
    },
    {
      says: "The right one: the boat sails off, and all is as you left it.",
      does: async () => {
        await code(PASSCODE);
        await gone(".lock");
      },
      hold: 1700,
    },
    {
      says: "Your face opens it as well.",
      passed: nothing,
      does: async () => {
        inHand(false);
        await rest(60);
        inHand(true);
        await see(".lock .code[data-ready]");
        await key("Use a passkey", ".lock");
        await gone(".lock");
      },
      hold: 1100,
    },
    {
      part: "Five wrong ones",
      says: "Then it waits half a minute, and counts it down.",
      passed: nothing,
      does: async () => {
        updateLock({ fails: 4 });
        inHand(false);
        await rest(60);
        inHand(true);
        await code("222222");
        await see([".code-said", /Too many tries/]);
        await rest(3400);
        waited();
        await code(PASSCODE);
        await gone(".lock");
      },
      hold: 900,
    },
    {
      part: "Changed elsewhere",
      says: "You changed it on the iPad. With no signal here, the old one still opens it.",
      passed: nothing,
      does: async () => {
        signal(false);
        updateLock({ stale: true });
        inHand(false);
        await rest(60);
        inHand(true);
        await code("222222");
        await see([".code-said", /the one before it/], 20);
        await rest(1900);
        await code(PASSCODE);
        await gone(".lock");
        updateLock({ stale: false, after: null });
        signal(true);
        app().settings({ lock_after_s: null });
      },
      hold: 1500,
    },
    {
      part: "Signed out",
      says: "This phone was signed out from the iPad. All that is here can still be read.",
      does: async () => {
        updateLock({ stale: false, after: null });
        app().settings({ lock_after_s: null });
        await rest(700);
        await until(() => !app().store.snapshot.waiting, "end of what is to be sent");
        world.signedIn = false;
        (await import("@/lib/client/api")).forgetSession();
        void app().sync.kick();
        await told(/Sign in to go on/);
        await openCard("Blood Falls");
        await rest(1200);
        await back();
        await named("Done with SCP-1772").catch(() => named("Remove SCP-1772"));
        await told(/Sign in to send/);
      },
      hold: 1900,
    },
    {
      says: "Sign in. Here the server counts the wrong ones.",
      does: async () => {
        await key("Sign in", ".message");
        await see(".code[data-ready]", 20);
        await code("111111");
        await see([".code-said", /Not that one/], 20);
        await rest(1000);
        world.wrong = 4;
        await code("111111");
        await see([".code-said", /Too many/], 20);
        await rest(2600);
        waited();
      },
      hold: 400,
    },
    {
      says: "The right one, and the rest is sent.",
      does: async () => {
        await code(PASSCODE);
        await see(".app .card", 20);
      },
      hold: 2000,
    },
    {
      part: "Leaving, underground",
      says: "Signed out with no signal. The phone is empty at once; the server hears of it later.",
      does: async () => {
        signal(false);
        await told(/No signal/);
        app().act({ kind: "keep", item: story("Quiet Days"), kept: true });
        await settings();
        await to("Devices");
        await key("Sign out here", ".panel");
        await rest(1700);
        await answer("Sign out");
        await see(".code[data-ready]", 20);
        await see([".code-said", /no signal/], 20);
      },
      hold: 2600,
    },
    {
      says: "With signal again you come in with your passkey, as on a new device.",
      does: async () => {
        signal(true);
        world.slow = 140;
        await opens("signin", { same: true });
        await key("Use a passkey", ".code");
        await see(".cascade", 20).catch(nothing);
        await see(".app .card", 30);
      },
      hold: 2200,
    },
  ],
};

const LINE: Journey = {
  name: "The connection",
  about: "What goes over it, live, and what if it does not.",
  moments: [
    {
      part: "All is well",
      says: "Settings, Connection. One sentence for all, and a boat for each question.",
      does: async () => {
        await settings();
        await to("Connection");
        await see([".say", /All is well/], 20);
        lift();
      },
      hold: 3800,
    },
    {
      says: "How long answers take, and the tape of what was asked.",
      passed: nothing,
      does: () => read(3),
      hold: 600,
    },
    {
      part: "As it happens",
      says: "What is done on the iPad is heard of here, at once.",
      does: async () => {
        await sight(".tape");
        const [slow] = sources();
        for (const happens of [
          () => elsewhere({ kind: "keep", item: story("Quiet Days"), kept: true }),
          () => elsewhere({ kind: "place", item: story("Blood Falls"), place: 0.4 }),
          () => elsewhere({ kind: "done", item: story("Toynbee tiles") }),
          () => elsewhere({ kind: "remove", item: story("The Emu War") }),
          () => dealtElsewhere(...newer(1)),
          () => elsewhere({ kind: "heard", number: 513, heard: true }),
          () => elsewhere({ kind: "settings", changes: { text_size: 19 } }),
          () => slow && fromElsewhere(slow),
        ]) {
          happens();
          await rest(800);
        }
      },
      hold: 1500,
    },
    {
      part: "Tested",
      says: "All that setup looked at is looked at again. And a report has no keys in it.",
      passed: nothing,
      does: async () => {
        await key("Test it", ".panel");
        await see([".panel", /All of it works/], 20);
        await rest(1500);
        await key("Copy a report", ".panel");
        await see([".panel", /report is copied/]);
      },
      hold: 1700,
    },
    {
      part: "Older tables",
      says: "The tables are older than Cascade. It may not change them, and gives the SQL.",
      does: async () => {
        world.connection = { schema_version: 7 };
        world.migrate = "by hand";
        await out();
        await to("Connection");
        await see([".say", /tables are older/], 20);
        await rest(1700);
        await key("Test it", ".panel");
        await see([".panel p", /Update them\.$/], 20);
        await rest(1500);
        await key("Update the tables", ".panel");
        await see(".sql", 20);
        await rest(700);
        await read(2, false);
      },
      hold: 1700,
    },
    {
      says: "It was pasted. The tables are the newest again.",
      does: async () => {
        world.migrate = "well";
        await key("I have run it", ".panel");
        await see([".panel", /made to the tables/], 30);
        await rest(1500);
        await key("Update the tables", ".panel");
        await see([".panel", /up to date already/], 30);
      },
      hold: 1700,
    },
    {
      part: "Supabase is away",
      says: "It does not answer. What fails is red, and at the end is what went wrong.",
      does: async () => {
        world.connection = { reachable: false, schema_version: null };
        world.traffic = "no answer";
        await out();
        await to("Connection");
        await see([".say", /Supabase does not answer/], 20);
        lift();
        await rest(2300);
        await read(5, false);
      },
      hold: 1500,
    },
    {
      part: "What else it says",
      says: "Something is left over from a forgotten passcode. Or nothing is heard live.",
      does: async () => {
        world.connection = { reset_passcode_env: true };
        world.traffic = "well";
        await out();
        await to("Connection");
        await see([".say", /RESET_PASSCODE/], 20);
        await rest(1900);
        world.connection = {};
        world.live = false;
        watch.live = { ...watch.live, on: false };
        await out();
        await to("Connection");
        await see([".say", /not heard/], 20);
      },
      hold: 1900,
    },
    {
      part: "Your server is away",
      says: "Now nothing answers at all. What you do is kept.",
      does: async () => {
        world.live = true;
        watch.live = { ...watch.live, on: true };
        world.answers = "gone";
        await out();
        await to("Connection");
        await see([".say", /server does not answer/], 20);
        await rest(1900);
        signal(false);
        await see([".say", /No signal/], 20);
        await rest(2600);
        signal(true);
        await see([".say", /All is well/], 20);
      },
      hold: 1700,
    },
  ],
};

// ── what goes wrong ────────────────────────────────────────────────────────
const TROUBLE: Journey = {
  name: "When something goes wrong",
  about: "What it says then, and what you can do.",
  moments: [
    {
      part: "Your server is unwell",
      says: "There is signal, and your server does not answer. It keeps trying, or you do.",
      does: async () => {
        await see(".card");
        world.answers = "badly";
        app().act({ kind: "open", item: story("Quiet Days") });
        await told(/isn’t answering/);
        await rest(2200);
        world.answers = "well";
        await key("Try now", ".message");
        await told(/Back online/);
      },
      hold: 1800,
    },
    {
      part: "Not taken",
      says: "A change that your server refuses is kept.",
      does: async () => {
        world.refuses = "There is no more room in your Supabase.";
        app().act({ kind: "keep", item: story("SCP-1772"), kept: true });
        const heard = [...app().store.snapshot.listens.values()];
        const listed = heard.find((each) => each.list_order !== null);
        if (listed) app().act({ kind: "list", number: listed.number, on: false });
        await told(/was not taken/);
        await rest(1700);
        await key("Look", ".message");
        await see([".panel h1", "Not taken"]);
      },
      hold: 2300,
    },
    {
      says: "Tried again, or let go.",
      does: async () => {
        world.refuses = null;
        await press(all('.panel [aria-label^="Let it go"]').at(-1) as Element);
        await rest(900);
        await key(/^Try again/, ".panel");
        await rest(1200);
        await out();
      },
      hold: 900,
    },
    {
      part: "Nothing new",
      says: "New stories are asked for. None is ready yet; and then the server is not reached.",
      passed: nothing,
      does: async () => {
        world.deals = "nothing";
        await (isWide() ? app().deal({ count: 6 }) : pull(190));
        await told(/Nothing new/);
        await rest(2200);
        world.deals = "well";
        world.answers = "no";
        await (isWide() ? app().deal({ count: 6 }) : pull(190));
        await told(/was not reached/);
        await rest(1900);
        world.answers = "well";
      },
      hold: 700,
    },
    {
      part: "A text that does not come",
      says: "The source does not answer. It can be tried again.",
      passed: nothing,
      does: async () => {
        world.text = "never";
        await notHere("The Emu War");
        await openCard("The Emu War");
        await see(".reader .trouble", 20);
        await rest(2300);
        world.text = "slowly";
        await press(".trouble .act");
        await see(".reader .prose p", 20);
        await rest(1300);
        await back();
      },
      hold: 700,
    },
    {
      part: "The sound stops",
      says: "Its speaker went away. Play goes on from there.",
      passed: nothing,
      does: async () => {
        await tab("Listen");
        await openPlayer();
        await named("Play", ".player");
        await rest(1500);
        sound()?.fail();
        await see([".player-sheet .from", /sound stopped/]);
        await rest(2300);
        await named("Play", ".player");
        await rest(1300);
        await named("Pause", ".player");
        await foldPlayer();
        await tab("Browse");
      },
      hold: 600,
    },
    {
      part: "From other devices",
      says: "What is done on the iPad lights up in its place. What you look at never moves.",
      does: async () => {
        await rest(400);
        elsewhere({ kind: "place", item: story("Blood Falls"), place: 0.4 });
        await rest(2300);
        await read(1.2, false);
        // (What is put under the table meanwhile was asked for here.)
        for (let calm = 0; calm < 5; calm = app().mine ? 0 : calm + 1) await settled();
        dealtElsewhere(...newer(3));
        await told(/more from another device/);
        await rest(1900);
        await key("Show", ".message");
      },
      hold: 1900,
    },
    {
      part: "A new version",
      says: "It says so, and never comes by itself.",
      does: async () => {
        void app().tell((words) =>
          words.version(
            () => new Promise(() => void opens("app", { same: true })),
            () => undefined,
          ),
        );
        await told(/new version/);
        await rest(2300);
        await key("Reload", ".message");
        await see(".app .card", 20);
      },
      hold: 1500,
    },
    {
      says: "And once, in Safari, how to keep Cascade as an app.",
      passed: nothing,
      does: async () => {
        void app().tell((words) => words.home());
        await told(/as an app/);
        await rest(2600);
        await putAway();
      },
      hold: 700,
    },
  ],
};

const ASHORE: Journey = {
  name: "Off the map",
  about: "Empty pages, wrong turns, and rough water.",
  begin: { stories: ["Blood Falls"], episodes: "none" },
  before: () => {
    world.deals = "nothing";
  },
  moments: [
    {
      part: "Seen it all",
      says: "The last card is done. The table is empty, and offers more.",
      does: async () => {
        await named("Done with Blood Falls").catch(() => named("Remove Blood Falls"));
        await see(".block", 20);
      },
      hold: 2600,
    },
    {
      says: "With no signal there is nothing to offer, and of one kind neither.",
      does: async () => {
        signal(false);
        await told(/No signal/);
        await rest(2200);
        await key("Wikipedia", ".stick");
        await see([".block p", /of this kind/]);
        await rest(1700);
        await key("All", ".stick");
        signal(true);
      },
      hold: 1600,
    },
    {
      part: "Listen, too early",
      says: "The archive is still on its way to your server.",
      does: () => tab("Listen"),
      hold: 2300,
    },
    {
      says: "It came. My list is empty, and so is this phone.",
      does: async () => {
        await opens("app", { listed: false, here: [] });
        await see(".card", 20);
        await tab("Listen");
        await key(/^My list/, ".listen");
        await see(".block");
        await rest(1900);
        await key(/^On this/, ".listen");
      },
      hold: 1900,
    },
    {
      part: "Nothing switched on",
      says: "With no source at all it asks what you like.",
      does: async () => {
        await opens("app", {
          stories: [],
          sources: [],
          before: () => {
            world.deals = "nothing";
          },
        });
        await see(".no-sources", 20);
      },
      hold: 2400,
    },
    {
      part: "A wrong address",
      says: "An old link leads to nothing. There is a way back.",
      does: async () => {
        await opens("lost");
        await see(".trouble-page", 20);
        await rest(3800);
        await key("To Browse", ".trouble-page");
        await see(".card", 20);
      },
      hold: 1500,
    },
    {
      part: "A page that breaks",
      says: "Only that page. The rest goes on, and it can be tried again.",
      does: async () => {
        const { shelf } = app();
        const { bytes } = shelf;
        shelf.bytes = () => {
          throw new Error("Broken for the demo.");
        };
        await (isWide() ? press([".side button", "Settings"]) : named("Settings", ".head"));
        await see(".trouble-page");
        await rest(3400);
        shelf.bytes = bytes;
        await key("Try again", ".trouble-page");
        await see('[aria-label="Settings"] .row');
      },
      hold: 1500,
    },
    {
      part: "A slow line",
      says: "While the whole app is still on its way, a boat goes by.",
      passed: nothing,
      does: () => passesBy(),
      hold: 600,
    },
  ],
};

// ── by night ───────────────────────────────────────────────────────────────
const NIGHT: Journey = {
  name: "By night",
  about: "The same walk, in the dark.",
  night: true,
  moments: [
    {
      part: "The table",
      says: "The table at night.",
      does: async () => {
        await see(".card");
        await read(2);
      },
    },
    {
      part: "Reading",
      says: "A story, an SCP page and a tale.",
      passed: nothing,
      does: async () => {
        for (const title of ["Blood Falls", "SCP-1772", "Introductory Antimemetics"]) {
          await openCard(title);
          await rest(1700);
          await back();
        }
      },
      hold: 600,
    },
    {
      says: "What a card can do.",
      does: async () => {
        await holdDown((await card("SCP-1772")).querySelector(".card-open") as Element);
        await see(".choices");
        await rest(1900);
        await press([".choices button", /^Save it/]);
        await gone(".sheet");
      },
    },
    {
      part: "Listening",
      says: "The archive, and the player.",
      passed: nothing,
      does: async () => {
        await tab("Listen");
        await rest(1500);
        await openPlayer();
        await rest(1700);
        await read(2);
        await foldPlayer();
      },
      hold: 600,
    },
    {
      part: "Saved, and Search",
      says: "What you kept, and what you look for.",
      passed: () => tab("Browse"),
      does: async () => {
        await tab("Saved");
        await rest(1700);
        await tab("Browse");
        await searching();
        await write(FIND, "antimem", { leave: true });
        await rest(1900);
        await (isWide() ? tab("Browse") : named("Back", ".panel .head"));
        await gone(".panel");
      },
      hold: 600,
    },
    {
      part: "Settings",
      says: "The list, Sources, a question, and the connection.",
      passed: nothing,
      does: async () => {
        await settings();
        await rest(1300);
        await to("Sources");
        await rest(1600);
        await out();
        await to("Devices");
        await key("Sign out here", ".panel");
        await rest(1800);
        await answer("Stay");
        await out();
        await to("Connection");
        await rest(1500);
        await read(3);
        await tab("Browse");
        await gone(".panel");
      },
      hold: 600,
    },
    {
      part: "No signal",
      says: "Underground, by night.",
      does: async () => {
        signal(false);
        await told(/No signal/);
        await see(".no-signal");
        await rest(1200);
        signal(true);
        await told(/Back online/);
      },
      hold: 1700,
    },
    {
      part: "The lock",
      says: "And the lock, on a dark sea.",
      does: async () => {
        app().settings({ lock_after_s: 0 });
        updateLock({ after: 0 });
        await rest(300);
        inHand(false);
        await rest(60);
        inHand(true);
        await see(".lock .code[data-ready]");
        await rest(1400);
        await code(PASSCODE);
        await gone(".lock");
      },
      hold: 1900,
    },
  ],
};

const ANOTHER: Journey = {
  name: "Another server, by night",
  about: "Setup once more, on its other ways.",
  night: true,
  on: "setup",
  before: () => {
    world.answers = "no";
    world.live = false;
    world.migrate = "by hand";
    world.setup = {
      stage: "connect",
      supabase_url: "https://supabase.example.com",
      from_env: {
        supabase_url: false,
        anon_key: true,
        service_role_key: true,
        database_url: false,
      },
    };
  },
  moments: [
    {
      part: "Not up yet",
      says: "The server is still starting. Setup asks again by itself.",
      does: () => see([".setup", /can’t be reached/], 20),
      hold: 2300,
    },
    {
      says: "Now it is. The keys were set on the server, and are not asked for.",
      does: async () => {
        world.answers = "well";
        await see(".setup .entry", 30);
      },
      hold: 2200,
    },
    {
      part: "Tables by hand",
      says: "No live updates here, and no way to make the tables. So there is some SQL to run.",
      does: async () => {
        await key("Connect", ".setup");
        await see([".setup .key", "I have run it"], 30);
        await rest(1200);
        await read(2, false);
      },
      hold: 1700,
    },
    {
      says: "You ran it. It finds the tables, and goes on.",
      does: async () => {
        world.pasted = true;
        world.migrate = "well";
        await key("I have run it", ".setup");
        await see([setUp, "Choose a passcode"], 30);
        await code(PASSCODE);
        await see([setUp, "Once more"]);
        await code(PASSCODE);
        await see([setUp, "Add a passkey?"], 20);
      },
      hold: 1500,
    },
    {
      part: "One source is away",
      says: "A passkey this time. Then the table is filled, and one source does not answer.",
      does: async () => {
        await key("Add a passkey", ".setup");
        await see([setUp, "What do you like?"], 20);
        await rest(1200);
        world.library = "one fails";
        await sight(await see([".setup button", "Fill my table"]));
        await key("Fill my table", ".setup");
        await see([".layers", /No answer/], 30);
        lift();
        await see(".cascade", 30);
      },
      hold: 1500,
    },
    {
      part: "Another secret",
      says: "Months later the server’s secret was changed. It says what that means.",
      does: async () => {
        await opens("setup", {
          theme: "night",
          before: () => {
            world.setup = { stage: "connect", unreadable: true };
          },
        });
        await see([".setup", /APP_SECRET/], 20);
      },
      hold: 2800,
    },
    {
      part: "A forgotten passcode",
      says: "It was taken away on the server. Here you choose a new one.",
      does: async () => {
        await opens("setup", {
          theme: "night",
          before: () => {
            world.setup = { stage: "passcode", passcode_reset: true, reset_passcode_env: true };
          },
        });
        await see(".choosing[data-ready]", 20);
        await rest(1100);
        await code(PASSCODE);
        await see([setUp, "Once more"]);
        await code(PASSCODE);
        await key("Not now", ".setup").catch(nothing);
        await see([setUp, "One thing is left"], 20);
      },
      hold: 2600,
    },
    {
      says: "And in again, by night.",
      does: async () => {
        await key("Open Cascade", ".setup");
        await see(".app .card", 40);
      },
      hold: 2000,
    },
  ],
};

export const JOURNEYS: readonly Journey[] = [
  SETUP,
  MORNING,
  READING,
  SUBWAY,
  ARCHIVE,
  HOME,
  KEPT,
  YOURS,
  KEYS,
  DOOR,
  LINE,
  TROUBLE,
  ASHORE,
  NIGHT,
  ANOTHER,
];
