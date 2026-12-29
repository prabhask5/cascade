// What comes later in the demo: the stories that are dealt, and the texts that are fetched.
import type { Item } from "@cascade/shared/api";
import type { Sample } from "./app";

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
  [
    "wiki",
    "Sailing stones",
    "Wikipedia",
    "Rocks that cross a dry lake by themselves, and leave a trail.",
    5,
    "f-dance",
    "<p>On the flat bed of Racetrack Playa, in Death Valley, lie stones with long tracks behind them. Some weigh as much as a person, and for a century nobody saw one move.</p><p>In the winter of 2013 somebody did. The lake had a few centimetres of water on it, and thin ice on that. In the morning the ice broke up, and a light wind pushed the sheets along, stones and all.</p>",
  ],
  [
    "feed",
    "Nine words for drizzle",
    "Field Notes",
    "",
    4,
    "f-feed2",
    "<p>There is the kind that falls, and the kind that hangs. My grandmother had a word for each, and seven more for what lies between.</p><p>I wrote them down on a dry day, and have been waiting since for the right weather to try them.</p>",
  ],
  [
    "wiki",
    "Wow! signal",
    "Wikipedia",
    "In 1977 a telescope heard something for 72 seconds, and never again.",
    6,
    "f-tiles",
    "<p>Jerry Ehman was going through a printout of the Big Ear telescope in Ohio when he came to a column that read 6EQUJ5. He circled it in red, and wrote one word beside it.</p><p>The telescope had listened to that part of the sky for seventy-two seconds, which is as long as it could. It has been listened to many times since, and there was nothing.</p>",
  ],
  [
    "tale",
    "Inventory",
    "SCP tale",
    "",
    10,
    "f-tale1",
    "<p>Once a year somebody counts the spoons. There are always more of them than there were.</p><p>It is not on any list of what is strange here. She put it on hers, in pencil, under the weather.</p>",
  ],
  [
    "wiki",
    "Voynich manuscript",
    "Wikipedia",
    "A book that nobody can read, about plants that nobody has seen.",
    8,
    "b-tal",
    "<p>Its parchment is from the early fifteenth century. The writing runs from left to right, without a correction, in letters that are in no other book.</p><p>Between them are plants, stars and small bathing figures. It has been read many times, each time as something else.</p>",
  ],
  [
    "feed",
    "The clock that keeps the tide",
    "Slow Signals",
    "",
    5,
    "f-feed1",
    "<p>It has one hand, and it is wrong for most of the day. It goes around once in twelve hours and twenty-five minutes, which is how long the moon takes to bring the water back.</p><p>In the harbour nobody looks at the other one.</p>",
  ],
  [
    "wiki",
    "Moon trees",
    "Wikipedia",
    "Seeds that went around the Moon in 1971, and were planted at home.",
    4,
    "f-wiki",
    "<p>Stuart Roosa had been a smokejumper before he was an astronaut. On Apollo 14 he had a small bag with him, with some four hundred seeds of trees in it.</p><p>They sprouted as any others would. They were given away and planted all over the country, and for years nobody had a list of where.</p>",
  ],
  [
    "tale",
    "The lamp in corridor nine",
    "SCP tale",
    "",
    7,
    "f-tale2",
    "<p>It has burned since before the wiring was put in. The electrician was asked about it once, and has since asked to be asked about something else.</p><p>At night it is a little warmer beneath it. That is where they leave the chairs.</p>",
  ],
  [
    "feed",
    "What a lost glove is worth",
    "Field Notes",
    "",
    3,
    "f-scp3",
    "<p>Somebody puts it on a fence, at the height of a hand, and there it stays for a winter. Nobody takes it. Nobody takes it away, either.</p><p>I have counted eleven on my way to work. None of them has met the other one yet.</p>",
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
