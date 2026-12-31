// The keys and the dots of the passcode, on the page that asks for it and where one is chosen.
import { Fragment, type ReactNode, type Ref } from "react";
import { move, over } from "@/lib/motion";
import "./code.css";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "spare", "0", "Delete"];
/** The last dot is seen full for a moment, however soon there is an answer. */
export const FULL_MS = 190;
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
  checked = false,
  ref,
}: {
  typed: number;
  length: number;
  label: string;
  /** All are typed, and the server is asked: they bob until it has answered. */
  checked?: boolean;
  ref?: Ref<HTMLDivElement>;
}) => (
  <div
    className="dots"
    ref={ref}
    role="status"
    aria-label={`${label}: ${typed} of ${length} digits`}
    aria-busy={checked || undefined}
  >
    {Array.from({ length }, (_, i) => (
      <i key={i} data-on={i < typed || undefined} style={{ animationDelay: `${i * 90}ms` }} />
    ))}
  </div>
);
