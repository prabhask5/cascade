// Plays the journeys. A journey is a list of moments that are done one after another, each by the hand
// and on the page there is. To get to a part in the middle, everything before it is really done, at once
// and under a card with the part's name; going back is the same, from the beginning.
import { flushSync } from "react-dom";
import { forgetSession } from "@/lib/client/api";
import { note, recall } from "@/lib/client/device";
import type { App } from "@/lib/client/app";
import { keepTheme, viewersTheme } from "@/lib/demo/door";
import { type Begin, demoApp, prepare } from "@/lib/demo/app";
import { hold, real, rush, watched, wind } from "@/lib/demo/clock";
import { PASSCODE, signal, inHand, world } from "@/lib/demo/world";
import { reset, standIn } from "@/lib/demo/server";
import { stampSeen, writeLock } from "@/lib/client/lock";
import { makeVerifier } from "@/lib/client/verifier";
import { covered, isWide, lift, minding, noHand, quick, rest, settled, until } from "./hand";
import { type Journey, JOURNEYS } from "./journeys";
import {
  goesBack,
  HOLD_MS,
  lengthsOf,
  type Measure,
  measure,
  type Part,
  partOf,
  partsOf,
  readingTime,
} from "./parts";

// What the page of the demo needs of it.
export { demoApp, standIn, world };

/** What the demo shows: the app, one of the pages before it, or the app at an address of nothing. */
export type Page = "app" | "setup" | "signin" | "lost";
export interface Card {
  name: string;
  about: string;
}
/** What of the demo's page can be asked for from here. */
interface Stage {
  /** Puts another page there, made anew. */
  open: (page: Page) => void;
  card: (card: Card | null) => void;
}
let stage: Stage | undefined;
export const onStage = (is: Stage | undefined): void => void (stage = is);

export interface Left {
  journey: number;
  part: number;
}
/** Where the last one was stopped. */
let left: Left | null = null;
export const lastLeft = (): Left | null => left;

/**
 * What a test looks at, in the tab: what of the journey that plays could not be done (`now`), the same
 * of one that is over with how long each moment took (`over-0` and so on), and how long each jump took.
 */
const write = (name: string, what: unknown) =>
  sessionStorage.setItem(`cr-demo-${name}`, JSON.stringify(what));
const jumps: { journey: number; to: number; ms: number }[] = [];

/** The card lies there for so long at least: a part's name is read faster than a journey's. */
const PART_MS = 700;
const JOURNEY_MS = 1900;
/** The card is there, or gone. */
export const FADE_MS = 220;
const reallyRest = (ms: number) => new Promise<void>((done) => real.setTimeout(done, ms));

export interface Playing {
  journey: number;
  moment: number;
  /** It stands still. */
  held: boolean;
  /** It is on its way somewhere, under a card. */
  going: boolean;
}

let playing: Playing | undefined;
let listeners: (() => void)[] = [];
let cuts: { parts: Part[]; measured: Measure } = {
  parts: [],
  measured: { ends: [], far: () => 0, into: () => 0 },
};
/** Counts what was started: one that is no longer the last stops at its next step. */
let turn = 0;
/** When the moment that is on began, on the journey's own clock. */
let began = 0;
let goal: number | undefined;
let since = 0;
let asked: number | undefined;
let unwind: (() => void) | undefined;

const now = (change: Partial<Playing> | undefined) => {
  playing = change && ({ ...playing, ...change } as Playing);
  for (const each of listeners) each();
};
const cut = (journey: number) => {
  const { name, moments } = JOURNEYS[journey] as Journey;
  const parts = partsOf(moments, isWide());
  cuts = { parts, measured: measure(parts, lengthsOf(name, moments, isWide())) };
};
const spent = () => (playing?.going ? 0 : (watched() - began) / quick());

