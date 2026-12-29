// The way through all of Cascade, as somebody would go it: setting it up, a morning with it, the
// train, the way home, and so on. Everything there is to see is in one of these; what a journey
// cannot show by touching the app, the world around it does: the signal goes, a phone is put down.
import { DEMO_SOURCES, table } from "@/lib/client/demo";
import { DEMO_PASSCODE, world } from "@/lib/client/demo-server";
import { note } from "@/lib/client/device";
import { close } from "@/lib/client/go";
import { updateLock } from "@/lib/client/lock";
import { place } from "@/lib/client/place";
import { log, watch } from "@/lib/client/watch";
import type { Hand } from "./demo-hand";
import { at, titled } from "./demo-scenes";
import type { Journey } from "./demo-tour";

// ── where things are ───────────────────────────────────────────────────────
const wide = () => innerWidth >= 900;
const tab = (h: Hand, name: "Browse" | "Listen" | "Saved") =>
  h.tap([".bar button, .side button", name]);
const card = (h: Hand, title: string) =>
  h.clock.until(
    () => h.all(".card").find((c) => c.querySelector(".card-title, strong")?.textContent === title),
    `The card ${title}`,
  );
const openCard = async (h: Hand, title: string) => {
  await h.tap((await card(h, title)).querySelector(".card-open") as Element);
  await h.see(".reader");
};
const back = async (h: Hand) => {
  await h.tap(`.reader-top [aria-label="Back"]`);
  await h.gone(".reader");
};
const strip = (h: Hand, title: string) => h.see([".episode", new RegExp(title)]);
const searching = async (h: Hand) => {
  await h.tap(wide() ? [".side button", "Search"] : `.head [aria-label="Search"]`);
  await h.see(`[aria-label="Search everything"]`);
};
const settings = async (h: Hand) => {
  await h.tap(wide() ? [".side button", "Sources"] : `.head [aria-label="Sources and settings"]`);
  await h.see(".parts");
  await h.rest();
};
const part = (h: Hand, name: string) => h.tap([".parts .chip", name]);
/** Out of the page that is on top. */
const leave = (h: Hand) =>
  wide() ? tab(h, "Browse") : h.tap(h.all(`.panel [aria-label="Back"]`).at(-1) as Element);
