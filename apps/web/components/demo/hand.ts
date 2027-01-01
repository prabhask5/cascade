// The hand of a journey: it goes to what it presses, pushes, pulls and writes, where it can be seen. What
// it presses is the app's own, and does what it does. All of it goes by the journey's clock
// (lib/demo/clock.ts), which a touch holds.
import { still } from "@/lib/motion";
import { isRushed } from "@/lib/demo/clock";

/** How slow a journey goes: 1 as it is meant, less in a test, and next to nothing on a jump. */
export const quick = () =>
  isRushed() ? 0.01 : Number(sessionStorage.getItem("cr-demo-quick") ?? 0) || 1;
/** The journey was stopped: what its hand was in the middle of is not gone on with. */
let isGone = false;
const tick = (ms = 40) => new Promise<void>((done) => setTimeout(() => !isGone && done(), ms));
/** Waits, as long as a person would. */
export const rest = (ms: number) => tick(ms * quick());
/** A phone on its side is none: there it asks to be turned, and what is under that stays as it was. */
export const isWide = () =>
  matchMedia(
    "(min-width: 900px) and (min-height: 501px), (min-width: 900px) and (pointer: fine), (min-width: 1000px)",
  ).matches;

// ── finding things ─────────────────────────────────────────────────────────
type Words = string | RegExp;
/** Something on the page, by its selector and, if that is not enough, its words. */
export type Target = Element | string | readonly [string, Words];

const says = (el: Element, words: Words) => {
  const has = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return typeof words === "string" ? has === words : words.test(has);
};
/** What can be seen and touched now. */
export const all = (selector: string, words?: Words): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter(
    (el) =>
      (words === undefined || says(el, words)) &&
      el.closest(".demo-stage") !== null &&
      !el.closest("[inert]") &&
      el.getClientRects().length > 0 &&
      el.checkVisibility({ visibilityProperty: true }),
  );
export async function until<T>(
  find: () => T | undefined | null | false,
  what: string,
  seconds = 12,
): Promise<T> {
  // (On a jump a tick is a tenth as long, and what is waited for is really worked out.)
  for (let i = 0; i < seconds * 25; i += isRushed() ? 0.1 : 1) {
    const found = find();
    if (found) return found;
    // Waiting is done with empty hands.
    if (i > 22) lift();
    await tick();
  }
  throw new Error(`There is no ${what}.`);
}
/** Waits for something to be on the page. */
export function see(target: Target, seconds?: number): Promise<HTMLElement> {
  if (target instanceof Element) return Promise.resolve(target as HTMLElement);
  const [selector, words] = typeof target === "string" ? [target, undefined] : target;
  return until(() => all(selector, words)[0], `${selector} ${words ?? ""}`.trim(), seconds);
}
/** Waits for something to have gone. */
export const gone = (selector: string) =>
  until(() => !all(selector).length, `end of ${selector}`, 40);
/** Waits for a message. (On a jump it may have come and gone already.) */
export const told = (words: RegExp) =>
  see([".message", words], isRushed() ? 0.4 : 14).catch((error: unknown) => {
    if (!isRushed()) throw error;
  });

/** Movements of the app that come to an end by themselves, and are not over yet. */
const moving = () =>
  document.getAnimations().some((each) => {
    const target = (each.effect as KeyframeEffect | null)?.target;
    return (
      each.playState === "running" &&
      Number.isFinite(each.effect?.getComputedTiming().endTime) &&
      // (What the time runs out of, and what fills up, is not waited for.)
      !target?.closest(
        "[data-journey], .message > i, .demo-card, .heard, .act-heard, .tide, .ring, .river",
      )
    );
  });
/** Everything has arrived, and nothing is on its way. */
export async function settled(most = 2600): Promise<void> {
  let calm = 0;
  for (let gone = 0; gone < most && calm < 2; gone += 50) {
    calm = moving() ? 0 : calm + 1;
    await tick(50);
  }
}

