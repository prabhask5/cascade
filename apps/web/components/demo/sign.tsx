// All that the demo has of its own, while no journey plays: a sign that lies over the page and folds
// into a dot in the page's margin, where it is under no finger and over no word. It opens when the demo
// is first come to; the first touch of the page folds it, and does what it was meant to do as well.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { exitDemo, SIGN } from "@/lib/demo/door";
import { move, over, still } from "@/lib/motion";
import { byKeys, FOLD } from "./bar-keys";

/** Folded once, it is a dot on every page of this tab until the dot is touched. */
const DOT = "cr-demo-dot";
const GROW_MS = 260;
/** A finger that goes further than this scrolls. */
const TOUCH = 10;

/** What asks for the passcode there is, and not for a new one. */
const ASKS = '.code, .choosing[data-ask="now"]';

export function Sign({
  passcode,
  isCovered,
  openList,
}: {
  passcode: () => string;
  /** The list lies over everything, and has its own way out. */
  isCovered: boolean;
  openList: () => void;
}) {
  const [open, setOpen] = useState(() => sessionStorage.getItem(DOT) === null);
  const [asks, setAsks] = useState(false);
  /** How the app opens is over everything (lib/client/opening.ts): it comes after that. */
  const [waits, setWaits] = useState(() => document.querySelector("body > .opening") !== null);
  useEffect(() => {
    if (!waits) return;
    const over = () => setWaits(false);
    if (!document.querySelector("body > .opening")) return over();
    addEventListener("cr-open", over);
    return () => removeEventListener("cr-open", over);
  }, [waits]);
  const pill = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLButtonElement>(null);
  const isOpen = useRef(open);
  const isAsked = useRef(false);
  /** Whoever uses the keyboard goes on with the dot, where the sign's key was. */
  const goesOn = useRef(false);

  const fold = (how: "touched" | "by its key") => {
    // (A touch that ends the film is none on the page.)
    if (waits) return;
    sessionStorage.setItem(DOT, "");
    if (!isOpen.current) return;
    isOpen.current = false;
    // While a passcode is asked for it stays as it is, and is a dot afterwards.
    if (isAsked.current) return setOpen(false);
    void over(grown(pill.current, true)).then(() => {
      // (Opened again meanwhile.)
      if (isOpen.current) return;
      goesOn.current = how === "by its key";
      setOpen(false);
    });
  };
  const unfold = () => {
    sessionStorage.removeItem(DOT);
    isOpen.current = true;
    pill.current?.getAnimations().forEach((each) => each.cancel());
    setOpen(true);
  };
  const latest = useRef({ fold, unfold });
  useLayoutEffect(() => {
    latest.current = { fold, unfold };
  });

  useEffect(() => {
    const look = () => setAsks((isAsked.current = document.querySelector(ASKS) !== null));
    look();
    const watching = new MutationObserver(look);
    watching.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-ask"],
    });
    const own = (event: Event) => (event.target as Element).closest?.(".demo-sign, .demo-dot");
    let from: { x: number; y: number } | undefined;
    const down = ({ clientX: x, clientY: y }: PointerEvent) => void (from = { x, y });
    const up = (event: PointerEvent) => {
      if (!from || own(event)) return;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < TOUCH)
        latest.current.fold("touched");
    };
    const typed = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape" && own(event)) {
        event.stopPropagation();
        latest.current.fold("by its key");
      } else if (event.key === "Escape" || (event.key.length === 1 && !own(event)))
        latest.current.fold("touched");
    };
    const asked = () => latest.current.unfold();
    addEventListener("pointerdown", down, true);
    addEventListener("pointerup", up, true);
    addEventListener("keydown", typed, true);
    addEventListener(SIGN, asked);
    return () => {
      watching.disconnect();
      removeEventListener("pointerdown", down, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("keydown", typed, true);
      removeEventListener(SIGN, asked);
    };
  }, []);

  const isThere = (asks || open) && !isCovered && !waits;
  const place = asks ? "top" : "side";
  // Before it is painted, or it would be seen whole for a frame first.
  useLayoutEffect(() => {
    if (!isThere) return;
    if (place === "side") grown(pill.current, false);
    else if (!still())
      move(pill.current, [{ transform: "translateY(-120px)" }, { transform: "none" }], {
        duration: GROW_MS,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      });
  }, [isThere, place]);

  useLayoutEffect(() => {
    if (!goesOn.current || !dot.current) return;
    goesOn.current = false;
    dot.current.focus({ preventScroll: true });
  });

  if (isCovered || waits) return null;
  if (!isThere)
    return (
      <button
        type="button"
        className="demo-dot"
        aria-label="The demo"
        ref={dot}
        onClick={() => latest.current.unfold()}
      >
        <i />
      </button>
    );
  return (
    <div className="demo-sign" data-at={place} role="region" aria-label="The demo">
      <div ref={pill}>
        <p>{asks ? `Code: ${passcode()}` : "Demo"}</p>
        <button
          type="button"
          className="demo-show"
          onClick={() => {
            fold("touched");
            openList();
          }}
        >
          Journeys
        </button>
        <button type="button" className="demo-out" onClick={exitDemo}>
          Exit
        </button>
        {!asks && (
          <button
            type="button"
            className="demo-fold"
            aria-label="Collapse"
            title="Collapse"
            onClick={({ detail }) => fold(byKeys(detail) ? "by its key" : "touched")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={FOLD} />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

/** Out of the dot, or back into it: cut to the dot, which lies at the pill's right end, and let go. */
function grown(pill: HTMLElement | null, isBack: boolean): Animation | null {
  if (!pill || still()) return null;
  const { offsetWidth: w, offsetHeight: h } = pill;
  const rim = Number.parseFloat(getComputedStyle(pill).getPropertyValue("--rim"));
  const size = rim - 4;
  const small: Keyframe = {
    clipPath: `inset(${(h - size) / 2}px 0 ${(h - size) / 2}px ${w - size}px round ${h / 2}px)`,
    transform: "translateX(6px)",
  };
  const whole: Keyframe = { clipPath: `inset(0 0 0 0 round ${h / 2}px)`, transform: "none" };
  for (const each of pill.children)
    move(each, isBack ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], {
      duration: isBack ? GROW_MS * 0.5 : GROW_MS,
      easing: "ease-in",
      fill: isBack ? "forwards" : "backwards",
    });
  return move(pill, isBack ? [whole, small] : [small, whole], {
    duration: GROW_MS,
    easing: isBack ? "cubic-bezier(0.5, 0, 0.6, 1)" : "cubic-bezier(0.2, 0.7, 0.2, 1)",
    fill: isBack ? "forwards" : "backwards",
  });
}
