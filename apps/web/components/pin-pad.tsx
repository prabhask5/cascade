// The PIN: large keys in reach of the thumb. A keyboard works too, and so does a password
// manager, through the hidden field.
import { useEffect, useRef, useState } from "react";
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
  const put = (next: string) => {
    if (busy || sending.current) return;
    const value = next.replace(/\D/g, "").slice(0, most);
    setPin(value);
  };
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
  useEffect(() => {
    box.current?.querySelector("input")?.focus({ preventScroll: true });
    setReady(true);
  }, []);
  return (
    <form
      className="pin"
      data-ready={ready || undefined}
      ref={box}
      onSubmit={(e) => {
        e.preventDefault();
        void send(pin);
      }}
    >
      <label>
        <span>{label}</span>
        <input
          type="password"
          inputMode="none"
          autoComplete="off"
          name="pin"
          value={pin}
          aria-invalid={trouble ? true : undefined}
          onChange={(e) => put(e.target.value)}
        />
      </label>
      <div className="dots" ref={dots} aria-hidden>
        {Array.from({ length: length ?? Math.max(6, pin.length) }, (_, i) => (
          <i key={i} data-on={i < pin.length || undefined} />
        ))}
      </div>
      <p className="pin-says" role="alert">
        {trouble ?? ""}
      </p>
      <div className="keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
          <button key={n} type="button" onClick={() => put(pin + n)}>
            {n}
          </button>
        ))}
        <button
          type="button"
          aria-label="Delete the last digit"
          onClick={() => put(pin.slice(0, -1))}
        >
          <Icon name="back" size={26} width={2} />
        </button>
        <button type="button" onClick={() => put(`${pin}0`)}>
          0
        </button>
        <button type="submit" aria-label="Go on" disabled={!enough || busy} data-go>
          <Icon name="check" size={28} width={2.4} />
        </button>
      </div>
    </form>
  );
}