// ── the finger ─────────────────────────────────────────────────────────────
let finger: HTMLElement | undefined;
/** Where the finger and the played keyboard are. What sticks out of it makes no page longer: Safari
 *  would move the page up by as much, and leave it there. */
function layer(): HTMLElement {
  const there = document.querySelector<HTMLElement>(".demo-hand");
  if (there) return there;
  const made = document.createElement("div");
  made.className = "demo-hand";
  made.ariaHidden = "true";
  document.body.append(made);
  return made;
}
let at = { x: innerWidth * 0.7, y: innerHeight + 60 };
const soft = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
/** Something that goes from 0 to 1, frame by frame. */
const over = (ms: number, step: (part: number) => void) =>
  new Promise<void>((done) => {
    if (isRushed()) return done(step(1));
    const start = performance.now();
    const frame = () => {
      if (isGone) return;
      const part = isRushed()
        ? 1
        : Math.min(1, (performance.now() - start) / Math.max(1, ms * quick()));
      step(part);
      if (part < 1) requestAnimationFrame(frame);
      else done();
    };
    frame();
  });
function put(x: number, y: number): void {
  at = { x, y };
  if (finger) finger.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
}
function takeFinger(): HTMLElement {
  if (finger?.isConnected) return finger;
  finger = document.createElement("div");
  finger.className = "demo-finger";
  finger.dataset.journey = "";
  layer().append(finger);
  put(at.x, at.y);
  return finger;
}
const down = (is: boolean) => void takeFinger().toggleAttribute("data-down", is);
let hovered: HTMLElement | null | undefined;
/** What a card has only under a mouse is there for this one, too. */
function hover(el: Element | null): void {
  const cross = isWide() ? el?.closest(".card")?.querySelector<HTMLElement>(".card-x") : null;
  if (hovered && hovered !== cross) hovered.removeAttribute("style");
  hovered = cross;
  if (cross) Object.assign(cross.style, { opacity: "1", pointerEvents: "auto" });
}
/** The hand is taken away, so that what it did can be looked at. */
export function lift(): void {
  hover(null);
  finger?.removeAttribute("data-on");
}
export function noHand(): void {
  isGone = true;
  finger?.remove();
  board?.remove();
  [finger, board] = [undefined, undefined];
  put(innerWidth * 0.7, innerHeight + 60);
}
async function moveTo(x: number, y: number, ms?: number): Promise<void> {
  takeFinger().dataset.on = "";
  const from = { ...at };
  const far = Math.hypot(x - from.x, y - from.y);
  await over(ms ?? Math.min(760, 320 + far * 0.7), (t) =>
    put(from.x + (x - from.x) * soft(t), from.y + (y - from.y) * soft(t)),
  );
}
const HAND = 77;
const fire = (el: Element, type: string, x: number, y: number) =>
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
const middle = (el: Element): [number, number] => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)];
};

/** Where a finger would have found something else than what it was sent to: a test looks here. */
export const covered: string[] = [];
function honest(el: Element, x: number, y: number): void {
  if (isRushed()) return;
  const under = document
    .elementsFromPoint(x, y)
    .find((e) => !e.closest("[data-journey], .demo-pane, .demo-hand, .demo-card"));
  if (under && !el.contains(under) && !under.contains(el))
    covered.push(
      `${el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 40)} is under ${under.getAttribute("class") || under.tagName}`,
    );
}

