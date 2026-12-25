// The PIN: large keys in reach of the thumb, and with a keyboard you just type (digits, Backspace,
// Enter). There is no field at all: a browser would fill one with a password it knows, and offer
// to keep what is typed in it.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { move } from "@/lib/motion";

const LEAST = 6;
const MOST = 12;

export function PinPad({
  label,
  value,
  change,
  send,
  length = null,
  sender = null,
  spare,
  busy = false,
  wrong = 0,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  /** On Enter; and by itself with the last digit, when it is known how many there are. */
  send: (value: string) => void;
  length?: number | null;
  /** The name of the key that sends it. None where a button under the pad does. */
  sender?: string | null;
  /** What the free place beside the 0 does, when nothing else is there. */
  spare?: { name: string; label: string; press: () => void } | undefined;
  busy?: boolean;
  /** Counts what was wrong: each time, the dots shake. */
  wrong?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Keys can come faster than the page is drawn: no digit builds on one that is old.
  const now = useRef({ value, change, send, length, busy });
  useEffect(() => {
    now.current = { value, change, send, length, busy };
  });
  const put = (next: string) => {
    now.current.value = next;
    now.current.change(next);
  };
  const press = (key: string) => {
    const s = now.current;
    if (s.busy) return;
    if (key === "Delete") return put(s.value.slice(0, -1));
    if (key === "Enter") return void (s.value.length >= LEAST && s.send(s.value));
    if (s.value.length >= (s.length ?? MOST)) return;
    put(s.value + key);
    if (now.current.value.length === s.length) s.send(now.current.value);
  };
  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });
  // Before the pad is painted: whoever types at once loses no digit.
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select")) return;
      const pressed = e.key === "Backspace" ? "Delete" : e.key;
      if (!/^(\d|Delete|Enter)$/.test(pressed)) return;
      // Enter on a button outside of the pad presses that button.
      const button = e.target instanceof Element && e.target.closest("button, a");
      if (pressed === "Enter" && button && !box.current?.contains(button)) return;
      e.preventDefault();
      latest.current(pressed);
    };
    document.addEventListener("keydown", key);
    setReady(true);
    return () => document.removeEventListener("keydown", key);
  }, []);
  // Tried from an early place, the length was not known yet: the last digit sends it all the same.
  useEffect(() => {
    if (length && now.current.value.length === length && !now.current.busy)
      now.current.send(now.current.value);
  }, [length]);
  useEffect(() => {
    if (wrong)
      move(
        dots.current,
        [0, -10, 9, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 380, easing: "linear", calm: [{}, {}] },
      );
  }, [wrong]);

  const count = Math.max(length ?? LEAST, value.length);
  return (
    <div className="pin" data-ready={ready || undefined} ref={box}>
      <div
        className="dots"
        ref={dots}
        role="status"
        aria-label={`${label}: ${value.length} ${value.length === 1 ? "digit" : "digits"}`}
      >
        {Array.from({ length: count }, (_, i) => (
          <i key={i} data-on={i < value.length || undefined} />
        ))}
      </div>
      <div className="keys" role="group" aria-label="Keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
          <button key={n} type="button" onClick={() => press(n)}>
            {n}
          </button>
        ))}
        {sender && !length && value.length >= LEAST ? (
          <button type="button" data-word disabled={busy} onClick={() => press("Enter")}>
            {sender}
          </button>
        ) : spare ? (
          <button
            type="button"
            data-word
            aria-label={spare.label}
            disabled={busy}
            onClick={spare.press}
          >
            {spare.name}
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => press("0")}>
          0
        </button>
        <button type="button" data-word disabled={!value || busy} onClick={() => press("Delete")}>
          Delete
        </button>
      </div>
    </div>
  );
}

/** How long until another PIN is taken. */
export const waitWords = (seconds: number): string =>
  `Too many tries. Again in ${seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} ${seconds === 1 ? "second" : "seconds"}`}.`;

/** The line above the pad: what is asked for, or what was wrong with the last one. */
export const PinSays = ({ trouble, children }: { trouble: string | null; children: ReactNode }) => (
  <p className="pin-says" role="alert" data-trouble={trouble ? "" : undefined}>
    {trouble ?? children}
  </p>
);
