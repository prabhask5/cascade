// Fills the local stack with invented stories and episodes: the same names, numbers and dates each time.
//
//   pnpm dev:seed                 60 stories
//   pnpm dev:seed --stories 5     few, or as many as you like
//
// It needs `pnpm stack:up` and a Cascade that runs (`pnpm dev`). One that is not set up yet is set up here,
// with the passcode 246810 and every source off, so that nothing is fetched from the internet. What the local
// stack held of stories, episodes and places is replaced. It never talks to anything but this machine.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";

const PASSCODE = "246810";
const OWNER = "owner@cascade.local";

/** An id made of a name: the same name has the same one. */
const idOf = (name: string): string => {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const DAY = 86_400_000;
const START = Date.UTC(2026, 10, 1, 8);
const when = (days: number) => new Date(START + days * DAY).toISOString();

const PLACES = [
  "Harbour",
  "Lighthouse",
  "Quarry",
  "Orchard",
  "Tunnel",
  "Ferry",
  "Observatory",
  "Mill",
];
const ODD = ["Upside-Down", "Silent", "Borrowed", "Second", "Unfinished", "Travelling", "Glass"];
const MADE = ["The clerk", "A. Nonymous", "The night editor"];
const KINDS = ["wiki", "scp", "tale", "feed"] as const;

const paragraphs = (about: string, n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<p>${about} is invented, and this is paragraph ${i + 1} of ${n}. It goes on for a few sentences, as a real one would, so that a page can be scrolled and a place in it kept. Nobody has ever seen it.</p>`,
  ).join("");

/** All that is put in. `of` keeps the ids of one owner apart from another's. */
function invented(stories: number, of: string) {
  const items = Array.from({ length: stories }, (_, i) => {
    const kind = KINDS[i % KINDS.length] as (typeof KINDS)[number];
    const name = `The ${ODD[i % ODD.length]} ${PLACES[Math.floor(i / 3) % PLACES.length]}`;
    const title = kind === "scp" ? `SCP-${9000 + i}` : i < 56 ? name : `${name}, part ${i}`;
    // The last few of every twenty were dealt with already: one begun, one saved, two finished.
    const state = ({ 16: "open", 17: "later", 18: "finished", 19: "finished" } as const)[i % 20];
    const long = 3 + ((i * 7) % 18);
    const [id, at] = [idOf(`${of}story ${i}`), when(30 + i / 60)];
    const story = {
      id,
      key: `seed:${i}`,
      kind,
      title,
      label: { wiki: "Wikipedia", scp: "SCP page, Safe", tale: "SCP tale", feed: "Field Notes" }[
        kind
      ],
      author: kind === "tale" || kind === "feed" ? (MADE[i % MADE.length] as string) : null,
      class: kind === "scp" ? "safe" : null,
      blurb: i % 9 === 0 ? "" : `What is known of ${title}, in one invented sentence.`,
      minutes: long,
      url: `https://example.com/stories/${i}`,
      credit: "Invented",
      art: `${kind}/${idOf(`art ${i}`).slice(0, 8)}`,
      published_at: kind === "feed" ? when(i / 4) : null,
      created_at: when(i / 4),
    };
    const body = {
      item_id: id,
      html: `${paragraphs(title, Math.ceil(long / 2))}<h2>Later</h2>${paragraphs(title, Math.floor(long / 2))}`,
    };
    const stands = {
      item_id: id,
      state: state ?? "table",
      kept: state === "later",
      place: state === "open" ? 0.4 : state === "finished" ? 1 : 0,
      dealt: stories - i,
      at,
      finished_at: state === "finished" ? at : null,
    };
    return { story, body, stands };
  });
  const episodes = Array.from({ length: 24 }, (_, i) => ({
    number: 1 + i * 9,
    title: `${ODD[i % ODD.length]} ${PLACES[i % PLACES.length]}`,
    aired: when(-i * 40).slice(0, 10),
    summary: `An invented episode about the ${(PLACES[i % PLACES.length] as string).toLowerCase()}.`,
    acts: [
      { title: "Prologue", minutes: 5 },
      { title: "Act One: The Way There", minutes: 21 },
      { title: "Act Two: The Way Back", minutes: 18 + (i % 9) },
    ],
    minutes: 44 + (i % 9),
    url: `https://example.com/episodes/${1 + i * 9}`,
  }));
  const listens = [
    { number: 1, second: 1390, heard: false, on_list: true, list_order: 1 },
    { number: 10, second: 0, heard: false, on_list: true, list_order: 2 },
    { number: 19, second: 2640, heard: true, on_list: false, list_order: null },
  ].map((l, i) => ({ ...l, duration: 2640, at: when(31 + i), device: "A phone" }));
  return { items, episodes, listens };
}

