// The hand that uses the app in a journey: it goes to a thing where it can be seen, presses,
// drags and types, by the clock of the journey, so that all of it can be stopped at any moment.
import type { App } from "@/lib/client/app";
import type { Where } from "./demo-tour";

export const stopped = new Error("Somebody else has gone on.");

/** The time of a journey. It stands while the journey does, and can be hurried. */
export class Clock {
  paused = false;
  /** Nobody watches: what was seen before is only gone through. */
  hurry = false;
  over = false;
  /** Tests have no need to read. */
  static pace = 1;
  private check() {
    if (this.over) throw stopped;
  }
  /** Calls `each` with how far it is, from 0 to 1, until the time is over. */
  async run(ms: number, each: (t: number) => void): Promise<void> {
    this.check();
    let gone = 0;
    let last = performance.now();
    const whole = this.hurry ? 0 : ms * Clock.pace;
    while (gone < whole) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      this.check();
      const now = performance.now();
      if (!this.paused) gone += Math.min(now - last, 60);
      last = now;
      if (this.hurry) break;
      each(Math.min(1, gone / whole));
    }
    each(1);
  }
  async wait(ms: number): Promise<void> {
    this.check();
    let gone = 0;
    let last = performance.now();
    while (gone < ms * (this.hurry ? 0 : Clock.pace)) {
      await new Promise((resolve) => setTimeout(resolve, 24));
      this.check();
      const now = performance.now();
      // Asleep behind another page, a second is one step.
      if (!this.paused) gone += Math.min(now - last, 1100);
      last = now;
    }
  }
  /** The app's own time: until something is so. */
  async until<T>(find: () => T | undefined | null | false, what: string, most = 12_000) {
    for (let gone = 0; gone < most;) {
      this.check();
      const found = find();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (!this.paused) gone += 40;
    }
    throw new Error(`${what} did not come.`);
  }
}

export type Target = Element | string | readonly [string, string | RegExp];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const soft = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;

/** Movements of the app that come to an end by themselves, and are not over yet. */
const running = () =>
  document.getAnimations().filter((a) => {
    const { target, pseudoElement } = (a.effect ?? {}) as KeyframeEffect;
    return (
      a.playState === "running" &&
      Number.isFinite(a.effect?.getComputedTiming().endTime) &&
      !(target?.closest(".demo-over") && !pseudoElement)
    );
  });
let still: Animation[] = [];
/** Everything stands still, in the middle of whatever it does, and goes on from there. */
export function freeze(on: boolean): void {
  if (on) {
    still = document
      .getAnimations()
      .filter(
        (a) =>
          a.playState === "running" &&
          !(a.effect as KeyframeEffect | null)?.target?.closest(".demo-over"),
      );
    for (const a of still) a.pause();
  } else {
    for (const a of still) if (a.playState === "paused") a.play();
    still = [];
  }
}

/** Where a hand would have found something else than what it was sent to. */
export const covered: string[] = [];

export class Hand {
  private x = innerWidth * 0.72;
  private y = innerHeight * 0.86;
  readonly clock: Clock;
  private readonly mark: () => HTMLElement | null;
  private readonly page: () => HTMLElement;
  constructor(clock: Clock, mark: () => HTMLElement | null, page: () => HTMLElement) {
    this.clock = clock;
    this.mark = mark;
    this.page = page;
  }
  /** The same story, some time after: a sheet goes over the page, and says so. */
  later: (title: string, where: Where) => Promise<void> = () => Promise.resolve();
  get app(): App {
    return (window as { cascade?: App }).cascade as App;
  }
  wait = (ms: number) => this.clock.wait(ms);

