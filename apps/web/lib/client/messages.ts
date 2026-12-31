// The words of what the app says by itself, and what is said before what. One build, and the same
// words, in all of the owner's apps.
import { plural } from "@cascade/shared";
import type { App } from "./app";
import { installed, note, recall } from "./device";

export interface Slip {
  /** What it is about: a newer one about the same thing takes its place without a word. */
  about: string;
  text: string;
  /** What follows from it, in a line under it. It may count what waits to be sent. */
  more?: string | ((waiting: number) => string);
  /** The dot before it: something is away, is well again, or went wrong. */
  dot?: "lost" | "good" | "bad";
  /** `waits`: it stays while that goes on, and after it unless it came to something. */
  action?: { name: string; run: () => void | Promise<unknown>; waits?: true };
  /** How long it stays, in milliseconds. Left out: until it is answered or put away. */
  stays?: number;
  /** It says how things are, and not what has happened: it gives way to whatever else there is to say. */
  state?: true;
  /** Only a hint: it comes when there is nothing else at all. */
  hint?: true;
  onAway?: () => void;
}

/** How long one stays that only says something, and one that offers to undo it. */
const STAYS_MS = 4000;
const UNDO_MS = 6000;
const things = (many: number) => `${many} ${many === 1 ? "thing" : "things"}`;
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

/** "11 stories and 3 episodes are here." */
function here({ store, shelf }: App): string {
  const { items, texts } = store.snapshot;
  const stories = [...items.values()].filter(
    (i) => texts.has(i.id) && i.state !== "finished" && i.state !== "removed",
  ).length;
  const episodes = [...shelf.live.value.all.values()].filter((d) => d.step === "here").length;
  const all = [
    stories || !episodes ? plural(stories, "story", "stories") : "",
    episodes ? plural(episodes, "episode") : "",
  ].filter(Boolean);
  return `${all.join(" and ")} ${stories + episodes === 1 ? "is" : "are"} here.`;
}

export type Words = typeof words;
export const words = {
  lost: (app: App): Slip => ({
    about: "signal",
    text: "No signal.",
    // Counted as it is shown: the downloads are not known yet when the app has only just opened.
    more: () => here(app),
    dot: "lost",
    stays: STAYS_MS,
  }),
  server: (again: () => Promise<boolean>): Slip => ({
    about: "signal",
    text: "Your server isn’t answering.",
    more: "Nothing is lost. It keeps trying.",
    dot: "lost",
    state: true,
    action: { name: "Try now", run: again, waits: true },
  }),
  back: (sent: number): Slip => ({
    about: "signal",
    text: "Back online.",
    ...(sent > 0 ? { more: `${sent} sent.` } : {}),
    dot: "good",
    stays: STAYS_MS,
  }),
  signedOut: (signIn: () => void): Slip => ({
    about: "signed out",
    text: "You are signed out.",
    more: (waiting) => (waiting > 0 ? `Sign in to send ${things(waiting)}.` : "Sign in to go on."),
    state: true,
    action: { name: "Sign in", run: signIn },
  }),
  refused: (look: () => void): Slip => ({
    about: "refused",
    text: "A change was not taken.",
    more: "It is kept here.",
    dot: "bad",
    action: { name: "Look", run: look },
  }),
  /** New things that somebody who has scrolled down does not see. */
  more: (come: number, show: () => void): Slip => ({
    about: "more",
    text: `${NUMBERS[come] ?? come} more from another device.`,
    action: { name: "Show", run: show },
  }),
  further: (device: string, go: () => void): Slip => ({
    about: "further",
    text: `You listened further on the ${device}.`,
    action: { name: "Go there", run: go },
  }),
  undo: (text: string, undo: () => void): Slip => ({
    about: "said",
    text,
    stays: UNDO_MS,
    action: { name: "Undo", run: undo },
  }),
  said: (text: string): Slip => ({ about: "said", text, stays: STAYS_MS }),
  version: (reload: () => Promise<never>, onAway: () => void): Slip => ({
    about: "version",
    text: "A new version is ready.",
    action: { name: "Reload", run: reload, waits: true },
    onAway,
  }),
  home: (): Slip => ({
    about: "home screen",
    text: "Keep Cascade as an app.",
    more: "Share, then Add to Home Screen.",
    hint: true,
  }),
};

/** Whether to say, once, how it is kept on the Home Screen: in Safari on an iPhone or an iPad. */
export function wantsHome(): boolean {
  const { userAgent } = navigator;
  const safari =
    /iPhone|iPad/.test(userAgent) && /Safari\//.test(userAgent) && !/CriOS|FxiOS/.test(userAgent);
  if (!safari || installed() || recall("home-hint", false)) return false;
  note("home-hint", true);
  return true;
}

/** What can be undone comes first, then what there is to answer, and last how things are. */
const rank = (slip: Slip) => (slip.hint ? 3 : slip.state ? 2 : slip.stays === undefined ? 1 : 0);
/** Puts one among those that wait. What was just done is said at once, over whatever was. */
export function queued(slips: readonly Slip[], next: Slip): Slip[] {
  const others = slips.filter((each) => each.about !== next.about);
  const wasShown = slips[0]?.about === next.about;
  const at = others.findIndex((each) =>
    wasShown || rank(next) === 0 ? rank(each) >= rank(next) : rank(each) > rank(next),
  );
  return at < 0 ? [...others, next] : others.toSpliced(at, 0, next);
}
