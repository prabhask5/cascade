// What comes later in the demo: the stories that are dealt, and the texts that are fetched.
import type { Sample } from "./demo";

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
/** The text of what is fetched from the library while somebody waits for it. */
export const FETCHED: Record<string, { blurb: string; html: string; minutes: number }> = {
  "scp:scp-055": {
    blurb: "Nobody can say what it is.",
    minutes: 3,
    html: "<p>Whoever reads about SCP-055, or looks at it, knows afterwards that there is such a thing, and nothing else. It is not hidden. It is forgotten.</p><p>What can be kept is what it is not. It is not round, says one note, and nobody knows who wrote it.</p>",
  },
  "scp:unforgettable": {
    blurb: "",
    minutes: 12,
    html: "<p>He had been introduced to her four times that week. She was very patient about it.</p><p>“It is all right,” she said. “You wrote it down.” And there it was on the back of his hand, in ink that had run a little: she is with us. Trust her.</p>",
  },
};
