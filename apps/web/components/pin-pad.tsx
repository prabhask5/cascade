// The PIN: large keys in reach of the thumb, and the keys of a keyboard. There is no field at all:
// a browser would fill one with a password it knows, and offer to keep what is typed in it.
import { useEffect, useId, useRef, useState } from "react";
import { move } from "@/lib/motion";
import { Icon } from "./paper";

export function PinPad({
  label,
  length,
  trouble,
  busy,
  done,
}: {
  label: string;
  /** How many digits, when it is known: the last one sends it. */ length?: number | null;
  trouble?: string | null;
  busy?: boolean;
  done: (pin: string) => void | Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const box = useRef<HTMLFormElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const most = length ?? 12;
  const enough = length ? pin.length === length : pin.length >= 6;
  const sending = useRef(false);
  const send = async (value: string) => {
    if (sending.current || value.length < 6) return;
    sending.current = true;
    try {
      await done(value);
    } finally {
      sending.current = false;
      setPin("");
    }
  };
  const put = (change: (pin: string) => string) => {
    if (busy || sending.current) return;
    setPin((now) => change(now).replace(/\D/g, "").slice(0, most));
  };
  const add = (digits: string) => put((now) => now + digits);
  const takeBack = () => put((now) => now.slice(0, -1));
  useEffect(() => {
    if (trouble)
      move(
        dots.current,
        [0, -10, 9, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 380, easing: "linear", calm: [{}, {}] },
      );
  }, [trouble]);
  // Typed before it was known how many digits there are: the last one sends it all the same.
  const full = length ? pin.length === length : false;
  const send_ = useRef(send);
  useEffect(() => {
    send_.current = send;
  });
  useEffect(() => {
    if (full) void send_.current(pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const [ready, setReady] = useState(false);
  const keys = useRef({ add, takeBack, send: () => {} });
  useEffect(() => {
    keys.current = { add, takeBack, send: () => void send(pin) };
  });
  useEffect(() => {
    // Wherever the focus is, unless it is in a field of its own.
    const elsewhere = (e: Event) =>
      e.defaultPrevented ||
      (e.target instanceof Element &&
        e.target.closest("input, textarea, select, [contenteditable]") !== null);
    const key = (e: KeyboardEvent) => {
      if (elsewhere(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) keys.current.add(e.key);
      else if (e.key === "Backspace") keys.current.takeBack();
      // On a button, Enter presses that button.
      else if (e.key === "Enter" && !(e.target as Element).closest("button, a"))
        keys.current.send();
      else return;
      e.preventDefault();
    };
    const paste = (e: ClipboardEvent) => {
      if (!elsewhere(e)) keys.current.add(e.clipboardData?.getData("text") ?? "");
    };
    document.addEventListener("keydown", key);
    document.addEventListener("paste", paste);
    box.current?.focus({ preventScroll: true });
    setReady(true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("paste", paste);
    };
  }, []);
  const id = useId();
  return (
    <form
      className="pin"
      data-ready={ready || undefined}
      ref={box}
      tabIndex={-1}
      aria-labelledby={id}
      onSubmit={(e) => {
        e.preventDefault();
        void send(pin);
      }}
    >
      <p className="pin-asks" id={id}>
        {label}
      </p>
      <p className="unseen" role="status">
        {pin && `${pin.length}${length ? ` of ${length}` : ""} digits`}
      </p>
      <div className="dots" ref={dots} aria-hidden>
        {Array.from({ length: length ?? Math.max(6, pin.length) }, (_, i) => (
          <i key={i} data-on={i < pin.length || undefined} />
        ))}
      </div>
      <p className="pin-says" role="alert">
        {trouble ?? ""}
      </p>
      {/* A pressed key does not take the focus, so that Enter on a keyboard still sends. */}
      <div className="keys" onMouseDown={(e) => e.preventDefault()}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
          <button key={n} type="button" onClick={() => add(n)}>
            {n}
          </button>
        ))}
        <button type="button" aria-label="Delete the last digit" onClick={takeBack}>
          <Icon name="back" size={26} width={2} />
        </button>
        <button type="button" onClick={() => add("0")}>
          0
        </button>
        <button type="submit" aria-label="Go on" disabled={!enough || busy} data-go>
          <Icon name="check" size={28} width={2.4} />
        </button>
      </div>
    </form>
  );
}