  /** What can be seen and touched now, by its selector and, if that is not enough, its words. */
  all(selector: string, text?: string | RegExp): HTMLElement[] {
    return [...this.page().querySelectorAll<HTMLElement>(selector)].filter(
      (el) =>
        (text === undefined ||
          (typeof text === "string"
            ? el.textContent?.trim() === text
            : text.test(el.textContent ?? ""))) &&
        !el.closest("[inert]") &&
        el.getClientRects().length > 0 &&
        el.checkVisibility({ visibilityProperty: true }),
    );
  }
  see(target: Target, most?: number): Promise<HTMLElement> {
    if (target instanceof Element) return Promise.resolve(target as HTMLElement);
    const [selector, text] = typeof target === "string" ? [target, undefined] : target;
    const began = performance.now();
    return this.clock.until(
      () => {
        // Waiting is done with empty hands.
        if (performance.now() - began > 900) this.show(false);
        return this.all(selector, text)[0];
      },
      `${selector} ${text ?? ""}`.trim(),
      most,
    );
  }
  gone(selector: string): Promise<boolean> {
    return this.clock.until(() => !this.all(selector).length, `The end of ${selector}`);
  }
  /** The card that is at the top left now: whatever becomes of it is well in sight. */
  first(): HTMLElement {
    const line = this.all(".stick").at(-1)?.getBoundingClientRect().bottom ?? 0;
    return this.all(".tab[data-on] .card").sort((a, b) => {
      const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
      const under = (r: DOMRect) => (r.top < line ? 1e6 : 0) + r.top + r.left;
      return under(p) - under(q);
    })[0] as HTMLElement;
  }
  /** Until what moved has come to rest. */
  async rest(most = 2600): Promise<void> {
    await this.clock.wait(60);
    if (this.clock.hurry) return void running().forEach((a) => a.finish());
    await this.clock
      .until(() => !running().length, "Rest", most)
      .catch((error) => {
        if (error === stopped) throw error;
      });
  }