/** Scrolls until it is well in sight, as a thumb does it. */
export async function sight(target: Target): Promise<void> {
  const el = await see(target);
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(box);
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (/auto|scroll/.test(overflowX) && box.scrollWidth > box.clientWidth + 2) {
      if (a.left < b.left + 12 || a.right > b.right - 12)
        await slide(box, a.left + a.width / 2 - (b.left + b.width / 2), "x");
    }
    if (!/auto|scroll/.test(overflowY) || box.scrollHeight <= box.clientHeight + 2) continue;
    // Under the head that sticks, and over the bar, the foot of a page, a message, and the keyboard.
    const stick = box.querySelector(".stick")?.getBoundingClientRect();
    const top = el.closest(".stick, .head")
      ? b.top
      : Math.max(b.top, stick ? stick.bottom : b.top + 70) + 8;
    const over = [".mini[data-on]", ".reader-foot > *", ".message", ".demo-board"].flatMap((name) =>
      [...document.querySelectorAll(name)].map((e) => e.getBoundingClientRect().top),
    );
    const foot =
      Math.min(b.bottom, el.closest(".sheet") ? innerHeight : innerHeight - 118, ...over) - 8;
    const tall = Math.min(a.height, foot - top);
    if (a.top < top - 1 || a.top + tall > foot + 1)
      await slide(box, a.top + tall / 2 - (top + foot) / 2, "y");
    return;
  }
}
async function slide(box: Element, by: number, axis: "x" | "y"): Promise<void> {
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
  await moveTo(x, y);
  down(true);
  // As far as the finger goes, and then on by itself.
  const part = pull / way;
  await over(300 + Math.abs(pull) * 0.7, (t) => {
    const k = t * t;
    box[key] = from + way * part * k;
    put(x - (axis === "x" ? pull * k : 0), y - (axis === "y" ? pull * k : 0));
  });
  down(false);
  if (part < 1)
    await over(Math.min(1500, 420 + Math.abs(way) * 0.5), (t) => {
      box[key] = from + way * (part + (1 - part) * out(t));
    });
  box[key] = to;
  await rest(120);
}
/** Goes to it, once it stands still; and after it, if it moved meanwhile. */
async function reach(target: Target, swift: boolean): Promise<[HTMLElement, number, number]> {
  let el = await see(target);
  if (!swift) await settled(1500);
  // (What stood there while something was on its way may be another one by now.)
  if (!el.isConnected) el = await see(target);
  await sight(el);
  let [x, y] = middle(el);
  await moveTo(x, y, swift ? 170 : undefined);
  hover(el);
  const [nx, ny] = middle(el);
  if (Math.hypot(nx - x, ny - y) > 3) {
    if (!swift) await settled(1500);
    await sight(el);
    [x, y] = middle(el);
    await moveTo(x, y, 160);
  }
  return [el, x, y];
}

