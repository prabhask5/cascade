// How to get the demo to each screen of the board. Shared by the comparison and the tests.
/** @typedef {{ name: string, width?: number, height?: number, night?: boolean, path?: string, ready?: string, go?: (p: import("@playwright/test").Page) => Promise<unknown>, most?: number }} Screen */

const card = (/** @type {import("@playwright/test").Page} */ p, /** @type {string} */ title) =>
  p.locator(".card, .carry-card").filter({ hasText: title }).first().locator("button").first();
const tab = (/** @type {import("@playwright/test").Page} */ p, /** @type {string} */ name) =>
  p.locator(".bar").getByRole("button", { name }).click();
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
        for (const t of [
          "Why old maps drew the sea in stripes",
          "Quiet Days",
          "Dancing plague of 1518",
        ])
          store.act({ kind: "later", item: all.find((i) => i.title === t).id });
      });
      await tab(p, "Saved");
      await p.waitForTimeout(200);
      await says(p, { "Later 3": "Later 5", "Kept 0": "Kept 12", "Finished 0": "Finished 208" });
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
  { name: "ReadWiki", go: (p) => card(p, "Blood Falls").click() },
  { name: "ReadSCP", go: (p) => card(p, "SCP-1772").click() },
  { name: "ReadTale", go: (p) => card(p, "Introductory Antimemetics").click() },
  { name: "Listen", go: heard },
  {
    name: "Player",
    go: async (p) => {
      await heard(p);
      await p.waitForTimeout(500);
      await p.locator(".mini button").first().click();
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
  { name: "NightRead", night: true, go: (p) => card(p, "Blood Falls").click() },
  {
    name: "NightPlayer",
    night: true,
    go: async (p) => {
      await heard(p);
      await p.waitForTimeout(500);
      await p.locator(".mini button").first().click();
    },
  },
  {
    name: "DeskBrowse",
    width: 1280,
    height: 860,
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
  {
    name: "DeskRead",
    width: 1280,
    height: 860,
    go: async (p) => {
      await playing(p);
      await card(p, "Blood Falls").click();
    },
  },
];