export const player = {
  /** Whoever wants to know when something about it has changed. */
  listen(to: () => void): () => void {
    listeners.push(to);
    return () => void (listeners = listeners.filter((each) => each !== to));
  },
  now: () => playing,
  parts: () => cuts.parts,
  ends: () => cuts.measured.ends,
  /** How far it is just now, from 0 to 1. */
  far: () => (playing ? cuts.measured.far(player.at(), spent()) : 0),
  /** The moment that is on, or that it is on its way to. */
  at: () => goal ?? playing?.moment ?? 0,
  part: () => partOf(cuts.parts, player.at()),
  /** Whether going back goes to the one before, and does not begin this one again. */
  isEarly: (what: "part" | "journey") =>
    !playing || ((what === "part" || player.part() === 0) && goesBack(player.into())),
  into: () => (playing ? cuts.measured.into(player.at(), spent()) : 0),

  /** Begins one, from its beginning or from one of its parts. */
  start(journey: number, part = 0): void {
    left = null;
    cut(journey);
    void begin(journey, part > 0 ? cuts.parts[part]?.moments[0] : undefined);
  },
  /** Goes to a part of this one. */
  goTo(part: number): void {
    const to = cuts.parts[part]?.moments[0];
    if (!playing || to === undefined) return;
    if (to === 0 || to <= playing.moment) return void begin(playing.journey, to || undefined);
    // It is further on: what is between is done from here.
    layCard(playing.journey, to);
    since = asked = real.date();
    if (goal === undefined) {
      const mine = turn;
      hold(false);
      now({ going: true });
      // Nothing is seen of it: the card is there first.
      void reallyRest(FADE_MS).then(() => mine === turn && goal !== undefined && rush(true));
    }
    goal = to;
    now({ held: false });
  },
  back(what: "part" | "journey"): void {
    if (!playing) return;
    const by = player.isEarly(what) ? 1 : 0;
    if (what === "part") player.goTo(Math.max(0, player.part() - by));
    else player.start(Math.max(0, playing.journey - by));
  },
  on(what: "part" | "journey"): void {
    if (!playing) return;
    if (what === "part") player.goTo(player.part() + 1);
    else if (playing.journey + 1 < JOURNEYS.length) player.start(playing.journey + 1);
  },
  /** Everything stands still, or goes on. */
  stand(is: boolean): void {
    if (!playing) return;
    if (!playing.going) hold(is);
    now({ held: is });
    stayLight();
  },
  /** Ends it, and leaves one where one is. */
  stop(): void {
    if (!playing) return;
    left = { journey: playing.journey, part: player.part() };
    end();
  },
  leave: (): void => {
    turn++;
    unwind?.();
  },
};

function layCard(journey: number, to: number | undefined): void {
  const { name, about } = JOURNEYS[journey] as Journey;
  if (to === undefined)
    return stage?.card({ name, about: `${journey + 1} of ${JOURNEYS.length}\n${about}` });
  const part = partOf(cuts.parts, to);
  stage?.card({
    name: (cuts.parts[part] as Part).name,
    about: `Part ${part + 1} of ${cuts.parts.length}\n${name}`,
  });
}
/** The phone does not go dark while it is only looked at. */
const stayLight = () => void navigator.wakeLock?.request("screen").catch(() => undefined);

/** How a device is that knows the passcode, and has no lock. */
async function known(): Promise<void> {
  const verifier = await (verifying ??= makeVerifier(PASSCODE));
  writeLock({
    verifier,
    length: PASSCODE.length,
    after: null,
    version: 1,
    stale: false,
    fails: 0,
    until: 0,
    passkeys: [],
  });
  note("passcode-length", PASSCODE.length);
  stampSeen();
}
let verifying: Promise<string> | undefined;

/** What is remembered in the demo. What the viewer does with the light is theirs, and what a journey does
 *  with it is not. */
