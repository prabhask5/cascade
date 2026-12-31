// What the journeys of the demo do not show, each with the reason. Anything else the app can show has to
// be in one of them: `tests/e2e/shown.spec.ts` fails for what is neither there nor here.

const VALUE = "The same line with another value, and it is shown with one.";
const SERVER = "The same line with another sentence, and it is shown with one.";
const REPORT = "Only in the report that Connection copies: it is never on the page.";
const DEVICE = "What the device it is played on is called: another one has another name.";
const REAL = "Only the app itself has it, and not its demo.";
const SOON = "Only until the first answer is there, a moment after the app was opened.";
const CALM = "Only for whoever asked their device for less movement, in place of another.";
const REFUSED =
  "Only where a browser lets no page copy anything, which the demo cannot make it do.";

/** Texts, as they are in the source. */
export const UNSEEN: Record<string, string> = {
  Explained: VALUE,
  Esoteric: VALUE,
  "No date": VALUE,
  "none yet": VALUE,
  "a minute ago": VALUE,
  "an hour ago": VALUE,
  "… hours ago": VALUE,
  "Checked … h ago": VALUE,
  "Checked … days ago": VALUE,
  "after a minute away": VALUE,
  "after an hour away": VALUE,
  "… things have": VALUE,
  "One change was": VALUE,
  "a second": VALUE,
  "Only this": VALUE,
  "Only this one": VALUE,
  Four: VALUE,
  Seven: VALUE,
  Eight: VALUE,
  Nine: VALUE,
  "A story from the library": VALUE,
  "A source": VALUE,
  "What the server holds": VALUE,
  "Something was changed": VALUE,
  "Episode …": VALUE,
  "not heard": VALUE,
  "A setting": VALUE,

  "It could not be fetched": SERVER,
  "It could not be added. Try again, or do it later.": SERVER,
  "It could not be added. Try again.": SERVER,
  "It could not be removed. Try again.": SERVER,
  "Your server can’t be reached. It is as it was.": SERVER,
  "Your server can’t be reached. Nothing was signed out.": SERVER,
  "Your server can’t be reached. No token was made.": SERVER,
  "Your server can’t be reached. It goes on.": SERVER,
  "Your server gave no reason.": SERVER,

  "This browser does not let it be copied.": REFUSED,

  "none heard yet": SOON,
  "nothing sent yet": SOON,
  "A column for each answer, as it comes.": SOON,
  "The one so far took ….": SOON,
  "Nothing has gone over it yet.": SOON,

  "Cascade: …, server …": REPORT,
  "When: …": REPORT,
  "Device: …": REPORT,
  "Tables: …": REPORT,
  "answers, in … ms usually": REPORT,
  "no answer": REPORT,
  "Live updates: …, … heard": REPORT,
  "Requests: …, … failed, … sent, … received": REPORT,
  "Waiting: …, … sent, … refused": REPORT,
  "Server: up …, … listening, … requests to Supabase, … failed": REPORT,
  "Last trouble: … …": REPORT,
  "Job …: … …": REPORT,

  Android: DEVICE,
  Mac: DEVICE,
  Linux: DEVICE,
  Edge: DEVICE,
  Chrome: DEVICE,

  "This browser keeps nothing here. Use Safari or Chrome, not a private window.": REAL,
  "This browser may clear what is kept here when it runs out of room. …": REAL,
  "On the Home Screen, Cascade is asked to keep it.": REAL,
  "Your passcode needs signal, this once.":
    "Only on a device whose passcode was never typed there and that has a lock from before.",
};
/** What only a phone shows: texts, and movements by what makes them. */
export const PHONE: Record<string, string> = {
  Server: "Short for *Your server*, where there is little room.",
  Safari: "The browser of the iPhone it is played on.",
  "components/card.tsx: useGestures": "A card is pushed with a finger.",
  "components/player.tsx: PlayerSheet": "The player is pulled down with a finger.",
};
/** What only a computer shows. */
export const WIDE: Record<string, string> = {};
/** Movements, by what makes them, and movements a style names. */
export const ELSEWHERE: Record<string, string> = {
  "waits-calm": CALM,
  checked: CALM,
  pale: "Only while a picture is still coming over a slow line: those of the demo are in the app.",
};
