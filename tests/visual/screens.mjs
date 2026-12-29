// How to get the demo to each screen of the board. Shared by the comparison and the tests.
/**
 * `without`: parts [x, y, width, height] that are not compared, each for the reason beside it.
 * @typedef {{ name: string, width?: number, height?: number, night?: boolean, path?: string, ready?: string, before?: (p: import("@playwright/test").Page) => Promise<unknown>, go?: (p: import("@playwright/test").Page) => Promise<unknown>, without?: [number, number, number, number][] }} Screen
 */

const card = (/** @type {import("@playwright/test").Page} */ p, /** @type {string} */ title) =>
  p.locator(".card, .carry-card").filter({ hasText: title }).first().locator("button").first();
const tab = (
  /** @type {import("@playwright/test").Page} */ p,
  /** @type {string} */ name,
  bar = ".bar",
) => p.locator(bar).getByRole("button", { name }).click();
const playing = (/** @type {import("@playwright/test").Page} */ p) =>
  p.evaluate(() => /** @type {any} */ (window).cascade.player.live.set({ playing: true }));
const heard = async (/** @type {import("@playwright/test").Page} */ p) => {
  await playing(p);
  await tab(p, "Listen");
};

/** The board's sample counts, where the demo has fewer things than they say. */
const says = (
  /** @type {import("@playwright/test").Page} */ p,
  /** @type {Record<string, string>} */ words,
) =>
  p.evaluate((words) => {
    const walk = document.createTreeWalker(
      document.querySelector(".app") ?? document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (words[n.data]) n.data = words[n.data];
  }, words);
const alone = (/** @type {import("@playwright/test").Page} */ p) =>
  p.evaluate(() => {
    for (const number of [904, 513])
      /** @type {any} */ (window).cascade.store.act({ kind: "heard", number, heard: true });
  });

/** @type {[number, number, number, number][]} */
const FOOT = [[16, 640, 200, 170]];
/** @type {[number, number, number, number][]} */
const ART = [[0, 0, 390, 250]];
/** The waves drift; and what the river shows is drawn by the app to the pixel, by the board in steps. */
/** @type {[number, number, number, number][]} */
const DESK_ART = [[228, 24, 1024, 230]];
/** The episode of the board is on this device, and the fourth of a long list. */
const mine = (/** @type {import("@playwright/test").Page} */ p) =>
  says(p, {
    "45 MB, plays with no signal": "51 MB, plays with no signal",
    "Not on My list": "On My list",
    "7 are": "Number 4 of 136",
    "Put on": "Take off",
    "On this computer": p.viewportSize()?.width === 390 ? "On this phone" : "On this computer",
  });

/** A server at a step of setup, for its pages. @param {string} stage @param {object} more */
const at =
  (stage, more = {}) =>
  async (/** @type {import("@playwright/test").Page} */ p) => {
    const env = {
      supabase_url: false,
      anon_key: false,
      service_role_key: false,
      database_url: false,
    };
    await p.route("**/api/v1/setup/state", (r) =>
      r.fulfill({
        json: {
          stage,
          unreadable: false,
          from_env: env,
          has_database_url: false,
          supabase_url: null,
          secret_from: "file",
          passcode: null,
          passcode_version: 0,
          passcode_reset: false,
          reset_passcode_env: false,
          ...more,
        },
      }),
    );
    const ok = (/** @type {string} */ id) => ({ id, label: id, ok: true, message: "" });
    await p.route("**/api/v1/setup/connect", (r) =>
      r.fulfill({ json: { ok: true, checks: ["url", "auth", "rest"].map(ok), state: null } }),
    );
  };

/** @type {Screen[]} */
export const SCREENS = [
  { name: "Browse" },
  {
    name: "BrowseSCP",
    go: async (p) => {
      await p.evaluate(() => {
        const { store } = /** @type {any} */ (window).cascade;
        const all = [...store.snapshot.items.values()];
        const of = (/** @type {string} */ t) => all.find((i) => i.title === t);
        store.act({ kind: "remove", item: of("SCP-1389").id });
        void store.ingest({ seq: 1, more: false, items: [{ ...of("SCP-7328"), dealt: 2000 }] });
      });
      await p.getByRole("button", { name: "SCP", exact: true }).click();
    },
  },
  {
    name: "Search",
    go: async (p) => {
      await p.getByRole("button", { name: "Search" }).first().click();
      await p.getByRole("searchbox", { name: "Search everything" }).fill("antimem");
    },
  },
  {
    name: "Saved",
    go: async (p) => {
      await p.evaluate(() => {
        const { store } = /** @type {any} */ (window).cascade;
        const all = [...store.snapshot.items.values()];
        const of = (/** @type {string} */ t) => all.find((i) => i.title === t).id;
        const save = (/** @type {string} */ t) =>
          store.act({ kind: "keep", item: of(t), kept: true });
        // One after another: the latest stands first.
        save("Blood Falls");
        save("Quiet Days");
        save("Toynbee tiles");
        store.act({ kind: "done", item: of("Toynbee tiles") });
        save("SCP-1389");
      });
      await tab(p, "Saved");
      await p.waitForTimeout(200);
      await says(p, { "Finished 1": "Finished 12" });
    },
  },
  {
    name: "Sources",
    go: async (p) => {
      await p.getByRole("button", { name: "Sources and settings" }).first().click();
      await p.waitForTimeout(700);
      await p.evaluate(() => {
        for (const e of document.querySelectorAll(".holds > div:nth-child(3) span"))
          e.textContent = e.textContent?.replace("11 stories", "42 stories") ?? "";
      });
    },
  },
  // The demo has read nothing yet, where the board shows a third of it read; and it names its source under the text.
  { name: "ReadWiki", without: FOOT, go: (p) => card(p, "Blood Falls").click() },
  { name: "ReadSCP", without: FOOT, go: (p) => card(p, "SCP-1772").click() },
  { name: "ReadTale", without: FOOT, go: (p) => card(p, "Introductory Antimemetics").click() },
  // The Motion page has the strip fill with water as it comes, which its still picture does not show.
  { name: "Listen", without: [[16, 532, 358, 70]], go: heard },
  // The Motion page has the paper of the player as waves that drift, where its still picture is cut paper.
  {
    name: "Player",
    without: ART,
    go: async (p) => {
      await heard(p);
      await p.waitForTimeout(500);
      await p.locator(".mini button").first().click();
      await p.waitForTimeout(1500);
      await mine(p);
    },
  },
  {
    name: "Remove",
    go: async (p) => (
      await alone(p),
      await p.waitForTimeout(700),
      p.evaluate(() => {
        const { store, view } = /** @type {any} */ (window).cascade;
        view.set({
          menu: { item: [...store.snapshot.items.values()].find((i) => i.title === "SCP-1772").id },
        });
      })
    ),
  },
  { name: "NightBrowse", night: true },
  { name: "NightRead", night: true, without: FOOT, go: (p) => card(p, "Blood Falls").click() },
  {
    name: "NightPlayer",
    night: true,
    without: ART,
    go: async (p) => {
      await heard(p);
      await p.waitForTimeout(500);
      await p.locator(".mini button").first().click();
      await p.waitForTimeout(1500);
      await mine(p);
    },
  },
  {
    name: "DeskBrowse",
    width: 1280,
    height: 860,
    // The board guessed the height of some cards, and left room under them: the next ones lie a little lower.
    without: [
      [232, 430, 736, 330],
      [232, 836, 1048, 24],
    ],
    go: async (p) => {
      await playing(p);
      await p.evaluate(() => {
        const { store } = /** @type {any} */ (window).cascade;
        const order = [
          "Blood Falls",
          "Introductory Antimemetics",
          "The Emu War",
          "The last lighthouse keeper’s log",
          "Toynbee tiles",
          "SCP-7328",
          "Dancing plague of 1518",
          "SCP-1772",
        ];
        const all = [...store.snapshot.items.values()];
        void store.ingest({
          seq: 1,
          more: false,
          items: order.map((t, i) => ({ ...all.find((x) => x.title === t), dealt: 3000 - i })),
        });
      });
      await p.waitForTimeout(700);
      await p.locator(".card").filter({ hasText: "The Emu War" }).hover();
    },
  },
  // The demo has read nothing yet, and leaves the words after the end to the source.
  {
    name: "DeskRead",
    width: 1280,
    height: 860,
    without: [[350, 660, 240, 70]],
    go: async (p) => {
      await playing(p);
      await card(p, "Blood Falls").click();
    },
  },
  {
    name: "DeskPlayer",
    width: 1280,
    height: 860,
    without: DESK_ART,
    go: async (p) => {
      await playing(p);
      await tab(p, "Listen", ".side");
      await p.waitForTimeout(500);
      await p.locator(".desk-name").click();
      await p.waitForTimeout(1700);
      await mine(p);
    },
  },
  {
    name: "DeskSearch",
    width: 1280,
    height: 860,
    go: async (p) => {
      await playing(p);
      await tab(p, "Search", ".side");
      await p.getByRole("searchbox", { name: "Search everything" }).fill("antimem");
      await p.evaluate(() => /** @type {HTMLElement} */ (document.activeElement)?.blur());
    },
  },
  // The boats are on their way, and the numbers go on.
  {
    name: "DeskConnection",
    width: 1280,
    height: 860,
    without: [
      [232, 96, 1000, 214],
      [232, 376, 230, 24],
      [252, 630, 580, 122],
      [1060, 490, 180, 250],
      [208, 740, 1072, 120],
    ],
    go: async (p) => {
      await tab(p, "Sources", ".side");
      await p.waitForTimeout(500);
      await p.locator(".onward").click();
      await p.waitForTimeout(700);
    },
  },
  {
    name: "Setup1",
    path: "/setup",
    ready: ".welcome",
    before: at("connect"),
    go: async (p) => {
      await p.getByRole("button", { name: "Get started" }).click();
      await p.getByLabel("Address").fill("https://supabase.example.com");
      // Keys are not shown as they are typed; the board shows the beginning of one.
      await p
        .getByLabel("Anon key")
        .evaluate((/** @type {HTMLInputElement} */ e) => e.classList.remove("hidden-letters"));
      await p.getByLabel("Anon key").fill("eyJhbGciOi…");
      await p.getByLabel("Service role key").focus();
      await p.waitForTimeout(300);
      await p.evaluate(() => {
        /** @type {HTMLElement} */ (document.activeElement)?.blur();
        for (const e of document.querySelectorAll("input")) e.placeholder = "";
      });
    },
  },
  {
    name: "Setup2",
    // The small print is in another letter on the board, which forgot to name one.
    without: [
      [30, 310, 340, 45],
      [30, 430, 340, 50],
      [30, 535, 340, 45],
    ],
    path: "/setup",
    ready: ".likes",
    before: at("complete"),
    go: (p) =>
      p
        .evaluate(() =>
          /** @type {HTMLElement} */ (document.querySelectorAll(".likes button")[3])?.click(),
        )
        .then(() => p.evaluate(() => document.querySelector(".feeds")?.remove())),
  },
  {
    name: "SetupWork",
    // The dots are in the middle of a movement.
    without: [
      [300, 360, 80, 50],
      [300, 452, 80, 50],
      [300, 544, 80, 50],
    ],
    path: "/setup",
    ready: ".likes",
    before: async (p) => {
      await at("complete")(p);
      const step = (
        /** @type {string} */ id,
        /** @type {string} */ state,
        /** @type {number} */ count,
      ) => ({
        id,
        state,
        count,
        message: null,
      });
      const library = {
        steps: [
          step("wiki", "done", 52679),
          step("scp", "done", 9990),
          step("tale", "running", 3200),
          step("episodes", "running", 412),
        ],
        ready: 7,
        done: false,
      };
      await p.route("**/api/v1/auth/session", (r) =>
        r.fulfill({ json: { access_token: "x", expires_at: 9e9 } }),
      );
      for (const path of ["sources", "library"])
        await p.route(`**/api/v1/setup/${path}`, (r) => r.fulfill({ json: library }));
    },
    go: async (p) => {
      await p.getByRole("button", { name: "Fill my table" }).click();
      await p.waitForTimeout(2000);
    },
  },
  {
    name: "SetupDone",
    path: "/setup?step=done",
    ready: ".notes",
    before: at("complete"),
  },
];
