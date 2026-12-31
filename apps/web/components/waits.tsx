// Nothing waits in silence. What was pressed says what it is doing, and a wave goes through it until
// the server has answered: also for an answer that comes at once, which is seen for a moment.
import { type ComponentProps, useRef, useState } from "react";
import "./waits.css";

const SEEN_MS = 450;

/** What is being waited for, by a name of one's own, and the way to wait for it. One at a time. */
export function useWaits(): [
  string | null,
  <T>(name: string, act: () => Promise<T>) => Promise<T>,
] {
  const [waits, setWaits] = useState<string | null>(null);
  const run = useRef(async <T,>(name: string, act: () => Promise<T>): Promise<T> => {
    setWaits(name);
    const seen = new Promise((done) => setTimeout(done, SEEN_MS));
    try {
      return await act();
    } finally {
      await seen;
      setWaits(null);
    }
  }).current;
  return [waits, run];
}

/** A key whose work takes a moment: `doing` is what it says meanwhile. */
export function WaitKey({
  waits,
  doing,
  type = "button",
  onClick,
  children,
  ...rest
}: ComponentProps<"button"> & { waits: boolean; doing: string }) {
  return (
    <button
      type={type}
      {...rest}
      aria-disabled={waits || undefined}
      data-waits={waits || undefined}
      onClick={waits ? (event) => event.preventDefault() : onClick}
    >
      {waits ? doing : children}
    </button>
  );
}

/** In the place of something that only the server knows, until it is known. */
export const Soon = ({ wide = 84 }: { wide?: number }) => (
  <i className="soon" role="img" aria-label="Not known yet" style={{ width: wide }} />
);