export function remembers(key: string, value: string): void {
  if (key === "cr-theme" && !playing) keepTheme(value);
}
/** As light as whoever looks at it has it, whatever a journey was about. */
function lightAgain(): void {
  const own = viewersTheme();
  if (recall<typeof own>("theme", "system") === own) return;
  const { cascade } = window as unknown as { cascade?: App };
  if (cascade && document.querySelector(".app")) return cascade.settings({ theme: own });
  note("theme", own);
  if (own === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = own;
}

/** A page of the demo, made anew: with its own things on the device and on the server. */
export async function opens(
  page: Page,
  { theme = viewersTheme(), before, ...begin }: Begin & Opening = {},
): Promise<void> {
  const html = document.documentElement;
  if (!begin.same) {
    for (const name of ["left", "tab", "wants", "pinned", "lines", "device", "counts"])
      note(name, null);
    note("dealt", Date.now());
    // In a journey it is said where the journey says it.
    if (playing) note("home-hint", true);
    note("theme", theme);
    if (theme === "system") delete html.dataset.theme;
    else html.dataset.theme = theme;
    if (!navigator.onLine) signal(true);
    if (document.hidden) inHand(true);
    reset();
    await known();
  }
  delete html.dataset.lock;
  forgetSession();
  await prepare(begin);
  before?.();
  stage?.open(page);
}
export interface Opening {
  theme?: "system" | "day" | "night";
  /** What is so on the server, or on the device, before the page is there. */
  before?: () => void;
}
/** From one page of the app to another, with the server as it is. */
export async function leads(page: Page): Promise<void> {
  delete document.documentElement.dataset.lock;
  forgetSession();
  if (page === "app") await prepare({ arrives: true });
  stage?.open(page);
}
/** The page is there, and has what it was opened with. */
const isThere = () =>
  document.querySelector(
    ".demo-stage :is(.setup, .code[data-ready], .trouble-page, .app .card, .app .block, .app .cascade, .app .bones, .app .lost)",
  );

/** Opens a journey: a card with its name comes over the page, and the app is opened anew under it. */
async function begin(journey: number, to?: number): Promise<void> {
  const mine = ++turn;
  goal = to ?? 0;
  cut(journey);
  hold(false);
  rush(false);
  since = asked = real.date();
  now({ journey, moment: 0, held: false, going: true });
  layCard(journey, to);
  // Before the hand is there: a field that has the cursor would keep its keyboard.
  (document.activeElement as HTMLElement | null)?.blur();
  await reallyRest(FADE_MS);
  if (mine !== turn) return;
  unwind?.();
  void play(journey, to, () => mine === turn);
}

/** A phone on its side asks to be turned, and nothing is seen of the journey: it waits. (It would not find its way
    either: a large one is laid out as a computer then.) */
const SIDE =
  "(orientation: landscape) and (min-width: 540px) and (max-height: 500px) and (pointer: coarse)";
let waits = false;
function turned(): void {
  const is = matchMedia(SIDE).matches;
  if (is ? !playing || playing.held : !waits) return;
  waits = is;
  player.stand(is);
}

async function play(journey: number, to: number | undefined, isLast: () => boolean): Promise<void> {
  const {
    name,
    moments,
    night,
    on = "app",
    begin: with_ = {},
    before,
  } = JOURNEYS[journey] as Journey;
  stayLight();
  const back = wind();
  const unmind = minding();
  // Safari lets a page copy only when a finger has pressed. (And what the owner has copied stays.)
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: () => Promise.resolve() },
    configurable: true,
  });
  // An iPhone would bring its own keyboard up, over the one that is shown, for any field that is gone to.
  const goTo = HTMLElement.prototype.focus;
  const fields = new Map<HTMLElement, string>();
  HTMLElement.prototype.focus = function (how) {
    if (this.matches("input, textarea") && !fields.has(this)) {
      fields.set(this, this.inputMode);
      this.inputMode = "none";
    }
    goTo.call(this, how);
  };
  const side = matchMedia(SIDE);
  side.addEventListener("change", turned);
  unwind = () => {
    unwind = undefined;
    side.removeEventListener("change", turned);
    HTMLElement.prototype.focus = goTo;
    // A field brings its keyboard up again, and its own kind of it.
    (document.activeElement as HTMLElement | null)?.blur();
    for (const [each, mode] of fields)
      if (mode) each.inputMode = mode;
      else each.removeAttribute("inputmode");
    unmind();
    Reflect.deleteProperty(navigator, "clipboard");
    noHand();
    // A film that was on goes with it.
    for (const each of document.querySelectorAll(".demo-film")) each.remove();
    back();
  };
  const missed: string[] = [];
  const took: number[] = [];
  const so = () => ({ missed, covered: [...covered] });
  const miss = (what: string, why: unknown) => {
    missed.push(`${name}, "${what}": ${String(why)}`);
    console.warn("[demo]", name, what, why);
  };
  rush(true);
  try {
    await opens(on, {
      ...with_,
      ...(night ? { theme: "night" } : {}),
      ...(before ? { before } : {}),
    });
    await until(isThere, "page");
  } catch (error) {
    miss("its beginning", error);
  }
  if (!isLast()) return;
  // On the way to its own beginning nothing is hurried: it is to be seen from there.
  // (Unless it was sent further on meanwhile.)
  if (!goal) rush(false);
  for (const [at, moment] of moments.entries()) {
    if (isWide() ? moment.touch : moment.wide) continue;
    if (goal !== undefined && at >= goal) {
      await arrive(isLast, at);
      if (!isLast()) return;
    }
    if (goal === undefined) began = watched();
    flushSync(() => now({ moment: at }));
    await rest(readingTime(moment.says));
    if (!isLast()) return;
    try {
      await (
        goal !== undefined && goal > at + 1 && moment.passed ? moment.passed : moment.does
      )?.();
    } catch (error) {
      if (!isLast()) return;
      miss(moment.says, error);
    }
    lift();
    await settled();
    await rest(moment.hold ?? HOLD_MS);
    if (!isLast()) return;
    if (goal === undefined) took[at] = Math.round(spent());
    write("now", so());
  }
  // (What only one of the two sizes has took no time.)
  write(`over-${journey}`, { ...so(), took: moments.map((_, i) => took[i] ?? 0) });
  if (journey + 1 < JOURNEYS.length) return void begin(journey + 1);
  end();
  dispatchEvent(new Event(ENDED));
}
/** The last journey has come to its end. */
export const ENDED = "cr-demo-ended";