// ── what it does ───────────────────────────────────────────────────────────
export async function press(target: Target, swift = false): Promise<void> {
  const [el, x, y] = await reach(target, swift);
  honest(el, x, y);
  down(true);
  el.dataset.press = "";
  fire(el, "pointerdown", x, y);
  await rest(swift ? 60 : 130);
  fire(el, "pointerup", x, y);
  delete el.dataset.press;
  down(false);
  el.click();
  await rest(swift ? 30 : 140);
  if (!swift) lift();
}
/** A button, by its name. */
export const key = (name: Words, within = "") => press([`${within} button`.trim(), name]);
export const named = (label: string, within = "") => press(`${within} [aria-label="${label}"]`);
/** Holds something down until its menu comes. */
export async function holdDown(target: Target): Promise<void> {
  const [el, x, y] = await reach(target, false);
  honest(el, x, y);
  down(true);
  fire(el, "pointerdown", x, y);
  // (On a jump the clock is too quick to be right to the moment: until it is there.)
  if (isRushed()) await until(() => document.querySelector(".choices"), "menu", 2);
  else await tick(560);
  await rest(200);
  fire(el, "pointerup", x, y);
  down(false);
  lift();
}
export interface Drag {
  /** Where on it, as parts of its width and height. */
  from?: readonly [number, number];
  x?: number;
  y?: number;
  ms?: number;
  /** How long it is held there. */
  stay?: number;
}
export async function drag(
  target: Target,
  { from = [0.5, 0.5], x = 0, y = 0, ms = 700, stay = 260 }: Drag,
): Promise<void> {
  const el = await see(target);
  await settled(1500);
  await sight(el);
  const r = el.getBoundingClientRect();
  const [fx, fy] = [r.left + r.width * from[0], r.top + r.height * from[1]];
  await moveTo(fx, fy);
  honest(el, fx, fy);
  down(true);
  fire(el, "pointerdown", fx, fy);
  // (On a jump too it is moved more than once: a push is told by its first few pixels.)
  if (isRushed()) for (const t of [0.1, 0.5]) fire(el, "pointermove", fx + x * t, fy + y * t);
  await over(ms, (t) => {
    const [px, py] = [fx + x * soft(t), fy + y * soft(t)];
    fire(el, "pointermove", px, py);
    put(px, py);
  });
  await rest(stay);
  fire(el, "pointerup", fx + x, fy + y);
  down(false);
  lift();
}
/** Touches the page beside a sheet, which puts it away. */
export async function beside(): Promise<void> {
  const away = await see(".over-away");
  const [x, y] = [innerWidth / 2, innerHeight * 0.24];
  await moveTo(x, y);
  down(true);
  fire(away, "pointerdown", x, y);
  await rest(130);
  down(false);
  lift();
}
/** Pulls the page down, from its top. */
export async function pull(far: number): Promise<void> {
  const el = await see(".tab[data-on] .page");
  el.scrollTop = 0;
  const [x, y] = [innerWidth * 0.5, innerHeight * 0.36];
  await moveTo(x, y);
  const send = (type: string, dy: number) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { touches: [{ clientX: x, clientY: y + dy }] });
    el.dispatchEvent(e);
  };
  down(true);
  send("touchstart", 0);
  send("touchmove", 2);
  await over(1000, (t) => {
    send("touchmove", far * soft(t));
    put(x, y + far * soft(t));
  });
  await rest(500);
  send("touchend", far);
  down(false);
  lift();
}
/** What is scrolled in the middle of the page. */
function scroller(): Element | null {
  const found = document
    .elementsFromPoint(innerWidth / 2 + (isWide() ? 100 : 0), innerHeight * 0.55)
    .filter((e) => e.closest(".demo-stage"));
  for (let el: Element | null | undefined = found[0]; el; el = el.parentElement)
    if (el.scrollHeight > el.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(el).overflowY))
      return el;
  return null;
}
/** Down a long page, no faster than it can be read, and up again. */
export async function read(screens = 3, up = true): Promise<void> {
  const box = scroller();
  if (!box) return;
  lift();
  const from = box.scrollTop;
  const way = Math.min(box.scrollHeight - box.clientHeight - from, box.clientHeight * screens);
  if (way < 8) return;
  // Even in the middle, soft at both ends.
  const even = (t: number) =>
    t < 0.1 ? (t * t) / 0.18 : t > 0.9 ? 1 - ((1 - t) * (1 - t)) / 0.18 : (t - 0.05) / 0.9;
  if (still() && !isRushed())
    for (let y = 0; y < way; y += box.clientHeight * 0.7) {
      box.scrollTop = from + Math.min(way, y + box.clientHeight * 0.7);
      await rest(1600);
    }
  else
    await over(Math.max(900, way * 3.4), (t) => {
      box.scrollTop = from + way * even(t);
    });
  await rest(700);
  if (up)
    await over(still() ? 1 : 900, (t) => {
      box.scrollTop = from + way * (1 - soft(t));
    });
}