const openPlayer = async (h: Hand) => {
  await h.tap(wide() ? ".desk-name" : ".mini > button");
  await h.see(".player");
};
const foldPlayer = async (h: Hand) => {
  await h.tap(`.player [aria-label="Fold it down"]`);
  await h.gone(".player");
};
const top = (h: Hand) => h.all(".page")[0]?.scrollTo({ top: 0, behavior: "smooth" });
/** The phone is put away, or taken out again. */
const inHand = (on: boolean) => {
  Object.defineProperty(document, "hidden", { value: !on, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const signal = (h: Hand, on: boolean, sent = 0, fresh = 0) => {
  table.signal = on;
  world.answers = on ? "well" : "no";
  // It is told here, and not found out a moment later.
  Object.assign(h.app, { reached: on });
  h.app.view.set({ signal: on });
  h.app.show(on ? { kind: "on", sent, fresh } : { kind: "off" });
};
const forget = (h: Hand, title: string) => h.app.store.dropTexts([titled(h.app, title).id]);
const downloads = (h: Hand, list: readonly (readonly [number, string, number?])[]) =>
  h.app.shelf.live.set({
    all: new Map(
      list.map(([number, step, part = 0]) => [
        number,
        {
          number,
          step: step as "here",
          part,
          size: 55e6,
          message: step === "failed" ? "This device has no room for it." : null,
        },
      ]),
    ),
  });

export const JOURNEYS: readonly Journey[] = [
  {
    name: "Setting it up",
    says: "A new server, with a few mistakes on the way",
    on: "setup",
    before: at("connect"),
    steps: [
      {
        says: "It begins by the water. Setup says what it will ask for",
        shows: ["Setup: hello"],
        look: 2500,
      },
      {
        says: "“Get started” brings the first page up",
        shows: ["Setup: connect, by yourself"],
        do: (h) => h.tap(["button", "Get started"]),
      },
      {
        says: "An address nobody answers at: it says so when the field is left",
        shows: ["Setup: an address nobody answers at"],
        do: async (h) => {
          await h.type("Address", "https://wrong.example.com", { leave: true });
          await h.see(".fields small");
        },
        look: 2200,
      },
      {
        says: "The right one, with too much behind it. It is understood",
        shows: ["Setup: an address with too much in it"],
        do: async (h) => {
          await h.type("Address", "supabase.example.com/rest/v1/", { clear: true, leave: true });
          await h.see([".fields small", /^Found/]);
        },
        look: 2200,
      },
      {
        says: "The wrong keys, and setup is asked to go on. Each field says what is wrong with it",
        shows: ["Setup: wrong keys, and Set up pressed"],
        do: async (h) => {
          await h.type("Anon key", "my-service-key");
          await h.type("Service role key", "wrong-key");
          await h.tap([".setup-go button", "Set up the database"]);
          await h.see(".setup-trouble");
        },
        look: 3200,
      },
      {
        says: "The right keys. Every field has its check mark",
        shows: ["Setup: everything is right"],
        do: async (h) => {
          await h.type("Anon key", "the-anon-key", { clear: true, leave: true });
          await h.type("Service role key", "the-secret-key", { clear: true, leave: true });
          await h.type("Postgres connection", "postgres://postgres:secret@db:5432/postgres", {
            leave: true,
          });
          await h.clock.until(() => h.all(".fields svg").length >= 4, "Four check marks");
        },
        look: 2200,
      },
      {
        says: "The tables are made, sheet by sheet. The second one goes wrong",
        shows: ["Setup: a step goes wrong", "Setup: make the tables"],
        do: async (h) => {
          world.migrate = "fails";
          await h.tap([".setup-go button", "Set up the database"]);
          await h.see(".setup-trouble", 20_000);
        },
        look: 2600,
      },
      {
        says: "Tried again, it goes on from there, and each sheet says what is done",
        shows: ["Setup: making them"],
        do: async (h) => {
          world.migrate = "well";
          await h.tap([".setup-go button", "Try again"]);
          await h.see([".setup h1", "Choose a passcode"], 25_000);
        },
      },
      {
        says: "A passcode. Six digits, and then again to be sure",
        shows: ["Setup: choose a passcode"],
        do: async (h) => {
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Continue"]);
          await h.see([".setup h1", "Enter it again"]);
        },
      },
      {
        says: "Another one by mistake: the dots shake, and it starts again",
        shows: ["Setup: two passcodes that differ"],
        do: async (h) => {
          await h.keys("111111");
          await h.tap([".setup-go button", "Set the passcode"]);
          await h.see([".setup h1", "Choose a passcode"]);
        },
        look: 2200,
      },
      {
        says: "This time they are the same",
        shows: ["Setup: what do you like?"],
        do: async (h) => {
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Continue"]);
          await h.see([".setup h1", "Enter it again"]);
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Set the passcode"]);
          await h.see([".setup h1", "What do you like?"]);
        },
        look: 2400,
      },
      {
        says: "What to read and hear. Feeds are pasted, or come from a file",
        shows: ["Setup: your feeds"],
        do: async (h) => {
          await h.tap([".likes button", /Your feeds/]);
          await h.rest();
          await h.type("Addresses of feeds or websites", "example.com");
        },
        look: 1800,
      },
      {
        says: "The table is filled for the first time. The boat waits on the top sheet",
        shows: ["Setup: filling the table"],
        do: async (h) => {
          await h.tap([".setup-go button", "Fill my table"]);
          await h.see([".setup h1", "The table is set"], 30_000);
        },
      },
      {
        says: "The last page says what is left to do on the server",
        shows: ["Setup: the table is set"],
        do: (h) => h.read(2),
      },
      {
        says: "Cascade opens for the first time: the boat goes down the falls",
        shows: ["The first time on a device"],
        do: async (h) => {
          await h.tap([".setup-go button", "Open Cascade"]);
          await h.see(".cascade");
          h.show(false);
          await h.gone(".cascade");
          await h.see(".card");
        },
        look: 2600,
      },
    ],
  },
  {
    name: "A morning at the table",
    says: "Browse, and everything a card does",
    begin: { bare: "held" },
    steps: [
      {
        says: "Cascade is opened. Blank sheets, until the stories are here",
        shows: ["Waiting for it: blank sheets, then dealt"],
        look: 2600,
      },
      {
        says: "They are dealt onto the table, one after the other",
        do: async (h) => {
          table.come();
          await h.see(".card .art");
        },
        look: 2200,
      },
      { says: "The table, on an ordinary day", shows: ["Browse"], do: (h) => h.read(2) },
      {
        says: "Only one kind: SCP, and then by class",
        shows: ["SCP: by kind and class"],
        do: async (h) => {
          await h.tap([".chip", "SCP"]);
          await h.rest();
          await h.wait(1600);
          await h.tap([".second .chip", /Safe/]);
        },
        look: 2200,
      },
      { says: "And everything again", do: (h) => h.tap([".chip", "All"]) },
      {
        only: "phone",
        says: "Pulled down a little, the water springs back",
        shows: ["Pulled a little, and it springs back"],
        do: (h) => h.pull(70),
      },
      {
        only: "phone",
        says: "Pulled down far enough, it brings new stories",
        shows: ["Pulled down, and let go", "New things are dealt on top"],
        do: async (h) => {
          await h.pull(190);
          await h.wait(2400);
        },
        look: 2600,
      },
      {
        only: "computer",
        says: "New stories are dealt on top",
        shows: ["New things are dealt on top"],
        do: (h) => h.app.deal({ count: 6 }),
        look: 2800,
      },
      {
        says: "Done with a story: its card folds into a boat and sails off",
        shows: ["Done: the card folds and sails off"],
        do: async (h) => {
          await h.tap(h.first().querySelector(".card-done") as Element);
          await h.see(".toast button");
          h.keep();
          await h.wait(1800);
        },
      },
      {
        says: "Undo: the boat comes back and unfolds",
        shows: ["Undo: the boat comes back and unfolds"],
        do: (h) => h.tap([".toast button", "Undo"]),
        look: 2600,
      },
      {
        says: "A card pushed only a little springs back",
        shows: ["Pushed a little, and it springs back"],
        do: (h) => h.drag(h.first(), { x: 46, ms: 600, from: [0.4, 0.3] }),
      },
      {
        says: "Pushed further, it slides off the table",
        shows: ["Pushed off the table"],
        do: async (h) => {
          const el = h.first();
          await h.drag(el, { x: el.offsetWidth, ms: 520, rest: 60, from: [0.3, 0.3] });
          await h.see(".toast button");
          h.keep();
        },
        look: 1800,
      },
      {
        says: "And back it comes",
        shows: ["Undo: it slides back"],
        do: (h) => h.tap([".toast button", "Undo"]),
        look: 2000,
      },
      {
        says: "Held, a card shows what can be done with it",
        shows: ["A card is held: its menu"],
        do: async (h) => {
          await h.hold(h.first().querySelector(".card-open") as Element);
          await h.see(".choices");
        },
        look: 2400,
      },
      {
        says: "A touch beside the sheet, and it goes down",
        shows: ["The menu goes down again"],
        do: async (h) => {
          await h.beside();
          await h.gone(".sheet");
        },
      },
      {
        says: "Saved from its menu, it leaves Browse and waits in Saved",
        shows: ["Saved, from its menu: it leaves Browse"],
        do: async (h) => {
          await h.hold(h.first().querySelector(".card-open") as Element);
          await h.tap([".choices button", /^Save it/]);
        },
        look: 2400,
      },
      {
        says: "At the end of the table, more is put under it",
        shows: ["The end: more is dealt under it"],
        do: async (h) => {
          const before = h.app.store.snapshot.items.size;
          await h.read(12, false);
          await h.clock
            .until(() => h.app.store.snapshot.items.size > before, "More", 6000)
            .catch(() => {});
          await h.read(1, false);
        },
        look: 1800,
      },
      {
        says: "Browse, touched again, goes back to the top",
        do: async (h) => {
          await tab(h, "Browse");
          await h.wait(900);
        },
      },
      {
        says: "From tab to tab: Listen",
        shows: ["From tab to tab"],
        do: (h) => tab(h, "Listen"),
        look: 1800,
      },
      {
        says: "Saved, with the story that was just put there",
        do: (h) => tab(h, "Saved"),
        look: 2000,
      },
      { says: "And Browse, as it was left", do: (h) => tab(h, "Browse") },
    ],
  },
  {
    name: "Reading",
    says: "A story from its card to its end",
    steps: [
      {
        says: "The card grows into the page",
        shows: ["A card opens"],
        do: (h) => openCard(h, "Blood Falls"),
        look: 2200,
      },
      {
        says: "Back at once: the page turns round on its way, and is a card again",
        shows: ["Closed halfway: it turns round"],
        do: async (h) => {
          await back(h);
          await h.rest();
          await h.wait(500);
          await openCard(h, "Blood Falls");
          await new Promise((resolve) => setTimeout(resolve, 170));
          close();
          await h.gone(".reader");
        },
      },
      {
        says: "Opened again. Larger letters, two steps",
        shows: ["Text size"],
        do: async (h) => {
          await openCard(h, "Blood Falls");
          await h.rest();
          await h.tap(".reader-top .aa");
          await h.rest();
          await h.tap(`.sizes [aria-label="Larger"]`);
          await h.wait(700);
          await h.tap(`.sizes [aria-label="Larger"]`);
        },
        look: 2000,
      },
      {
        says: "And as they were",
        do: async (h) => {
          await h.tap(`.sizes [aria-label="Smaller"]`);
          await h.wait(400);
          await h.tap(`.sizes [aria-label="Smaller"]`);
          await h.wait(500);
          await h.tap(".reader-top .aa");
        },
      },
      {
        says: "The bookmark saves it, and a ribbon drops over the picture",
        shows: ["Saved with one touch"],
        do: (h) => h.tap(".bookmark"),
        look: 2200,
      },
      {
        says: "Touched again, it is taken out",
        shows: ["And taken out again"],
        do: (h) => h.tap(".bookmark"),
        look: 1800,
      },
      {
        says: "Down to the end. The river at the foot says how much is left",
        do: (h) => h.read(4, false),
      },
      {
        says: "Closed from down here: the picture comes back behind the text",
        shows: ["Read on, and closed from there"],
        do: back,
        look: 1800,
      },
      {
        says: "An SCP page, with its class, and parts that open and close",
        shows: ["An SCP page"],
        do: async (h) => {
          await openCard(h, "SCP-1772");
          await h.rest();
          await h.wait(1600);
          await h.tap(".prose summary");
          await h.wait(1200);
          await h.tap(".prose summary");
          await h.read(3, false);
        },
        look: 1800,
      },
      { says: "And closed", shows: ["And closes"], do: back },
      {
        says: "A tale. At its end is the next part",
        shows: ["A tale, and its next part"],
        do: async (h) => {
          await openCard(h, "Introductory Antimemetics");
          await h.see(".another");
          await h.rest();
          await h.wait(1200);
          await h.to(".another");
        },
        look: 2000,
      },
      {
        says: "On to it, without going back first",
        shows: ["On to the next part"],
        do: (h) => h.tap(".another"),
        look: 3400,
      },
      { says: "Back to the table", do: back },
      {
        says: "A story from a feed",
        shows: ["A story from a feed"],
        do: async (h) => {
          await openCard(h, "The last lighthouse keeper’s log");
          await h.rest();
          await h.wait(1500);
          await h.read(3, false);
        },
      },
      {
        says: "Done with it: the page folds up and sails off",
        shows: ["Done with it, from inside"],
        do: async (h) => {
          await h.tap(".reader-foot .big");
          await h.gone(".reader");
          await h.wait(1500);
        },
        look: 2400,
      },
      {
        says: "One whose text is not here yet. It writes itself in when it comes",
        shows: ["Its text is on its way, and writes itself in"],
        do: async (h) => {
          await forget(h, "The Emu War");
          await openCard(h, "The Emu War");
          await h.see(".reader .prose p", 9000);
        },
        look: 2800,
      },
      {
        says: "Left in the middle",
        do: async (h) => {
          await h.read(0.3, false);
          await back(h);
        },
      },
      {
        says: "What was begun is at the top: Carry on",
        shows: ["Carry on, with several begun"],
        do: async (h) => {
          top(h);
          for (const [title, place] of [
            ["Blood Falls", 0.4],
            ["Quiet Days", 0.7],
          ] as const) {
            const { id } = titled(h.app, title);
            h.app.act({ kind: "open", item: id });
            h.app.act({ kind: "place", item: id, place });
          }
          await h.see(".carry-card");
          await h.rest();
          await h.wait(1200);
          const last = h.all(".carry-card").at(-1);
          if (last) await h.sight(last);
        },
        look: 2200,
      },
    ],
  },
  {
    name: "On the subway",
    says: "No signal, and everything that was fetched is here",
    steps: [
      {
        says: "The train goes into the tunnel. The boat drops anchor, and the colours calm down",
        shows: ["No signal: the boat drops anchor"],
        do: async (h) => {
          await h.see(".card");
          signal(h, false);
        },
        look: 4200,
      },
      {
        says: "What is here opens as ever",
        do: async (h) => {
          await openCard(h, "Blood Falls");
          await h.rest();
          await h.read(1);
          await h.wait(700);
          await back(h);
        },
      },
      {
        says: "A story that was not fetched says so, and can be saved for later",
        shows: ["Not on this device, and no signal"],
        do: async (h) => {
          table.text = "not here";
          await forget(h, "The Emu War");
          await openCard(h, "The Emu War");
          await h.see(".reader .trouble", 9000);
        },
        look: 2800,
      },
      {
        says: "Done with another one. It is sent when there is signal again",
        do: async (h) => {
          await back(h);
          await card(h, "SCP-1772");
          await h.tap(`[aria-label="Done with SCP-1772"]`);
          await h.wait(1800);
        },
        look: 2000,
      },
      {
        says: "Search looks through what is on the phone",
        shows: ["Search with no signal"],
        do: async (h) => {
          await searching(h);
          await h.type("Search everything", "blood");
        },
        look: 2600,
      },
      {
        says: "An episode that is not on the phone cannot play here",
        shows: ["Not on this device, and no signal"],
        do: async (h) => {
          await leave(h);
          await h.gone(".panel");
          await tab(h, "Listen");
          await h.rest();
          await h.tap((await strip(h, "Harper High")).querySelector(".episode-open") as Element);
          await h.see(".player");
          h.app.player.live.set({
            trouble: "It is not on this device, and there is no signal.",
          });
        },
        look: 2800,
      },
      {
        says: "Out of the tunnel: what was done goes off, and new things come",
        shows: ["Back online: what was done is sent"],
        do: async (h) => {
          h.app.player.live.set({ trouble: null });
          await foldPlayer(h);
          await tab(h, "Browse");
          await h.rest();
          signal(h, true, 3, 5);
        },
        look: 4200,
      },
      {
        says: "Another tunnel, a short one: there was nothing to send",
        shows: ["Back online, with nothing to send"],
        do: async (h) => {
          signal(h, false);
          await h.wait(2600);
          signal(h, true);
        },
        look: 3600,
      },
    ],
  },
  {
    name: "Something to listen to",
    says: "The archive of This American Life",
    begin: { bare: "held" },
    before: () => note("tab", null),
    steps: [
      {
        says: "Listen, before the list is here: blank strips",
        shows: ["Waiting for it: blank strips"],
        do: (h) => tab(h, "Listen"),
        look: 2400,
      },
      {
        says: "The strips slide in, one after the other",
        shows: ["Listen: the strips slide in"],
        do: async (h) => {
          table.come();
          await h.see(".episode");
        },
        look: 2200,
      },
      { says: "My list, down and up", do: (h) => h.read(2) },
      {
        says: "The whole archive by year",
        shows: ["By year"],
        do: async (h) => {
          await h.tap([".listen .chip", "By year"]);
          await h.rest();
          await h.wait(1200);
          await h.read(2);
        },
      },
      {
        says: "Looked for by name: nothing is called that",
        shows: ["Nothing is called that"],
        do: (h) => h.type("Find an episode", "zebra"),
        look: 2000,
      },
      {
        says: "This one is",
        do: (h) => h.type("Find an episode", "miles", { clear: true }),
        look: 1800,
      },
      {
        says: "Back to My list. A download: water fills the strip, and it jumps when it is here",
        shows: ["A download: water fills the strip"],
        do: async (h) => {
          await h.type("Find an episode", "", { clear: true });
          await h.tap([".listen .chip", /^My list/]);
          await h.rest();
          await h.tap(`.episode [aria-label^="Download"]`);
          h.show(false);
          await h.wait(4800);
        },
        look: 1600,
      },
      {
        says: "Every way a download can be: waiting, on the server, coming, failed, here, heard",
        shows: ["Every way a download can be"],
        do: async (h) => {
          top(h);
          downloads(h, [
            [550, "wanted"],
            [513, "server"],
            [109, "coming", 0.6],
            [487, "failed"],
            [218, "here", 1],
          ]);
        },
        look: 4500,
      },
      {
        says: "Done with a download: it asks, and the water runs out",
        shows: ["A download is removed"],
        do: async (h) => {
          downloads(h, [
            [550, "here", 1],
            [513, "here", 1],
          ]);
          await h.tap(`[aria-label="Remove the download of Three Miles"]`);
          await h.wait(1300);
          await h.tap(".episode-act .yes");
        },
        look: 2400,
      },
      {
        says: "With nothing downloaded at all",
        shows: ["Nothing is downloaded"],
        do: async (h) => {
          downloads(h, []);
          await h.tap([".listen .chip", /^On this/]);
        },
        look: 2200,
      },
      {
        says: "Held, an episode has its menu too",
        shows: ["An episode is held: its menu"],
        do: async (h) => {
          await h.tap([".listen .chip", /^My list/]);
          await h.rest();
          await h.hold((await strip(h, "Three Miles")).querySelector(".episode-open") as Element);
          await h.see(".choices");
        },
        look: 2400,
      },
      {
        says: "Heard it, says the menu, and the strip has its check mark",
        do: (h) => h.tap([".choices button", /^Heard it/]),
        look: 2000,
      },
    ],
  },
  {
    name: "On the way home",
    says: "The player, and all it does",
    steps: [
      {
        says: "Play. It goes on small, above the bar",
        shows: ["It plays, small, above the bar"],
        do: async (h) => {
          await tab(h, "Listen");
          await h.rest();
          await h.tap(`.mini [aria-label="Play"], .desk-player [aria-label="Play"]`);
          h.show(false);
        },
        look: 3400,
      },
      {
        says: "Touched, it unfolds into the player",
        shows: ["The player comes up"],
        do: openPlayer,
        look: 2400,
      },
      {
        says: "While it plays the paper drifts. Paused, it settles",
        shows: ["Playing: the paper drifts, and settles"],
        do: async (h) => {
          h.show(false);
          await h.wait(4000);
          await h.tap(".player .play");
        },
        look: 2400,
      },
      {
        says: "Along the river to another place",
        shows: ["Another place: along the river"],
        do: (h) => h.drag(".player .river", { from: [0.42, 0.5], x: 130, ms: 1500, rest: 400 }),
        look: 1600,
      },
      {
        says: "Or straight to a part",
        do: (h) => h.tap([".acts button", /Homo se Dice/]),
        look: 2000,
      },
      {
        says: "Faster, a step with each touch",
        shows: ["Faster"],
        do: async (h) => {
          for (let i = 0; i < 3; i++) {
            await h.tap(`.player-top [aria-label^="Speed"]`);
            await h.wait(500);
          }
        },
      },
      {
        says: "The sleep timer: when it stops by itself",
        shows: ["The sleep timer"],
        do: async (h) => {
          await h.tap(`.player-top [aria-label="Sleep timer"]`);
          await h.see(".choices");
        },
        look: 2400,
      },
      {
        says: "In half an hour. The moon stays lit, and it can be called off",
        shows: ["The sleep timer is on"],
        do: async (h) => {
          await h.tap([".choices button", /30 minutes/]);
          await h.gone(".sheet");
          await h.wait(1200);
          await h.tap(`.player-top [aria-label="Sleep timer is on"]`);
          await h.see(".choices");
          await h.wait(2200);
          await h.tap([".choices button", /^Do not stop/]);
          await h.gone(".sheet");
        },
      },
      { says: "What it is about, and whether it is on the phone", do: (h) => h.read(3) },
      {
        says: "Folded down, it is small again",
        shows: ["It goes down again"],
        do: foldPlayer,
        look: 1800,
      },
      {
        only: "phone",
        says: "And pulled down with a finger",
        shows: ["Pulled down with a finger"],
        do: async (h) => {
          await openPlayer(h);
          await h.rest();
          await h.wait(600);
          await h.drag(".player-pull", { from: [0.5, 0.35], y: 330, ms: 800, rest: 120 });
          await h.gone(".player");
        },
        look: 1800,
      },
      {
        says: "It was heard further on another device: carry on from here, or from there?",
        shows: ["Heard further on another device"],
        do: async (h) => {
          h.app.player.pause();
          await openPlayer(h);
          h.app.player.live.set({ second: 640, ask: { here: 640, there: 1390 } });
          await h.see(".ask");
          await h.rest();
          await h.wait(2600);
          await h.tap([".ask button", "23:10"]);
        },
      },
      {
        says: "Asked to play, and nothing is heard yet: the button already knows",
        shows: ["Asked to play, and nothing is heard yet"],
        do: async (h) => {
          h.app.player.live.set({ waiting: true });
          await h.wait(2800);
          h.app.player.live.set({ waiting: false });
        },
      },
      {
        says: "One that is still coming plays as well",
        shows: ["Not here yet: it is coming"],
        do: async (h) => {
          await foldPlayer(h);
          await h.tap((await strip(h, "Notes on Camp")).querySelector(".episode-open") as Element);
          await h.see(".player");
        },
        look: 2600,
      },
      {
        says: "And an old one, that has no parts",
        shows: ["An episode with no parts"],
        do: async (h) => {
          await foldPlayer(h);
          await h.tap(
            (await strip(h, "The Giant Pool of Money")).querySelector(".episode-open") as Element,
          );
          await h.see(".player");
        },
        look: 2600,
      },
      { says: "Down again", do: foldPlayer },
    ],
  },
  {
    name: "What you keep, and what you look for",
    says: "Saved, Finished, and Search",
    steps: [
      {
        says: "Saved, before anything is in it",
        shows: ["Saved: nothing is there"],
        do: (h) => tab(h, "Saved"),
        look: 2200,
      },
      {
        says: "Nor is anything finished",
        shows: ["Saved: nothing is finished"],
        do: (h) => h.tap([".chip", /^Finished/]),
        look: 2000,
      },
      {
        says: "A few days later there is more in it",
        shows: ["Saved, full"],
        do: async (h) => {
          await h.tap([".chip", /^Saved/]);
          for (const t of ["Blood Falls", "Quiet Days", "Toynbee tiles", "SCP-1389"])
            h.app.act({ kind: "keep", item: titled(h.app, t).id, kept: true });
          h.app.act({ kind: "done", item: titled(h.app, "Toynbee tiles").id });
          h.app.act({ kind: "done", item: titled(h.app, "The Emu War").id });
          await h.rest();
          await h.wait(1500);
          await h.read(2);
        },
      },
      {
        says: "One of them is read. It stays here, and says so",
        shows: ["Saved: one is read, and stays"],
        do: async (h) => {
          await card(h, "Quiet Days");
          await h.tap(`.tab[data-on] [aria-label="Done with Quiet Days"]`);
        },
        look: 2400,
      },
      {
        says: "Held: take it out, or be done with it",
        shows: ["Saved: a card is held"],
        do: async (h) => {
          await h.hold((await card(h, "SCP-1389")).querySelector(".card-open") as Element);
          await h.see(".choices");
          await h.wait(2400);
          await h.beside();
          await h.gone(".sheet");
        },
      },
      {
        says: "Finished ones can be read again",
        shows: ["One that is finished"],
        do: async (h) => {
          await h.tap([".chip", /^Finished/]);
          await h.rest();
          await h.wait(900);
          await openCard(h, "The Emu War");
          await h.rest();
          await h.wait(2000);
          await back(h);
        },
      },
      {
        says: "Search comes up as a page of its own",
        shows: ["Search opens"],
        do: async (h) => {
          await tab(h, "Browse");
          await h.rest();
          await searching(h);
        },
        look: 1800,
      },
      {
        says: "It finds what is on the table, what is read, what was removed, and all of the library",
        shows: ["Search: found, read and removed"],
        do: (h) => h.type("Search everything", "antimem"),
        look: 3400,
      },
      {
        says: "One that was never fetched: water, until its paper is cut",
        shows: ["One that was never fetched"],
        do: async (h) => {
          await h.tap([".row-open", /SCP-055/]);
          await h.see(".reader");
        },
        look: 4200,
      },
      {
        says: "Something else, and it takes a while",
        shows: ["Search: it takes a while"],
        do: async (h) => {
          await back(h);
          table.search = "slowly";
          await h.type("Search everything", "zebra", { clear: true });
        },
        look: 3600,
      },
      { says: "Nothing is called that", shows: ["Search: nothing is called that"], look: 1800 },
      { says: "And closed again", shows: ["And closes again"], do: leave },
    ],
  },
  {
    name: "Making it yours",
    says: "How much of what, and all the settings",
    steps: [
      { says: "Sources, and everything that can be set", do: settings, look: 1800 },
      { says: "From the top to the bottom", shows: ["Sources"], do: (h) => h.read(6) },
      {
        says: "More Wikipedia: an edge is dragged",
        shows: ["More of one: an edge is dragged"],
        do: (h) => h.drag(".mix-edge", { x: 40, ms: 1200, rest: 500 }),
        look: 2000,
      },
      {
        says: "One source is switched off, and on again",
        do: async (h) => {
          await h.tap(`.sources [aria-label="Slow Signals"]`);
          await h.wait(1300);
          await h.tap(`.sources [aria-label="Slow Signals"]`);
        },
      },
      {
        says: "A new feed. The address of its website is enough",
        shows: ["Adding a feed"],
        do: async (h) => {
          await h.tap("button.add");
          await h.type("Address of a feed or a website", "example.com");
          await h.tap(["form.add button", "Add"]);
        },
        look: 2600,
      },
      {
        says: "The row at the top leads to each part. Looks: night rises over the page",
        shows: ["Night rises over the page"],
        do: async (h) => {
          await part(h, "Looks");
          await h.wait(1400);
          await h.tap([".segments button", "Night"]);
        },
        look: 2600,
      },
      {
        says: "And day",
        shows: ["And day"],
        do: (h) => h.tap([".segments button", "Day"]),
        look: 2400,
      },
      {
        says: "Or as the phone has it",
        shows: ["As the phone"],
        do: async (h) => {
          await h.tap([".segments button", "As the phone"]);
          await h.wait(1500);
          h.app.settings({ theme: "day" });
        },
      },
      {
        says: "Episodes by their numbers, onto My list",
        do: async (h) => {
          await part(h, "My list");
          await h.wait(700);
          await h.type("Episode numbers", "904, 81");
          await h.tap([".group button", "Add"]);
        },
        look: 2200,
      },
      {
        says: "Another passcode: the one now, and the new one twice",
        shows: ["Changing the passcode"],
        do: async (h) => {
          await part(h, "Passcode and lock");
          await h.wait(900);
          await h.tap(["button", "Change the passcode"]);
          await h.see(".passcode[data-ready]");
          await h.rest();
          for (const [passcode, word] of [
            [DEMO_PASSCODE, "Continue"],
            ["246810", "Continue"],
            ["246810", "Change the passcode"],
          ] as const) {
            await h.keys(passcode);
            await h.tap([".group button", word]);
            await h.wait(500);
          }
        },
        look: 2600,
      },
      {
        says: "The lock, switched on, and after how long it asks",
        shows: ["The lock, switched on"],
        do: async (h) => {
          await h.tap(`[aria-label="Lock Cascade"]`);
          await h.rest();
          await h.wait(1200);
          await h.tap([".lock-choice .segments button", "1 min"]);
        },
        look: 1800,
      },
      {
        says: "A token for another program. It is shown once",
        shows: ["An API token, just made"],
        do: async (h) => {
          await part(h, "API tokens");
          await h.wait(700);
          await h.type("Name of the token", "Shortcuts");
          await h.tap([".group button", "Make one"]);
          await h.see(".made");
        },
        look: 2600,
      },
      {
        says: "Signing out is asked twice. Left alone, the question goes away",
        shows: ["What is asked twice"],
        do: async (h) => {
          await part(h, "This device");
          await h.wait(900);
          await h.tap([".group button", "Sign out"]);
          await h.wait(4600);
        },
      },
      { says: "Back to the table", do: leave },
    ],
  },
  {
    name: "The connection",
    says: "What goes over it, live",
    steps: [
      {
        says: "It is among the settings, after the API tokens",
        shows: ["The way to Connection"],
        do: async (h) => {
          await settings(h);
          await part(h, "Connection");
        },
        look: 2200,
      },
      {
        says: "The phone, the server and Supabase. A boat goes over with each question",
        shows: ["Connection, watched"],
        do: async (h) => {
          await h.tap(".onward");
          await h.see(".watched");
          h.show(false);
        },
        look: 5000,
      },
      { says: "How long answers take, and what was asked", do: (h) => h.read(3) },
      {
        says: "The same between the server and Supabase",
        shows: ["Connection: between the server and Supabase"],
        do: async (h) => {
          await h.to([".watched h2", /^Requests/]);
          await h.wait(700);
          await h.tap(".segments.two button:last-child");
        },
        look: 2600,
      },
      {
        says: "A story is changed on another device, and heard of here at once",
        shows: ["Connection: a story changed on another device"],
        do: async (h) => {
          await h.to([".watched h2", /^Requests/]);
          for (const path of ["cr_states saved ", "cr_listens  iPhone"]) {
            await h.wait(1500);
            const now = Date.now();
            watch.live = { on: true, heard: watch.live.heard + 1, last: now };
            log({ at: now, method: "LIVE", path, status: null, ms: 0 });
          }
        },
        look: 2600,
      },
      {
        says: "Tested, from here to Supabase and back",
        shows: ["Connection, tested"],
        do: async (h) => {
          await h.tap(["button", "Test the connection"]);
          await h.wait(1200);
          await h.read(2, false);
        },
        look: 2800,
      },
      { says: "And back", do: leave },
    ],
  },
  {
    name: "Behind the lock",
    says: "The passcode, wrong and right, and signing in",
    before: () => updateLock({ after: 0, fails: 0, until: 0, stale: false }),
    steps: [
      {
        says: "The lock is on. Among the open apps, Cascade hides what it shows",
        shows: ["Out of sight: hidden from the open apps"],
        do: async (h) => {
          await h.see(".card");
          h.app.settings({ lock_after_s: 0 });
          await h.wait(300);
          inHand(false);
        },
        look: 2600,
      },
      {
        says: "Taken out again, it asks for the passcode",
        shows: ["Locked"],
        do: async (h) => {
          inHand(true);
          await h.see(".lock .passcode[data-ready]");
        },
        look: 2000,
      },
      {
        says: "A wrong one: the dots shake",
        shows: ["Locked: a wrong passcode"],
        do: (h) => h.keys("111111"),
        look: 1800,
      },
      {
        says: "The right one: the sea goes down, and everything is as it was",
        shows: ["Locked: the right passcode, and it opens"],
        do: async (h) => {
          await h.keys(DEMO_PASSCODE);
          await h.gone(".lock");
        },
        look: 2200,
      },
      {
        says: "Five wrong ones: it waits before it can be tried again",
        shows: ["Locked: too many tries"],
        do: async (h) => {
          updateLock({ fails: 4 });
          inHand(false);
          await h.wait(400);
          inHand(true);
          await h.keys("111111");
        },
        look: 3400,
      },
      {
        says: "The passcode was changed on another device, and there is no signal. The old one is asked for",
        shows: ["Locked: the passcode was changed elsewhere"],
        do: async (h) => {
          await h.later("The next day, on the subway", {
            before: () => {
              updateLock({ after: 0, fails: 0, until: 0, stale: true, version: 0 });
              world.answers = "no";
              document.documentElement.dataset.lock = "locked";
            },
          });
          await h.keys("222222");
          await h.tap([".keys button", "Open"]);
        },
        look: 2600,
      },
      {
        says: "And the old one opens it",
        do: async (h) => {
          await h.keys(DEMO_PASSCODE);
          await h.tap([".keys button", "Open"]);
          await h.gone(".lock");
          updateLock({ after: null });
          h.app.settings({ lock_after_s: null });
        },
      },
      {
        says: "This device was signed out from another one. What is here stays",
        shows: ["This device was signed out"],
        do: async (h) => {
          h.app.view.set({ signedOut: true });
          await h.see(".signed-out");
        },
        look: 2800,
      },
      {
        says: "Sign in. The server is not reached yet",
        shows: ["Sign in: the server is not reached"],
        do: async (h) => {
          await h.tap([".signed-out button", "Sign in"]);
          await h.see(".passcode[data-ready]");
        },
        look: 2600,
      },
      {
        says: "Now it is",
        shows: ["Sign in"],
        do: (h) => h.later("With signal again", { on: "signin" }),
        look: 1800,
      },
      {
        says: "A wrong passcode",
        shows: ["Sign in: a wrong passcode"],
        do: async (h) => {
          await h.keys("111111");
          await h.wait(900);
        },
        look: 1800,
      },
      {
        says: "Too many of them: here the server counts",
        shows: ["Sign in: too many tries"],
        do: async (h) => {
          world.wrong = 4;
          await h.keys("222222");
          await h.wait(900);
        },
        look: 3000,
      },
      {
        says: "The right one, and Cascade opens",
        do: async (h) => {
          await h.later("Half a minute later", { on: "signin" });
          await h.keys(DEMO_PASSCODE);
          await h.see(".card");
        },
        look: 2200,
      },
    ],
  },
  {
    name: "When something goes wrong",
    says: "What it says then, and what can be done",
    steps: [
      {
        says: "The server is reached, but is not well",
        shows: ["The server has trouble"],
        do: async (h) => {
          await h.see(".card");
          h.app.show({ kind: "trouble", text: "Could not reach Supabase. Try again in a moment." });
        },
        look: 3600,
      },
      {
        says: "New stories are asked for, and none is ready yet",
        shows: ["Nothing new is ready yet"],
        do: async (h) => {
          h.app.show(null);
          table.deals = "nothing";
          await (wide() ? h.app.deal({ count: 6 }) : h.pull(190));
          await h.see(".toast-place[data-on] .toast", 6000);
        },
        look: 2800,
      },
      {
        says: "Or the server was not reached",
        shows: ["New things were not reached"],
        do: async (h) => {
          h.app.hush();
          await h.wait(400);
          table.deals = "no answer";
          await (wide() ? h.app.deal({ count: 6 }) : h.pull(190));
          await h.see(".toast-place[data-on] .toast", 6000);
        },
        look: 2800,
      },
      {
        says: "A story whose text does not come. It can be tried again",
        shows: ["Its text did not come"],
        do: async (h) => {
          h.app.hush();
          table.text = "never";
          await forget(h, "The Emu War");
          await openCard(h, "The Emu War");
          await h.see(".reader .trouble", 9000);
          await h.wait(2400);
          table.text = "slowly";
          await h.tap(".trouble .act");
          await h.see(".reader .prose p", 9000);
        },
        look: 1800,
      },
      {
        says: "The sound stops in the middle",
        shows: ["The sound stopped"],
        do: async (h) => {
          await back(h);
          await tab(h, "Listen");
          await h.rest();
          await openPlayer(h);
          await h.rest();
          h.app.player.live.set({ trouble: "The sound stopped. Press play to go on." });
        },
        look: 2600,
      },
      {
        says: "A source does not answer. What came from it is still here",
        shows: ["A source that does not answer"],
        do: async (h) => {
          h.app.player.live.set({ trouble: null });
          await foldPlayer(h);
          await tab(h, "Browse");
          const [first, ...rest] = DEMO_SOURCES();
          void h.app.store.ingest({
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
          note("lock", null);
          await settings(h);
          await h.wait(700);
          await h.tap([".sources .row-open", /Unusual Wikipedia/]);
        },
        look: 2400,
      },
      {
        says: "The browser may clear what is kept here, and says so",
        shows: ["The browser may clear what is here"],
        do: async (h) => {
          h.app.shelf.live.set({ lasting: false });
          await part(h, `On this ${place()}`);
        },
        look: 2600,
      },
      {
        says: "The lock, on a device that does not know the passcode yet: it asks once",
        shows: ["The lock, on a device that was signed in before"],
        do: async (h) => {
          await part(h, "Passcode and lock");
          await h.wait(700);
          await h.tap(`[aria-label="Lock Cascade"]`);
          await h.see(".lock-choice .passcode[data-ready]");
          await h.rest();
          await h.wait(1200);
          await h.keys(DEMO_PASSCODE);
          await h.tap([".lock-choice .keys button", "Lock"]);
          await h.gone(".lock-choice .passcode");
          await h.wait(900);
          await h.tap(`[aria-label="Lock Cascade"]`);
        },
      },
      {
        says: "The connection. Supabase does not answer",
        shows: ["Connection: Supabase does not answer"],
        do: async (h) => {
          world.connection = { reachable: false, schema_version: null, reset_passcode_env: true };
          world.traffic = "no answer";
          await part(h, "Connection");
          await h.wait(700);
          await h.tap(".onward");
          await h.see(".watched");
          h.show(false);
        },
        look: 4600,
      },
      {
        says: "It does again, but its tables are behind, and are updated by hand",
        shows: ["Connection: the tables are behind"],
        do: async (h) => {
          await leave(h);
          await h.gone(".watched");
          world.connection = { schema_version: 2 };
          world.traffic = "well";
          world.migrate = "by hand";
          if (!h.all(".parts").length) await settings(h);
          await part(h, "Connection");
          await h.tap(".onward");
          await h.see(".watched");
          await h.rest();
          await h.wait(1200);
          await h.tap(["button", "Update the tables"]);
          await h.wait(2300);
          await h.read(4, false);
        },
        look: 2400,
      },
      {
        says: "And now the server itself is gone",
        shows: ["Connection: the server is not reached"],
        do: async (h) => {
          h.all(".watched")[0]?.scrollTo({ top: 0, behavior: "smooth" });
          await h.wait(1000);
          world.answers = "no";
          h.app.view.set({ signal: false });
        },
        look: 4600,
      },
      {
        says: "All is well again. A new version waits until it is wanted",
        shows: ["A new version of the app"],
        do: async (h) => {
          world.answers = "well";
          h.app.view.set({ signal: true });
          await tab(h, "Browse");
          await h.gone(".panel");
          h.app.say("There is a new version", () => h.app.hush(), "Reload");
          await h.wait(2600);
          await h.tap([".toast button", "Reload"]);
        },
      },
      {
        says: "And small news are said at the bottom, and go by themselves",
        shows: ["A word at the bottom"],
        do: async (h) => {
          h.app.say("Kept on this device");
          await h.wait(4200);
        },
      },
    ],
  },
  {
    name: "Nothing left",
    says: "The empty pages",
    begin: { bare: "empty", episodes: "none", listed: false },
    steps: [
      {
        says: "Everything on the table was seen",
        shows: ["You have seen it all"],
        do: (h) => h.see(".block"),
        look: 2600,
      },
      {
        says: "And there is no signal for more",
        shows: ["You have seen it all, with no signal"],
        do: async (h) => {
          signal(h, false);
          await h.wait(2600);
        },
        look: 1800,
      },
      {
        says: "Listen, while the archive is still on its way",
        shows: ["The archive is on its way"],
        do: async (h) => {
          signal(h, true);
          h.app.show(null);
          await tab(h, "Listen");
        },
        look: 2400,
      },
      {
        says: "It came. My list is still empty",
        shows: ["Your list is empty"],
        do: async (h) => {
          await h.later("A little later", { begin: { listed: false } });
          await tab(h, "Listen");
          await h.see(".episode");
          await h.rest();
          await h.wait(800);
          await h.tap([".listen .chip", /^My list/]);
        },
        look: 2400,
      },
      {
        says: "And with every source switched off, it asks what you like",
        shows: ["Nothing is switched on"],
        do: async (h) => {
          await h.later("With nothing chosen", { begin: { bare: "empty", sources: [] } });
          await h.wait(2200);
          await h.tap([".no-sources button", "Choose"]);
          await h.see([".setup h1", "What do you like?"]);
        },
        look: 2200,
      },
    ],
  },
  {
    name: "By night",
    says: "The whole app once more, in the dark",
    theme: "night",
    steps: [
      {
        says: "The table at night",
        shows: ["Night: Browse"],
        do: async (h) => {
          await h.see(".card");
          await h.read(2);
        },
      },
      {
        says: "A story",
        shows: ["Night: a story"],
        do: async (h) => {
          await openCard(h, "Blood Falls");
          await h.rest();
          await h.wait(1200);
          await h.read(2);
          await back(h);
        },
      },
      {
        says: "An SCP page",
        shows: ["Night: an SCP page"],
        do: async (h) => {
          await openCard(h, "SCP-1772");
          await h.rest();
          await h.wait(1800);
          await back(h);
        },
      },
      {
        says: "A tale",
        shows: ["Night: a tale"],
        do: async (h) => {
          await openCard(h, "Introductory Antimemetics");
          await h.rest();
          await h.wait(1800);
          await back(h);
        },
      },
      {
        says: "The menu of a card",
        shows: ["Night: a card is held"],
        do: async (h) => {
          await h.hold((await card(h, "SCP-1772")).querySelector(".card-open") as Element);
          await h.see(".choices");
          await h.wait(2000);
          await h.tap([".choices button", /^Save it/]);
          await h.gone(".sheet");
        },
      },
      {
        says: "Listen",
        shows: ["Night: Listen"],
        do: async (h) => {
          await tab(h, "Listen");
          await h.rest();
          await h.wait(1200);
          await h.read(1);
        },
      },
      {
        says: "The player",
        shows: ["Night: the player"],
        do: async (h) => {
          await openPlayer(h);
          await h.rest();
          await h.wait(1800);
          await h.read(2);
          await foldPlayer(h);
        },
      },
      {
        says: "Saved",
        shows: ["Night: Saved"],
        do: async (h) => {
          for (const t of ["Quiet Days", "Toynbee tiles", "SCP-1389"])
            h.app.act({ kind: "keep", item: titled(h.app, t).id, kept: true });
          await tab(h, "Saved");
        },
        look: 2400,
      },
      {
        says: "Search",
        shows: ["Night: Search"],
        do: async (h) => {
          await tab(h, "Browse");
          await h.rest();
          await searching(h);
          await h.type("Search everything", "antimem");
        },
        look: 2400,
      },
      {
        says: "Sources, and the connection",
        shows: ["Night: Sources", "Night: Connection"],
        do: async (h) => {
          await leave(h);
          await h.gone(".panel");
          await settings(h);
          await h.read(4, false);
          await part(h, "Connection");
          await h.wait(900);
          await h.tap(".onward");
          await h.see(".watched");
          await h.rest();
          await h.wait(1800);
          await h.read(3);
          await leave(h);
        },
      },
      {
        says: "No signal",
        shows: ["Night: no signal"],
        do: async (h) => {
          if (h.all(".panel").length) await leave(h);
          await h.gone(".panel");
          signal(h, false);
        },
        look: 3600,
      },
      {
        says: "And the lock",
        shows: ["Night: locked"],
        do: async (h) => {
          signal(h, true);
          h.app.show(null);
          h.app.settings({ lock_after_s: 0 });
          await h.wait(200);
          inHand(false);
          await h.wait(300);
          inHand(true);
          await h.see(".lock .passcode[data-ready]");
          await h.rest();
          await h.wait(1500);
          await h.keys(DEMO_PASSCODE);
          await h.gone(".lock");
        },
      },
    ],
  },
  {
    name: "Another server, by night",
    says: "Setup once more, on its other ways",
    theme: "night",
    on: "setup",
    before: () => {
      world.answers = "no";
      at("connect", {
        supabase_url: "https://supabase.example.com",
        from_env: {
          supabase_url: false,
          anon_key: true,
          service_role_key: true,
          database_url: false,
        },
      })();
    },
    steps: [
      {
        says: "The server is not up yet",
        shows: ["Setup: the server does not answer"],
        do: (h) => h.see([".passcode-go button", "Try again"]),
        look: 2400,
      },
      {
        says: "Now it is. The keys were set on the server, and are not asked for",
        shows: ["Setup: set by the server, or saved", "Night: setup"],
        do: async (h) => {
          world.answers = "well";
          await h.tap([".passcode-go button", "Try again"]);
          await h.see(".fields");
        },
        look: 2800,
      },
      {
        says: "It may not make the tables itself: the SQL to paste is here, with a button to copy it",
        shows: ["Setup: by hand, with SQL to paste"],
        do: async (h) => {
          world.migrate = "by hand";
          await h.tap([".setup-go button", "Set up the database"]);
          await h.see([".setup-go button", "I have run it"], 20_000);
          await h.rest();
          await h.wait(1500);
          await h.read(2);
        },
      },
      {
        says: "It was pasted, and is looked for again",
        do: async (h) => {
          world.migrate = "well";
          await h.tap([".setup-go button", "I have run it"]);
          await h.see([".setup h1", "Choose a passcode"], 25_000);
        },
      },
      {
        says: "The passcode, twice",
        do: async (h) => {
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Continue"]);
          await h.see([".setup h1", "Enter it again"]);
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Set the passcode"]);
          await h.see([".setup h1", "What do you like?"]);
        },
      },
      {
        says: "The table is filled. One source does not answer, and the rest goes on",
        shows: ["Setup: a source does not answer", "Night: filling the table"],
        do: async (h) => {
          world.library = "one fails";
          await h.tap([".setup-go button", "Fill my table"]);
          await h.see([".setup h1", "The table is set"], 30_000);
        },
      },
      {
        says: "The key of the server was changed, and the saved settings cannot be read",
        shows: ["Setup: the saved settings cannot be read"],
        do: async (h) => {
          await h.later("Some months later", {
            on: "setup",
            before: at("connect", { unreadable: true }),
          });
          await h.see(".setup-trouble");
        },
        look: 2800,
      },
      {
        says: "The passcode was forgotten, and taken away on the server: a new one",
        shows: ["A passcode that was taken away: a new one"],
        do: async (h) => {
          await h.later("A forgotten passcode", {
            on: "setup",
            before: at("passcode", { passcode_reset: true, reset_passcode_env: true }),
          });
          await h.see(".passcode[data-ready]");
          await h.wait(1200);
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Continue"]);
          await h.see([".setup h1", "Enter it again"]);
          await h.keys(DEMO_PASSCODE);
          await h.tap([".setup-go button", "Set the passcode"]);
        },
      },
      {
        says: "One thing is left to do on the server",
        shows: ["After that: one thing is left"],
        do: (h) => h.see([".setup h1", "One thing is left"]),
        look: 2800,
      },
      {
        says: "Signing in, by night",
        shows: ["Night: signing in"],
        do: async (h) => {
          await h.later("On another phone", { on: "signin" });
          await h.keys(DEMO_PASSCODE);
          await h.see(".card");
        },
        look: 2400,
      },
    ],
  },
];
