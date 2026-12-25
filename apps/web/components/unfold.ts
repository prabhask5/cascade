// The player is the bar at the bottom, or the small player, unfolded: one movement. The sheet
// comes up out of it, and what the bar showed is lifted from its place there to its place on
// the sheet. The same movement backwards folds it up again.
import { EASE, type Move, move, over, still } from "@/lib/motion";
import { isWide, under } from "./table";

const UP = 760;
const DOWN = 520;
const RISE = "cubic-bezier(0.22, 1.02, 0.3, 1)";

export interface Folding {
  playing: Animation[];
  back: boolean;
  /** Takes away what was only there for the movement, and lets go of what is done moving. */
  done: () => void;
}

const at = (sel: string, root: ParentNode = document) => root.querySelector<HTMLElement>(sel);

/** Moves it all. `held` is how far a finger has pulled it down already. */
export function fold(page: HTMLElement, back: boolean, held = 0): Folding {
  const wide = isWide();
  const list: (Animation | null)[] = [];
  const undo: (() => void)[] = [];
  const time = back ? DOWN : UP;
  const base: Move = {
    duration: time,
    easing: back ? EASE.inOut : RISE,
    fill: "both",
    calm: [{}, {}],
  };
  const go = (el: Element | null, folded: Keyframe, options: Move = {}, open: Keyframe = {}) => {
    const rest: Keyframe = { transform: "none", ...open };
    list.push(move(el, back ? [rest, folded] : [folded, rest], { ...base, ...options }));
  };
  /** Comes after the sheet is up, and is gone before it goes down. */
  const later = (el: Element | null, folded: Keyframe, delay: number) =>
    go(
      el,
      { opacity: 0, ...folded },
      back ? { duration: time * 0.35, easing: "linear" } : { delay },
      { opacity: 1 },
    );
  const calm = { calm: back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }] };
  const finish = () => {
    for (const act of undo) act();
    // The veil stays down over what is under it, for as long as this is open.
    for (const a of list) if (a && page.contains((a.effect as KeyframeEffect).target)) a.cancel();
  };
  const result = () => ({ playing: list.filter((a) => a !== null), back, done: finish });

  // What lies under it steps back, and is gone while it is open.
  if (wide && !at(".reader")) {
    const below = { ...base, fill: (back ? "backwards" : "forwards") as FillMode };
    go(under(), { transform: "none" }, below, { transform: "scale(0.97)" });
    const veil = [{ opacity: 0 }, { opacity: 1 }];
    if (back) veil.reverse();
    list.push(move(at(".scrim"), veil, { ...below, easing: "linear", calm: veil }));
  }

  const whole = page.getBoundingClientRect();
  const from = at(wide ? ".desk-player" : ".mini[data-on]");
  if (!from || still()) {
    list.push(
      move(
        page,
        back
          ? [{ transform: `translateY(${held}px)` }, { transform: "translateY(105%)" }]
          : [{ transform: "translateY(100%)" }, { transform: "none" }],
        { ...base, ...calm },
      ),
    );
    return result();
  }

  if (!wide) {
    // Out of the small player, over the bar: first in its shape and its colour.
    const top = whole.height - (at(".bar")?.offsetHeight ?? 0) + 8 - from.offsetHeight;
    const side = from.offsetLeft;
    const cut = whole.height - from.offsetHeight;
    go(
      page,
      {
        transform: `translateY(${top}px)`,
        clipPath: `inset(0px ${side}px ${cut}px ${side}px round 20px)`,
      },
      {},
      { transform: `translateY(${held}px)`, clipPath: "inset(0px 0px 0px 0px round 0px)" },
    );
    const cover = document.createElement("div");
    cover.className = "player-cover";
    cover.inert = true;
    cover.ariaHidden = "true";
    for (const child of from.children) cover.append(child.cloneNode(true));
    page.append(cover);
    undo.push(() => cover.remove());
    list.push(
      move(
        cover,
        back
          ? [
              { opacity: 0 },
              { opacity: 0, offset: 0.5 },
              { opacity: 1, offset: 0.85 },
              { opacity: 1 },
            ]
          : [{ opacity: 1 }, { opacity: 0, offset: 0.24 }, { opacity: 0 }],
        { ...base, easing: "linear" },
      ),
    );
    waves();
    return result();
  }

  // ── on a wide window: the bar itself ─────────────────────────────────────
  const frame = at(".player-frame", page) as HTMLElement;
  const [name, title] = [at("h1", page), at(".desk-name strong", from)];
  const [river, little] = [at(".river", page), at(".river", from)];
  // Measured as they stand, before anything moves.
  const [nameAt, riverAt] = [name, river].map((el) => el?.getBoundingClientRect());
  go(at(".player-rise", page), { transform: `translateY(${whole.height - 48}px)` });
  waves();
  go(at(".player-foot .edge", page), { transform: "translateY(84px)" }, back ? {} : { delay: 130 });
  list.push(
    move(
      at(".player-shade", page),
      back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }],
      { ...base, easing: "linear" },
    ),
  );
  later(at(".player-top", page), { transform: "translateY(-20px)" }, 380);
  later(at(".acts", page), { transform: "translateY(60px)" }, 190);
  later(at(".about-it", page), { transform: "translateY(70px)" }, 300);
  later(at(".from", page), {}, 260);
  for (const el of page.querySelectorAll(".player-foot .time")) later(el, {}, 300);
  for (const el of page.querySelectorAll(".player-foot .round"))
    later(el, { transform: "scale(0.4)" }, 260);
  const place = (b: DOMRect, bar: Element, across: number, down = across) => {
    const a = bar.getBoundingClientRect();
    return `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${across}, ${down})`;
  };
  const [play, button] = [at(".play", page), at(".round", from)];
  if (play && button) {
    const [a, b] = [button.getBoundingClientRect(), play.getBoundingClientRect()];
    const x = a.left + a.width / 2 - b.left - b.width / 2;
    const y = a.top + a.height / 2 - b.top - b.height / 2;
    go(play, { transform: `translate(${x}px, ${y}px) scale(${a.width / b.width})` });
  }

  // The name and the river are the bar's own. Copies of them fly, over the sheet that rises.
  const lift = document.createElement("div");
  lift.className = "player-lift";
  lift.inert = true;
  lift.ariaHidden = "true";
  lift.dataset.dark = "";
  frame.append(lift);
  undo.push(() => lift.remove());
  const fly = (el: HTMLElement, box: DOMRect, folded: string) => {
    const copy = el.cloneNode(true) as HTMLElement;
    Object.assign(copy.style, {
      position: "absolute",
      margin: "0",
      left: `${box.left - whole.left}px`,
      top: `${box.top - whole.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      transformOrigin: "0 0",
    });
    lift.append(copy);
    el.style.visibility = "hidden";
    undo.push(() => (el.style.visibility = ""));
    go(copy, { transform: folded });
  };
  const old = document.createElement("div");
  old.className = "player-old";
  if (name && title && nameAt) {
    const size = (el: Element) => Number.parseFloat(getComputedStyle(el).fontSize);
    const scale = size(title) / size(name);
    // A long one does not fit the bar as it is: there the bar's own words fade, and it rides up.
    if (title.scrollWidth <= title.clientWidth + 1 && name.offsetHeight < size(name) * 1.6)
      fly(name, nameAt, place(nameAt, title, scale));
    else old.append(copyAt(title, whole));
  }
  if (river && little && riverAt) {
    const a = little.getBoundingClientRect();
    const down = a.height / riverAt.height;
    fly(river, riverAt, place(riverAt, little, a.width / riverAt.width, down));
  }
  for (const el of from.querySelectorAll(".desk-name span, .desk-left"))
    old.append(copyAt(el as HTMLElement, whole));
  lift.append(old);
  list.push(
    move(
      old,
      back
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }],
      { ...base, easing: "linear" },
    ),
  );
  // Light on the bar, dark on the paper: it turns as the edge of the sheet goes by.
  if (back) delete lift.dataset.dark;
  const turn = setTimeout(
    () => (back ? (lift.dataset.dark = "") : delete lift.dataset.dark),
    back ? DOWN * 0.62 : 70,
  );
  undo.push(() => clearTimeout(turn));
  return result();

  function waves() {
    page
      .querySelectorAll(".swell")
      .forEach((el, i) =>
        go(
          el,
          { transform: `translateY(${70 + i * 46}px)` },
          back ? {} : { delay: i * 60, duration: time },
        ),
      );
  }
}

const copyAt = (el: HTMLElement, whole: DOMRect): HTMLElement => {
  const box = el.getBoundingClientRect();
  const copy = el.cloneNode(true) as HTMLElement;
  const { font, opacity, whiteSpace } = getComputedStyle(el);
  Object.assign(copy.style, {
    position: "absolute",
    margin: "0",
    font,
    opacity,
    whiteSpace,
    overflow: "hidden",
    textOverflow: "ellipsis",
    left: `${box.left - whole.left}px`,
    top: `${box.top - whole.top}px`,
    width: `${box.width + 1}px`,
  });
  return copy;
};

/** Until all of it is over. */
export const settled = ({ playing }: Folding): Promise<unknown> =>
  Promise.all(playing.map((a) => over(a)));
