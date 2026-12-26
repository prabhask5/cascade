// What comes later in the demo: the stories that are dealt, and the texts that are fetched.
import type { ApiToken, Item, Source } from "@cascade/shared/api";
import type { App } from "./app";
import { id, type Sample, source } from "./demo";
import { world } from "./demo-server";

/** What is dealt later. */
export const MORE: Sample[] = [
  [
    "wiki",
    "Great Molasses Flood",
    "Wikipedia",
    "In 1919 a tank burst in Boston, and a brown wave went down the street.",
    7,
    "f-tiles",
    "<p>It was warm for January, and the tank had groaned since it was built. At half past twelve on 15 January 1919 it gave way, and more than eight million litres of molasses went out into the North End.</p><p>The wave stood as high as a house and moved faster than a person can run. The harbour stayed brown until summer.</p>",
  ],
  [
    "scp",
    "SCP-2006",
    "SCP page, Keter",
    "It wants to be frightening, and is told that it is.",
    8,
    "f-scp2",
    "<p>SCP-2006 can take any shape it likes. What it likes is to frighten people, and all it knows of fear comes from old films.</p><p>Staff are asked to scream convincingly. It must not learn that there is anything worse than a gorilla in a diving helmet.</p>",
  ],
  [
    "wiki",
    "Kentucky meat shower",
    "Wikipedia",
    "For some minutes in 1876, it rained meat on one farm.",
    4,
    "f-emu",
    "<p>The sky was clear over Olympia Springs on 3 March 1876 when pieces of meat began to fall. They covered a strip of ground about ninety metres long.</p><p>Two men tasted it, and said mutton or venison. The best explanation is still a flock of vultures that had eaten too much.</p>",
  ],
  [
    "feed",
    "How to fold a boat that floats",
    "Field Notes",
    "",
    3,
    "f-feed1",
    "<p>The paper matters more than the folds. Take one that is a little waxed, and press each edge twice.</p><p>Open it from below, slowly. It will want to be a hat first. Everything that floats was a hat for a moment.</p>",
  ],
  [
    "tale",
    "Night Shift",
    "SCP tale",
    "",
    9,
    "f-tale2",
    "<p>Between two and four the building made its own weather. She had stopped writing that down.</p><p>There were nine doors on the round and she tried each of them. The tenth she only wished good night.</p>",
  ],
  [
    "wiki",
    "Gävle goat",
    "Wikipedia",
    "Each winter a town builds a giant straw goat, and each winter somebody wants to burn it.",
    6,
    "f-wiki",
    "<p>The first was put up in 1966, thirteen metres tall, and burned on New Year’s Eve. It has been rebuilt every year since, and fewer than half have lived to see January.</p><p>It has been guarded, fireproofed and filmed. One year a car drove into it.</p>",
  ],
  [
    "scp",
    "SCP-3417",
    "SCP page, Euclid",
    "A lift that stops at one floor too many.",
    6,
    "b-scp",
    "<p>SCP-3417 is a lift in an office building of eleven floors. About once a week it stops between the seventh and the eighth, and the doors open.</p><p>The corridor behind them is carpeted, and well lit. Somebody has left a cup there, and it is still warm.</p>",
  ],
  [
    "feed",
    "A radio station that only counts",
    "Slow Signals",
    "",
    5,
    "f-feed2",
    "<p>Turn the dial at night and there it is, between two others: a voice that reads out numbers, five at a time, and never says why.</p><p>There were dozens once. The ones that are left have not changed their voices since the seventies.</p>",
  ],
];
/** The texts of what is on the table from the beginning, but for the first ones. */
export const TEXTS: Record<string, string> = {
  "The last lighthouse keeper’s log":
    "<p>The light was made automatic on a Tuesday, and nobody came to tell him. He wrote it down with the weather: wind from the west, visibility good, no longer needed.</p><p>He stayed for eleven more years. The lamp turned by itself, and he went up every evening all the same, to look at it.</p><p>The log ends in the middle of a line. The last word in it is a ship’s name, and she passed that night, in a flat sea, an hour after he had written it.</p>",
  "Toynbee tiles":
    "<p>The first ones were seen in the 1980s, pressed into the asphalt of busy crossings. They are about the size of a number plate, and most say the same thing, about resurrecting the dead on planet Jupiter.</p><p>Several hundred have been counted since, in some two dozen cities of the United States and a few in South America.</p><p>How they are laid was worked out by looking at a fresh one: tar paper goes on top, and the traffic does the rest. Who laid them has been guessed at, and never shown.</p>",
  "SCP-7328":
    "<p>SCP-7328 is a vessel some four hundred kilometres long, adrift beyond the orbit of Neptune. Nothing aboard it moves, and nothing has for a very long time.</p><p>The object is considered neutralized. Observation goes on, for want of anything else to do about it.</p>",
  "Dancing plague of 1518":
    "<p>In July 1518 a woman stepped into a street in Strasbourg and began to dance. Within a week some three dozen others had joined her, and by August there were hundreds.</p><p>The city’s physicians ruled out the stars and settled on hot blood. The cure was more dancing: halls were cleared, a stage was built and musicians were paid.</p><p>It stopped in September, about as suddenly as it had begun.</p>",
  "Quiet Days":
    "<p>On the quiet days they tested the alarms. It took all morning, and in the afternoon there was tea.</p><p>Nobody said that it had been quiet. It was a rule, and the oldest one, and it was not written down anywhere.</p>",
  "SCP-1389":
    "<p>SCP-1389 is an icon on limewood, gilded, of a saint whom no calendar names. The gilding is warm to the touch.</p><p>It is kept with its face to the wall.</p>",
  "Why old maps drew the sea in stripes":
    "<p>An engraver has no grey. All there is on a copper plate is a line, or no line, and so the sea was drawn with many of them, close together at the coast and further apart further out.</p><p>It said where the land ended, at a glance and by candlelight. The stripes went when printers learned to lay down a flat blue, and the maps lost their tide.</p>",
};
/** The text of what is fetched from the library while somebody waits for it. */
export const FETCHED: Record<string, Partial<Item> & { html: string }> = {
  "scp:scp-055": {
    blurb: "Nobody can say what it is.",
    minutes: 3,
    html: "<p>Whoever reads about SCP-055, or looks at it, knows afterwards that there is such a thing, and nothing else. It is not hidden. It is forgotten.</p><p>What can be kept is what it is not. It is not round, says one note, and nobody knows who wrote it.</p>",
  },
  "scp:unforgettable": {
    title: "Unforgettable, That’s What You Are",
    blurb: "",
    art: "/demo/board/f-tale2.webp",
    minutes: 12,
    html: "<p>He had been introduced to her four times that week. She was very patient about it.</p><p>“It is all right,” she said. “You wrote it down.” And there it was on the back of his hand, in ink that had run a little: she is with us. Trust her.</p>",
  },
};