/** It is where it was going: the card goes away, and it goes on from here as it is meant. */
async function arrive(isLast: () => boolean, moment: number): Promise<void> {
  if (moment > 0) await settled();
  const here = goal;
  rush(false);
  if (asked !== undefined) {
    jumps.push({ journey: playing?.journey ?? 0, to: moment, ms: real.date() - asked });
    write("jumps", jumps);
  }
  asked = undefined;
  await reallyRest(
    Math.max(0, (moment === 0 ? JOURNEY_MS : PART_MS) * quick() - (real.date() - since)),
  );
  if (!isLast()) return;
  // Sent further on, while its card was still there.
  if (goal !== here) return rush(true);
  goal = undefined;
  stage?.card(null);
  began = watched();
  now({ moment, going: false });
  if (playing?.held) hold(true);
  await rest(FADE_MS);
}

function end(): void {
  turn++;
  goal = undefined;
  hold(false);
  rush(false);
  unwind?.();
  stage?.card(null);
  // Whatever went wrong on the way is over, and everything there is one's own to press.
  if (!navigator.onLine) signal(true);
  if (document.hidden) inHand(true);
  Object.assign(world, {
    answers: "well",
    refuses: null,
    deals: "well",
    text: "slowly",
    sound: "well",
  });
  flushSync(() => now(undefined));
  lightAgain();
}
