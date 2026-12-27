// The movements of a card that is leaving or coming back. They are played on a copy of the
// card, above the page and apart from it: the page has already closed the gap, and whatever is
// touched next is not kept waiting.
import { boat, icon } from "@/components/paper";
import { EASE, move, ms, over, still } from "../motion";

const layer = (): HTMLElement => document.getElementById("above") ?? document.body;
function make(style: Partial<CSSStyleDeclaration>, html = ""): HTMLDivElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, { position: "fixed", pointerEvents: "none", ...style });
  el.innerHTML = html;
  return el;
}
const px = (n: number) => `${n}px`;
function copyOf(card: HTMLElement): HTMLElement {
  const copy = card.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-item");
  copy.inert = true;
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("[id]")]) el.removeAttribute("id");
  copy.style.translate = copy.style.rotate = copy.style.scale = "";
  return copy;
}

/** Where the water is: the edge of the bar at the bottom, or of the window. */
const waterline = () =>
  document.querySelector(".bar")?.getBoundingClientRect().top || innerHeight - 40;

/** Done: the card folds in half, becomes a boat, and sails off along the bottom. */
export async function foldAway(card: HTMLElement | null | undefined): Promise<void> {
  if (!card || still()) return;
  const box = card.getBoundingClientRect();
  const whole = ms("done");
  // The gap closes once the sheet is folded, not under it.
  const table = card.closest<HTMLElement>(".table");
  if (table) {
    table.style.setProperty("--gap-wait", `${Math.round(whole * 0.32)}ms`);
    setTimeout(() => table.style.removeProperty("--gap-wait"), 60);
  }
  const half = Math.round(box.height / 2);
  const ghost = make({
    left: px(box.left),
    top: px(box.top),
    width: px(box.width),
    height: px(box.height),
    perspective: "700px",
    zIndex: "3",
  });
  const part = (style: Partial<CSSStyleDeclaration>, shift: number) => {
    const el = make({
      position: "absolute",
      left: "0",
      width: "100%",
      overflow: "hidden",
      ...style,
    });
    const inner = make({
      position: "absolute",
      left: "0",
      width: "100%",
      height: px(box.height),
      top: px(-shift),
    });
    inner.append(copyOf(card));
    el.append(inner);
    return el;
  };
  const top = part({ top: "0", height: px(half) }, 0);
  const flap = make({
    position: "absolute",
    left: "0",
    top: px(half),
    width: "100%",
    height: px(box.height - half),
    transformOrigin: "50% 0",
    transformStyle: "preserve-3d",
  });
  const front = part({ top: "0", height: "100%", backfaceVisibility: "hidden" }, half);
  const back = make({
    position: "absolute",
    inset: "0",
    background: `var(--${card.dataset.colour ?? "peri"})`,
    borderRadius: "0 0 20px 20px",
    transform: "rotateX(180deg)",
    backfaceVisibility: "hidden",
  });
  flap.append(front, back);
  ghost.append(top, flap);
  const ship = make(
    {
      left: px(box.left + box.width / 2 - 38),
      top: px(box.top + half * 0.7),
      zIndex: "3",
      opacity: "0",
    },
    boat(1.2),
  );
  layer().append(ghost, ship);

  move(flap, [{ transform: "rotateX(0)" }, { transform: "rotateX(-179deg)" }], {
    duration: whole * 0.26,
    easing: "cubic-bezier(0.5, 0, 0.3, 1)",
    fill: "both",
  });
  move(
    ghost,
    [
      { transform: "none", opacity: 1 },
      { transform: "translateY(24px) scale(0.5, 0.42) rotate(-5deg)", opacity: 1, offset: 0.85 },
      { transform: "translateY(24px) scale(0.42, 0.3) rotate(-5deg)", opacity: 0 },
    ],
    { duration: whole * 0.2, delay: whole * 0.24, easing: EASE.out, fill: "both" },
  );
  const down = Math.max(40, waterline() - (box.top + half * 0.7) - 44);
  const away = innerWidth - box.left - box.width / 2 + 60;
  const sail = move(
    ship,
    [
      { opacity: 0, transform: "scale(0.6)" },
      { opacity: 1, transform: "translate(0, -12px) scale(1.25)", offset: 0.1 },
      { transform: "none", offset: 0.18 },
      { transform: `translate(-18px, ${down * 0.45}px) rotate(8deg)`, offset: 0.38 },
      { transform: `translate(-8px, ${down}px) rotate(-6deg)`, offset: 0.56 },
      {
        opacity: 1,
        transform: `translate(${away * 0.6}px, ${down - 4}px) rotate(3deg)`,
        offset: 0.85,
      },
      { opacity: 0, transform: `translate(${away}px, ${down}px)` },
    ],
    { duration: whole * 0.92, delay: whole * 0.38, easing: "ease-in-out", fill: "both" },
  );
  await over(sail);
  ghost.remove();
  ship.remove();
}