/** Puts it in, in the place of what the owner had. */
export async function fill(db: pg.ClientBase, user: string, stories: number, of = "") {
  const { items, episodes, listens } = invented(stories, of);
  const put = async (table: string, rows: Record<string, unknown>[]) => {
    for (const row of rows) {
      const names = Object.keys(row);
      await db.query(
        `insert into public.${table} (user_id, ${names.join(", ")}) values ($1, ${names.map((_, i) => `$${i + 2}`).join(", ")})`,
        [user, ...Object.values(row).map((v) => (Array.isArray(v) ? JSON.stringify(v) : v))],
      );
    }
  };
  await db.query("begin");
  try {
    for (const table of ["cr_listens", "cr_episodes", "cr_items"])
      await db.query(`delete from public.${table} where user_id = $1`, [user]);
    await put(
      "cr_items",
      items.map((each) => each.story),
    );
    await put(
      "cr_bodies",
      items.map((each) => each.body),
    );
    await put(
      "cr_states",
      items.map((each) => each.stands),
    );
    await put("cr_episodes", episodes);
    await put(
      "cr_listens",
      listens.map((l) => ({ ...l, furthest: l.second, heard_at: l.heard ? l.at : null })),
    );
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
  return { stories: items.length, episodes: episodes.length };
}

/** Sets up a Cascade that is new, by its own API. */
async function setUp(app: string, stack: Record<string, string>) {
  const send = async (at: string, data: unknown, token?: string) => {
    const answer = await fetch(`${app}/api/v1${at}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
    if (!answer.ok) throw new Error(`${at} answered ${answer.status}: ${await answer.text()}`);
    return (await answer.json()) as { access_token?: string };
  };
  await send("/setup/connect", {
    supabase_url: stack.SUPABASE_URL,
    anon_key: stack.SUPABASE_ANON_KEY,
    service_role_key: stack.SUPABASE_SERVICE_ROLE_KEY,
  });
  await send("/setup/migrate", {});
  await send("/setup/passcode", { passcode: PASSCODE, confirm: PASSCODE });
  const device = { name: "Seed", kind: "client" };
  const { access_token } = await send("/auth/passcode", { passcode: PASSCODE, device });
  const none = { wiki: false, scp: false, tale: false, episodes: false, feeds: [] };
  await send("/setup/sources", none, access_token);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      stories: { type: "string", default: "60" },
      app: { type: "string", default: "http://localhost:3000" },
    },
  });
  const stories = Number(values.stories);
  if (!Number.isInteger(stories) || stories < 0) throw new Error("--stories is a whole number.");
  const stack = Object.fromEntries(
    readFileSync(path.join(import.meta.dirname, "supabase/dev.env"), "utf8")
      .split("\n")
      .filter((line) => /^\w+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
  for (const address of [values.app, stack.DATABASE_URL as string])
    if (!["localhost", "127.0.0.1"].includes(new URL(address).hostname))
      throw new Error(`${address} is not on this machine.`);
  const now = (await (await fetch(`${values.app}/api/v1/instance`)).json()) as { stage: string };
  if (now.stage !== "complete") await setUp(values.app, stack);
  const db = new pg.Client({ connectionString: stack.DATABASE_URL });
  await db.connect();
  try {
    const found = await db.query("select id from auth.users where email = $1", [OWNER]);
    const user = found.rows[0]?.id as string | undefined;
    if (!user) throw new Error("This Cascade uses another Supabase than the local stack.");
    const put = await fill(db, user, stories);
    console.info(`${put.stories} stories and ${put.episodes} episodes are in the local stack.`);
    if (now.stage !== "complete") console.info(`The passcode is ${PASSCODE}.`);
  } finally {
    await db.end();
  }
}