  // ── where it is ──────────────────────────────────────────────────────────
  private put(x: number, y: number) {
    [this.x, this.y] = [x, y];
    const mark = this.mark();
    if (mark) mark.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  show(on: boolean) {
    this.mark()?.toggleAttribute("data-on", on && !this.clock.hurry);
  }
  private down(on: boolean) {
    this.mark()?.toggleAttribute("data-down", on);
  }
  private async go(x: number, y: number, ms?: number) {
    this.show(true);
    const [fx, fy] = [this.x, this.y];
    const far = Math.hypot(x - fx, y - fy);
    await this.clock.run(ms ?? Math.min(760, 320 + far * 0.7), (t) =>
      this.put(fx + (x - fx) * soft(t), fy + (y - fy) * soft(t)),
    );
  }

  // ── what it does ─────────────────────────────────────────────────────────
  private fire(el: Element, type: string, x: number, y: number) {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        isPrimary: true,
        pointerId: HAND,
        pointerType: "touch",
        clientX: x,
        clientY: y,
      }),
    );
  }
  /** Scrolls until it is well in sight, as a hand does it. */
  async sight(el: Element): Promise<void> {
    for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(box);
      const a = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (/auto|scroll/.test(overflowX) && box.scrollWidth > box.clientWidth + 2) {
        const off = a.left + a.width / 2 - (b.left + b.width / 2);
        if (a.left < b.left + 12 || a.right > b.right - 12) await this.slide(box, off, "x");
      }
      if (/auto|scroll/.test(overflowY) && box.scrollHeight > box.clientHeight + 2) {
        // Under the head that sticks, and over the bar.
        const stick = box.querySelector(".stick")?.getBoundingClientRect();
        const inside = el.closest(".stick, .head");
        const top = inside ? b.top : Math.max(b.top, stick ? stick.bottom : b.top + 70) + 8;
        const mini = this.all(".mini[data-on]")[0]?.getBoundingClientRect().top ?? innerHeight;
        const foot =
          Math.min(
            b.bottom,
            el.closest(".sheet") ? innerHeight : Math.min(innerHeight - 118, mini),
          ) - 8;
        const tall = Math.min(a.height, foot - top);
        if (a.top < top - 1 || a.top + tall > foot + 1)
          await this.slide(box, a.top + tall / 2 - (top + foot) / 2, "y");
        return;
      }
    }
  }
  private async slide(box: Element, by: number, axis: "x" | "y"): Promise<void> {
    const key = axis === "x" ? "scrollLeft" : "scrollTop";
    const most =
      axis === "x" ? box.scrollWidth - box.clientWidth : box.scrollHeight - box.clientHeight;
    const from = box[key];
    const to = Math.max(0, Math.min(most, from + by));
    const way = to - from;
    if (Math.abs(way) < 2) return;
    const b = box.getBoundingClientRect();
    const pull = Math.sign(way) * Math.min(Math.abs(way) * 0.6, axis === "x" ? 150 : 260);
    const x = axis === "x" ? b.left + b.width / 2 + pull / 2 : innerWidth * 0.8;
    const y = axis === "x" ? b.top + b.height / 2 : innerHeight * 0.52 + pull / 2;
    await this.go(x, y);
    this.down(true);
    // As far as the finger goes, and then on by itself.
    const part = pull / way;
    await this.clock.run(300 + Math.abs(pull) * 0.7, (t) => {
      const k = t * t;
      box[key] = from + way * part * k;
      this.put(x - (axis === "x" ? pull * k : 0), y - (axis === "y" ? pull * k : 0));
    });
    this.down(false);
    if (part < 1)
      await this.clock.run(Math.min(1500, 420 + Math.abs(way) * 0.5), (t) => {
        box[key] = from + way * (part + (1 - part) * out(t));
      });
    box[key] = to;
    await this.clock.wait(120);
  }
  /** Goes to a part of the page that is open. */
  async to(target: Target): Promise<void> {
    await this.sight(await this.see(target));
  }

  private at(el: Element): [number, number] {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)];
  }
  /** Whether a real finger would have touched the same thing here. */
  private honest(el: Element, x: number, y: number) {
    if (this.clock.hurry) return;
    const under = document.elementsFromPoint(x, y).find((e) => !e.closest(".demo-over"));
    if (under && !el.contains(under) && !under.contains(el))
      covered.push(
        `${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40)} is under ${under.getAttribute("class") || under.tagName}`,
      );
  }
  /** Goes to it, once it stands still; and after it, if it moved meanwhile. */
  private async reach(el: Element, quick = false): Promise<[number, number]> {
    if (!quick) await this.rest(1500);
    await this.sight(el);
    let [x, y] = this.at(el);
    await this.go(x, y, quick ? 150 : undefined);
    const [nx, ny] = this.at(el);
    if (Math.hypot(nx - x, ny - y) > 3) {
      if (!quick) await this.rest(1500);
      await this.sight(el);
      [x, y] = this.at(el);
      await this.go(x, y, 160);
    }
    return [x, y];
  }
  async tap(target: Target, quick = false): Promise<void> {
    const el = await this.see(target);
    const [x, y] = await this.reach(el, quick);
    this.honest(el, x, y);
    this.down(true);
    el.dataset.press = "";
    this.fire(el, "pointerdown", x, y);
    await this.clock.wait(quick ? 60 : 130);
    this.fire(el, "pointerup", x, y);
    delete el.dataset.press;
    this.down(false);
    el.click();
    await this.clock.wait(quick ? 30 : 120);
  }
  async hold(target: Target): Promise<void> {
    const el = await this.see(target);
    const [x, y] = await this.reach(el);
    this.honest(el, x, y);
    this.down(true);
    this.fire(el, "pointerdown", x, y);
    // The app counts this itself, and does not hurry.
    await new Promise((resolve) => setTimeout(resolve, 560));
    await this.clock.wait(200);
    this.fire(el, "pointerup", x, y);
    this.down(false);
  }
  async drag(target: Target, { from, x = 0, y = 0, ms = 700, rest = 260 }: Drag): Promise<void> {
    const el = await this.see(target);
    await this.rest(1500);
    await this.sight(el);
    const r = el.getBoundingClientRect();
    const [fx, fy] = [r.left + r.width * (from?.[0] ?? 0.5), r.top + r.height * (from?.[1] ?? 0.5)];
    await this.go(fx, fy);
    this.honest(el, fx, fy);
    this.down(true);
    this.fire(el, "pointerdown", fx, fy);
    const move = (t: number) => {
      const [px, py] = [fx + x * soft(t), fy + y * soft(t)];
      this.fire(el, "pointermove", px, py);
      this.put(px, py);
    };
    await this.clock.run(ms, move);
    await this.clock.wait(rest);
    this.fire(el, "pointerup", fx + x, fy + y);
    this.down(false);
  }
  /** Touches the page beside a sheet, which puts it away. */
  async beside(): Promise<void> {
    const away = await this.see(".over-away");
    const [x, y] = [innerWidth / 2, innerHeight * 0.24];
    await this.go(x, y);
    this.down(true);
    this.fire(away, "pointerdown", x, y);
    await this.clock.wait(130);
    this.down(false);
  }
  /** Pulls the page down, from its top. */
  async pull(far: number): Promise<void> {
    const el = await this.see(".page");
    el.scrollTop = 0;
    const [x, y] = [innerWidth * 0.5, innerHeight * 0.36];
    await this.go(x, y);
    const send = (type: string, dy: number) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { touches: [{ clientX: x, clientY: y + dy }] });
      el.dispatchEvent(e);
    };
    this.down(true);
    send("touchstart", 0);
    await this.clock.run(1000, (t) => {
      send("touchmove", far * soft(t));
      this.put(x, y + far * soft(t));
    });
    await this.clock.wait(500);
    send("touchend", far);
    this.down(false);
  }
  /** Down a long page, no faster than it can be read, and up again. */
  async read(screens = 3, up = true): Promise<void> {
    const box = this.scroller();
    if (!box) return;
    this.show(false);
    const from = box.scrollTop;
    const way = Math.min(box.scrollHeight - box.clientHeight - from, box.clientHeight * screens);
    if (way < 8) return;
    // Even in the middle, soft at both ends.
    const even = (t: number) =>
      t < 0.1 ? (t * t) / 0.18 : t > 0.9 ? 1 - ((1 - t) * (1 - t)) / 0.18 : (t - 0.05) / 0.9;
    if (calm())
      for (let y = 0; y < way; y += box.clientHeight * 0.7) {
        box.scrollTop = from + Math.min(way, y + box.clientHeight * 0.7);
        await this.clock.wait(1600);
      }
    else
      await this.clock.run(Math.max(900, way * 4.2), (t) => {
        box.scrollTop = from + way * even(t);
      });
    await this.clock.wait(700);
    if (up)
      await this.clock.run(calm() ? 1 : 900, (t) => {
        box.scrollTop = from + way * (1 - soft(t));
      });
  }
  scroller(): Element | null {
    const at = document
      .elementsFromPoint(innerWidth / 2 + (innerWidth >= 900 ? 100 : 0), innerHeight / 2)
      .filter((e) => !e.closest(".demo-over"));
    for (let el: Element | null | undefined = at[0]; el; el = el.parentElement)
      if (
        el.scrollHeight > el.clientHeight + 8 &&
        /auto|scroll/.test(getComputedStyle(el).overflowY)
      )
        return el;
    return null;
  }
  async type(label: string, value: string, { leave = false, clear = false } = {}): Promise<void> {
    const named = `[aria-label="${label}"]`;
    const input = await this.clock.until(
      () =>
        this.all(`input${named}, textarea${named}`)[0] ??
        this.all("label", new RegExp(`^${label.replace(/[()]/g, "\\$&")}`))[0]?.querySelector(
          "input, textarea",
        ),
      `The field ${label}`,
    );
    const field = input as HTMLInputElement;
    await this.tap(field);
    field.focus({ preventScroll: true });
    const kind = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    const put = (text: string) => {
      Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    if (clear) put("");
    const each = Math.min(70, 1300 / Math.max(1, value.length));
    for (let i = 1; i <= value.length; i++) {
      put(value.slice(0, i));
      await this.clock.wait(each);
    }
    await this.clock.wait(250);
    if (leave) field.blur();
  }
  async keys(digits: string): Promise<void> {
    await this.see(".passcode[data-ready]");
    for (const d of digits) await this.tap([".keys button", d], true);
  }
  /** A notice stays until it is answered, however long somebody reads. */
  keep(): void {
    const own = this.app as unknown as Record<"toastTimer" | "stripTimer", number>;
    clearTimeout(own.toastTimer);
    clearTimeout(own.stripTimer);
  }
}
export interface Drag {
  /** Where on it, as parts of its width and height. */
  from?: readonly [number, number];
  x?: number;
  y?: number;
  ms?: number;
  rest?: number;
}
const HAND = 77;
/** A finger that is not there cannot be held on to. */
export function handy(): void {
  const { setPointerCapture, hasPointerCapture } = Element.prototype;
  Element.prototype.setPointerCapture = function (id) {
    if (id !== HAND) setPointerCapture.call(this, id);
  };
  Element.prototype.hasPointerCapture = function (id) {
    return id === HAND || hasPointerCapture.call(this, id);
  };
}
