// The journeys, played: one after the other, each from its first step to its last, and nothing
// is made anew on the way. Between two of them a sheet of paper goes over the page.
import type { Begin } from "@/lib/client/demo";
import { world } from "@/lib/client/demo-server";
import type { Scene } from "./demo-scenes";
import { Clock, covered, freeze, Hand, handy, stopped } from "./demo-hand";
import { JOURNEYS } from "./demo-journeys";

export interface Step {
  /** Said before it happens, so that it can be watched when it does. */
  says: string;
  /** What of `demo-scenes.ts` is seen here. A test holds that all of it is, somewhere. */
  shows?: readonly string[];
  only?: "phone" | "computer";
  /** How long there is something to look at, once it has come to rest. */
  look?: number;
  do?: (hand: Hand) => Promise<unknown>;
}
export interface Where {
  on?: Scene["on"];
  begin?: Begin;
  before?: () => void;
}
export interface Journey extends Where {
  name: string;
  says: string;
  theme?: "night";
  steps: readonly Step[];
}
/** The sheet between two pages of the story, and what is written on it. */
interface Cover {
  title: string;
  says: string;
  n?: number;
}
export interface Now {
  journey: number | null;
  step: number;
  paused: boolean;
  cover: Cover | null;
}

const wide = () => innerWidth >= 900;
export const stepsOf = (journey: Journey): Step[] =>
  journey.steps.filter((s) => !s.only || s.only === (wide() ? "computer" : "phone"));
/** Long enough to read it once, slowly. */
const reading = (text: string) => Math.max(1500, Math.min(4200, 900 + text.length * 40));
const LOOK = 1500;
/** About how long it takes, in minutes. */
export const minutes = (journeys: readonly Journey[]): number =>
  Math.max(
    1,
    Math.round(
      journeys.reduce(
        (sum, j) =>
          sum +
          5000 +
          stepsOf(j).reduce((s, step) => s + reading(step.says) + 4200 + (step.look ?? LOOK), 0),
        0,
      ) / 60_000,
    ),
  );

const nowhere: Now = { journey: null, step: 0, paused: false, cover: null };
export class Tour {
  now: Now = nowhere;
  /** What did not go as it should have, for whoever tests it. */
  readonly trouble: string[] = [];
  /** What the hand could not have touched: something else lay over it. */
  readonly covered = covered;
  /** A test needs no time to read. */
  pace(of: number): void {
    Clock.pace = of;
  }
  private clock = new Clock();
  private readonly heard = new Set<() => void>();
  private readonly make: (where: Where, theme: "day" | "night" | null) => void;
  private readonly page: () => HTMLElement;
  constructor(make: Tour["make"], page: Tour["page"]) {
    this.make = make;
    this.page = page;
    handy();
  }
  subscribe = (hear: () => void) => {
    this.heard.add(hear);
    return () => void this.heard.delete(hear);
  };
  snapshot = () => this.now;
  private set(change: Partial<Now>) {
    this.now = { ...this.now, ...change };
    this.heard.forEach((hear) => hear());
  }

  /** From here on it is the owner's. */
  stop(): void {
    this.end();
    this.set(nowhere);
    void awake(false);
  }
  private end() {
    this.clock.over = true;
    freeze(false);
  }
  pause(): void {
    if (this.now.journey === null || this.now.paused || this.now.cover) return;
    this.clock.paused = true;
    freeze(true);
    this.set({ paused: true });
    void awake(false);
  }
  goOn(): void {
    if (!this.now.paused) return;
    freeze(false);
    this.clock.paused = false;
    this.set({ paused: false });
    void awake(true);
  }
  /** One step on, or back: what came before it is gone through behind the sheet. */
  go(by: 1 | -1): void {
    const { journey, step } = this.now;
    if (journey === null) return;
    const steps = stepsOf(JOURNEYS[journey] as Journey);
    if (by > 0 && step + 1 >= steps.length) void this.play((journey + 1) % JOURNEYS.length);
    else void this.play(journey, Math.max(0, step + by));
  }

  async play(n: number, from = 0): Promise<void> {
    this.end();
    this.set({ paused: false });
    const clock = (this.clock = new Clock());
    const hand = new Hand(clock, () => document.querySelector(".demo-hand"), this.page);
    const html = document.documentElement;
    try {
      void awake(true);
      for (let j = n; j < JOURNEYS.length; j++) {
        const journey = JOURNEYS[j] as Journey;
        const theme = journey.theme ?? "day";
        const steps = stepsOf(journey);
        const first = j === n ? from : 0;
        html.dataset.journey = "playing";
        hand.later = (title, where) =>
          this.behind(clock, { title, says: "" }, 1500, () => this.make(where, theme));
        await this.behind(
          clock,
          { title: journey.name, says: journey.says, n: j },
          2600,
          async () => {
            hand.show(false);
            this.set({ journey: j, step: first, paused: false });
            this.make(journey, theme);
            await clock.wait(400);
            if (!first) return;
            clock.hurry = true;
            world.hurry = 12;
            for (const step of steps.slice(0, first)) await this.one(step, hand);
            await hand.rest();
            world.hurry = 1;
            clock.hurry = false;
          },
        );
        for (let i = first; i < steps.length; i++) {
          const step = steps[i] as Step;
          this.set({ step: i });
          await clock.wait(reading(step.says));
          await this.one(step, hand);
          await hand.rest();
          hand.show(false);
          await clock.wait(step.look ?? LOOK);
        }
        hand.show(false);
        html.dataset.journey = "over";
      }
      // As it was before, in the owner's own colours.
      await this.behind(
        clock,
        { title: "That was all of it", says: "Now it is yours to try" },
        2600,
        () => {
          this.set({ step: -1 });
          this.make({}, null);
        },
      );
      this.stop();
    } catch (error) {
      if (error !== stopped) throw error;
    }
  }
  private async one(step: Step, hand: Hand): Promise<void> {
    try {
      await step.do?.(hand);
    } catch (error) {
      if (error === stopped) throw error;
      // The story goes on: what comes after it can still be seen.
      this.trouble.push(`${step.says}: ${(error as Error).message}`);
      console.error("[demo]", step.says, error);
    }
  }
  /** Changes what is on the page behind a sheet of paper. */
  private async behind(
    clock: Clock,
    cover: Cover,
    least: number,
    change: () => void | Promise<void>,
  ): Promise<void> {
    if (clock.hurry) return change();
    this.set({ cover });
    await clock.wait(700);
    const began = performance.now();
    await change();
    await clock.wait(Math.max(300, least - (performance.now() - began)));
    this.set({ cover: null });
    await clock.wait(650);
  }
}

/** Nobody touches the screen meanwhile: a phone would go dark after half a minute. */
let lamp: WakeLockSentinel | null = null;
async function awake(on: boolean): Promise<void> {
  if (!on) {
    await lamp?.release().catch(() => {});
    lamp = null;
  } else if (!lamp || lamp.released)
    // Not every browser can, and none does on a battery that is nearly empty.
    lamp = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
}
