// The passcode: large keys in reach of the thumb, and with a keyboard you just type. There is no field
// at all: a browser would fill one with a password it knows, and offer to keep what is typed in it.
// The last digit sends it. The lock and the sign-in are this one page; only who checks is different.
import {
  Fragment,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { canHavePasskeys } from "@/lib/client/passkey";
import { move, over } from "@/lib/motion";
import "./code.css";
import { Icon } from "./paper";
import { Sea } from "./sea";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "spare", "0", "Delete"];
/** The last dot is seen full for a moment, however soon there is an answer. */
export const FULL_MS = 190;
/** The boat is off the page before what it opened is seen. */
const SAIL_MS = 900;
export const NOT_THAT = "Not that one.";

export const wait = (ms: number): Promise<void> => new Promise((over) => setTimeout(over, ms));
/** What was wrong shakes its head. */
export const shake = (el: Element | null): Promise<void> =>
  over(
    move(
      el,
      [0, -10, 9, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 420, easing: "linear", calm: [{ opacity: 0.4 }, { opacity: 1 }] },
    ),
  );

/** How long to wait: to the second for as long as somebody would stay for it. */
export function waitWords(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds === 1 ? "a second" : `${seconds} seconds`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} minutes`;
}
export const tooMany = (ms: number): string => `Too many tries. Again in ${waitWords(ms)}.`;

/** What a keyboard types while a pad is on show: the digits, and what takes one back. */
export function keysTyped(press: (key: string) => void): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
    if (/^\d$/.test(event.key)) press(event.key);
    else if (event.key === "Backspace") press("Delete");
    else return;
    event.preventDefault();
  };
  document.addEventListener("keydown", onKey);
  return () => document.removeEventListener("keydown", onKey);
}

/** The keys under the dots. The place beside the zero is empty, or has a word of its own on it. */
export const Keys = ({
  onKey,
  closed,
  spare,
}: {
  onKey: (key: string) => void;
  closed?: boolean;
  spare?: ReactNode;
}) => (
  <div className="keys" role="group" aria-label="Keypad" data-closed={closed || undefined}>
    {KEYS.map((key) =>
      key === "spare" ? (
        <Fragment key={key}>{spare ?? <span />}</Fragment>
      ) : (
        <button
          key={key}
          type="button"
          data-word={key === "Delete" || undefined}
          aria-disabled={closed || undefined}
          onClick={() => onKey(key)}
        >
          {key}
        </button>
      ),
    )}
  </div>
);

export const Dots = ({
  typed,
  length,
  label,
  ref,
}: {
  typed: number;
  length: number;
  label: string;
  ref?: Ref<HTMLDivElement>;
}) => (
  <div
    className="dots"
    ref={ref}
    role="status"
    aria-label={`${label}: ${typed} of ${length} digits`}
  >
    {Array.from({ length }, (_, i) => (
      <i key={i} data-on={i < typed || undefined} />
    ))}
  </div>
);

export interface PadHands {
  /** Wrong: the dots shake, and are empty again. Resolves when they begin to. */
  wrong: () => Promise<void>;
  /** Right: the boat sails off. Resolves when the page may open. */
  right: () => Promise<void>;
}

export function Pad({
  length = 6,
  said,
  until,
  onWaited,
  resting,
  closed,
  onDone,
  onPasskey,
  hands,
}: {
  length?: number;
  /** What went wrong. There are no other words. */
  said: string;
  /** None is taken until then, in epoch milliseconds: it is counted down. */
  until?: number;
  onWaited?: () => void;
  /** While a passcode is being checked. */
  resting?: boolean;
  /** For as long as none is taken: the keys show it. */
  closed?: boolean;
  onDone: (passcode: string) => void;
  /** There is a passkey for this address. */
  onPasskey?: () => void;
  hands: Ref<PadHands>;
}) {
  const [typed, setTyped] = useState("");
  const [isRight, setIsRight] = useState(false);
  const [ready, setReady] = useState(false);
  // What is typed is also kept where the next key can read it at once: two can arrive faster
  // than the pad is drawn again.
  const digits = useRef("");
  const dots = useRef<HTMLDivElement>(null);
  const filled = useRef(0);
  const shaking = useRef(false);
  /** Typed while a passcode was being checked, or before the page knew what it asks for. */
  const early = useRef<string[]>([]);
  const left = useCountdown(until, onWaited);
  /** It takes none just now, and will in a moment: what is typed meanwhile is not lost. */
  const isBusy = resting || closed;
  const full = () => wait(Math.max(0, filled.current + FULL_MS - performance.now()));
  const set = (next: string) => {
    digits.current = next;
    setTyped(next);
  };
  useImperativeHandle(hands, () => ({
    wrong: async () => {
      await full();
      shaking.current = true;
      void shake(dots.current).then(() => {
        if (shaking.current) set("");
        shaking.current = false;
      });
    },
    right: async () => {
      await full();
      setIsRight(true);
      await wait(matchMedia("(prefers-reduced-motion: reduce)").matches ? 150 : SAIL_MS);
    },
  }));

  const press = (key: string) => {
    if (left > 0 || isRight) return;
    if (isBusy) return void early.current.push(key);
    // Whoever types on while the dots still shake begins again.
    const before = shaking.current ? "" : digits.current;
    shaking.current = false;
    const next =
      key === "Delete" ? before.slice(0, -1) : before.length < length ? before + key : before;
    if (next === before) return;
    set(next);
    if (next.length !== length) return;
    filled.current = performance.now();
    onDone(next);
  };
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  });
  useLayoutEffect(() => {
    if (!isBusy) for (const key of early.current.splice(0)) latest.current(key);
  }, [isBusy]);
  // Before the pad is painted: whoever types at once loses no digit.
  useLayoutEffect(() => {
    setReady(true);
    return keysTyped((key) => latest.current(key));
  }, []);

  const words = left > 0 ? tooMany(left * 1000) : said;
  return (
    <main className="code" data-ready={ready || undefined}>
      <Sea sailed={isRight ? 1 : typed.length / length} off={isRight} />
      <div className="code-pad">
        <Dots typed={typed.length} length={length} label="Your passcode" ref={dots} />
        {/* It counts down in sight, and is read out as it was when it came. */}
        <p
          className="code-said"
          aria-hidden={left > 0 || undefined}
          role={left ? undefined : "alert"}
        >
          {words}
        </p>
        {left > 0 && <Once key={until}>{words}</Once>}
        <Keys onKey={press} closed={closed || left > 0} />
        {onPasskey && canHavePasskeys() && (
          <button type="button" className="key code-passkey" disabled={resting} onClick={onPasskey}>
            <Icon name="passkey" size={20} width={2.1} />
            Use a passkey
          </button>
        )}
      </div>
    </main>
  );
}

function Once({ children }: { children: string }) {
  const [first] = useState(children);
  return (
    <p className="only-read" role="alert">
      {first}
    </p>
  );
}

/** The seconds that are left until then. */
function useCountdown(until: number | undefined, onOver?: () => void): number {
  const seconds = () => Math.max(0, Math.ceil(((until ?? 0) - Date.now()) / 1000));
  const [left, setLeft] = useState(seconds);
  const over = useRef(onOver);
  useLayoutEffect(() => {
    over.current = onOver;
  });
  useLayoutEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const now = seconds();
      setLeft(now);
      if (now > 0) timer = setTimeout(tick, (((until ?? 0) - Date.now()) % 1000) + 20);
      else if (until) over.current?.();
    };
    tick();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);
  return left;
}