// ── writing ────────────────────────────────────────────────────────────────
/** A keyboard's worth of keys with nothing on them: how the page looks with one up is seen too. */
let board: HTMLElement | undefined;
const ROWS = [10, 9, 9, 3];
async function boardUp(): Promise<void> {
  if (isWide() || board?.isConnected) return;
  board = document.createElement("div");
  board.className = "demo-board";
  board.dataset.journey = "";
  for (const many of ROWS) {
    const row = document.createElement("div");
    for (let i = 0; i < many; i++) row.append(document.createElement("i"));
    board.append(row);
  }
  layer().append(board);
  await rest(380);
}
function boardDown(): void {
  const was = board;
  if (!was) return;
  board = undefined;
  was.dataset.down = "";
  setTimeout(() => was.remove(), 320 * quick());
}
const inField = () => document.activeElement?.matches("input:not([type=file]), textarea");
/** A finger that is not there cannot be held on to; and the keyboard goes with the cursor. */
export function minding(): () => void {
  isGone = false;
  covered.length = 0;
  const { setPointerCapture, hasPointerCapture } = Element.prototype;
  Element.prototype.setPointerCapture = function (id) {
    if (id !== HAND) setPointerCapture.call(this, id);
  };
  Element.prototype.hasPointerCapture = function (id) {
    return id === HAND || hasPointerCapture.call(this, id);
  };
  const look = () => setTimeout(() => !inField() && boardDown());
  document.addEventListener("focusout", look);
  // (Safari does not say that a field went out of the page with the cursor in it.)
  const watching = new MutationObserver(() => board && look());
  watching.observe(document.querySelector(".demo-root") as Element, {
    childList: true,
    subtree: true,
  });
  return () => {
    Object.assign(Element.prototype, { setPointerCapture, hasPointerCapture });
    watching.disconnect();
    document.removeEventListener("focusout", look);
    boardDown();
  };
}
/** The field of that name. */
const field = (label: string) =>
  until(
    () =>
      all(`input[aria-label="${label}"], textarea[aria-label="${label}"]`)[0] ??
      all("label")
        .find((each) => each.textContent.trim().startsWith(label))
        ?.querySelector("input, textarea"),
    `field ${label}`,
  ) as Promise<HTMLInputElement>;
/** Writes into a field, letter by letter, after what is in it already. */
export async function write(
  label: string,
  words: string,
  { leave = false, instead = false } = {},
): Promise<void> {
  const into = await field(label);
  if (document.activeElement !== into || (!board && !isWide())) {
    await press(into);
    into.focus({ preventScroll: true });
    await boardUp();
    await sight(into);
  }
  const kind = into instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  const fill = (text: string) => {
    // (Past React, which would otherwise think that it had put them there itself.)
    Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(into, text);
    into.dispatchEvent(new Event("input", { bubbles: true }));
  };
  let has = instead ? "" : into.value;
  if (instead) {
    fill("");
    await rest(200);
  }
  const keys = [...(board?.querySelectorAll("i") ?? [])];
  const each = Math.min(64, 1500 / Math.max(1, words.length));
  if (isRushed()) fill(has + words);
  else
    for (const letter of words) {
      has += letter;
      fill(has);
      const on = letter === " " ? keys[29] : keys[(letter.toLowerCase().charCodeAt(0) * 7) % 26];
      if (on) {
        on.dataset.on = "";
        setTimeout(() => delete on.dataset.on, 90 * quick());
      }
      await rest(each);
    }
  await rest(260);
  if (leave) leaveField();
}
function leaveField(): void {
  (document.activeElement as HTMLElement | null)?.blur();
  boardDown();
}
/** Types a passcode on the page's own keys. */
export async function code(digits: string): Promise<void> {
  await see(":is(.code, .choosing)[data-ready]");
  await settled();
  for (const digit of digits) await press([".keys button", digit], true);
  lift();
}
/** Chooses from a list: the phone's own list is the phone's, and is not shown. */
export async function choose(target: Target, value: string): Promise<void> {
  const list = (await see(target)) as unknown as HTMLSelectElement;
  await sight(list);
  await moveTo(...middle(list));
  await rest(260);
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(list, value);
  list.dispatchEvent(new Event("change", { bubbles: true }));
  await rest(200);
  lift();
}