/** Undo of done: the boat comes back to where the card was, and unfolds into it. */
export async function unfold(card: HTMLElement | null | undefined): Promise<void> {
  if (!card) return;
  if (still()) return void move(card, [{ opacity: 0 }, { opacity: 1 }]);
  const box = card.getBoundingClientRect();
  const ship = make(
    {
      left: px(box.left + box.width / 2 - 38),
      top: px(box.top + box.height / 2 - 28),
      zIndex: "3",
    },
    boat(1.2),
  );
  layer().append(ship);
  const time = ms("undo");
  move(
    card,
    [
      { opacity: 0, transform: "scale(0.42, 0.3) rotate(-5deg)" },
      { opacity: 1, transform: "scale(0.5, 0.42) rotate(-5deg)", offset: 0.1 },
      { opacity: 1, transform: "none" },
    ],
    { duration: time * 0.62, delay: time * 0.38 },
  );
  await over(
    move(
      ship,
      [
        { opacity: 0, transform: `translate(${innerWidth - box.left}px, 60px) rotate(6deg)` },
        { opacity: 1, offset: 0.2 },
        { opacity: 1, transform: "none", offset: 0.85 },
        { opacity: 0, transform: "scale(1.2)" },
      ],
      { duration: time * 0.5, easing: EASE.out, fill: "both" },
    ),
  );
  ship.remove();
}

/** Removed: the card goes off the table the way it was pushed. */
export async function flyOff(
  card: HTMLElement | null | undefined,
  direction: 1 | -1,
  from = 0,
): Promise<void> {
  if (!card || still()) return;
  const box = card.parentElement?.getBoundingClientRect() ?? card.getBoundingClientRect();
  const ghost = make({
    left: px(box.left),
    top: px(box.top),
    width: px(box.width),
    height: px(box.height),
    zIndex: "3",
  });
  ghost.append(copyOf(card));
  layer().append(ghost);
  const far = direction > 0 ? innerWidth - box.left + 40 : -(box.right + 40);
  await over(
    move(
      ghost,
      [
        { transform: `translateX(${from}px) rotate(${from / 14}deg)` },
        { transform: `translateX(${far}px) rotate(${direction * 19}deg)` },
      ],
      { duration: ms("remove"), easing: "cubic-bezier(0.3, 0.2, 0.6, 1)", fill: "both" },
    ),
  );
  ghost.remove();
}
export function slideBack(card: HTMLElement | null | undefined, direction: 1 | -1): void {
  move(
    card,
    [
      { transform: `translateX(${direction * innerWidth}px) rotate(${direction * 19}deg)` },
      { transform: "none" },
    ],
    { duration: ms("undo") },
  );
}

/** What shows under a card that is being pushed off. */
export const slip = (): HTMLDivElement => {
  const el = make({ position: "absolute", inset: "0" }, `<span>${icon("x", 24, 2.2)}Remove</span>`);
  el.className = "slip";
  return el;
};

/** A picture that did not arrive is asked for again, a few times, ever later. Begins with this part. */
function mend(): void {
  const times = new WeakMap<HTMLImageElement, number>();
  const later = (img: HTMLImageElement) => {
    const n = (times.get(img) ?? 0) + 1;
    times.set(img, n);
    if (n < 7)
      setTimeout(() => img.isConnected && (img.src = img.currentSrc || img.src), 500 * 2 ** n);
  };
  addEventListener("error", (e) => e.target instanceof HTMLImageElement && later(e.target), true);
  for (const img of document.images) if (img.complete && img.src && !img.naturalWidth) later(img);
}
if (typeof document !== "undefined") mend();
