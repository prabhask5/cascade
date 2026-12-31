// Nothing waits in silence. A wave goes along the foot of what was pressed until the server has
// answered. It keeps its words and its width, and nothing on the page moves; whoever listens to the
// page hears what it is doing. An answer that is there at once shows nothing, and a wave that has
// been seen stays long enough to be one. The same in all of the owner's apps.
import { type ComponentProps, useRef, useState } from "react";
import "./waits.css";

const SHOWS_MS = 120;
const SEEN_MS = 450;

/** What is being waited for, by a name of one's own, and the way to wait for it. One at a time. */
export function useWaits(): [
  string | null,
  <T>(name: string, act: () => Promise<T>) => Promise<T>,
] {
  const [waits, setWaits] = useState<string | null>(null);
  const run = useRef(async <T,>(name: string, act: () => Promise<T>): Promise<T> => {
    setWaits(name);
    const from = performance.now();
    try {
      return await act();
    } finally {
      const took = performance.now() - from;
      if (took > SHOWS_MS && took < SEEN_MS)
        await new Promise((seen) => setTimeout(seen, SEEN_MS - took));
      setWaits(null);
    }
  }).current;
  return [waits, run];
}

/** A key whose work takes a moment: `doing` is what is read out meanwhile. */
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
      {...(waits && { "aria-label": doing, "aria-busy": true, "aria-disabled": true })}
      data-waits={waits || undefined}
      onClick={waits ? (event) => event.preventDefault() : onClick}
    >
      {children}
    </button>
  );
}

/** In the place of something that only the server knows, until it is known. */
export const Soon = ({ wide = 84 }: { wide?: number }) => (
  <i className="soon" role="img" aria-label="Not known yet" style={{ width: wide }} />
);