let tokens: ApiToken[] = [];
let owner: App | null = null;
let made = 0;
/** What is changed in Sources and settings stays changed, for as long as this app is there. */
export async function settle(app: App, method: string, path: string, body: unknown) {
  if (owner !== app) [owner, tokens] = [app, []];
  const { snapshot } = app.store;
  const sources = (list: Source[]) => app.store.ingest({ seq: 1, more: false, sources: list });
  if (path === "/tokens" && method === "GET") return { tokens: [...tokens] };
  await new Promise((resolve) => setTimeout(resolve, 700 / world.hurry));
  if (path === "/tokens") {
    const { name } = body as { name: string };
    const created_at = new Date().toISOString();
    tokens.push({ id: id(700 + ++made), name, hint: "5d38", created_at, last_used_at: null });
    return { token: "cr_demo_4f1c9a72e6b05d38" };
  }
  if (path.startsWith("/tokens/")) {
    tokens = tokens.filter((t) => !path.endsWith(t.id));
    return {};
  }
  if (path === "/episodes/list") {
    const { numbers } = body as { numbers: number[] };
    const known = numbers.filter((n) => snapshot.episodes.has(n));
    for (const number of known) app.act({ kind: "list", number, on: true, order: 100 + number });
    return { added: known.length, unknown: numbers.filter((n) => !known.includes(n)) };
  }
  if (path === "/sources" && method === "POST") {
    const { address } = body as { address: string };
    const name = address.replace(/^https?:\/\/(www\.)?|\/.*$/g, "");
    const mine = {
      ...source(40 + ++made, "feed", name, "Checked just now"),
      address: `https://${name}/feed.xml`,
    };
    await sources([mine]);
    return mine;
  }
  const one = snapshot.sources.find((s) => path.endsWith(s.id));
  if (one && method !== "POST")
    await sources([{ ...one, ...(method === "DELETE" ? { removed: true } : (body as object)) }]);
  return { added: 2, already: 0, failed: [] };
}
