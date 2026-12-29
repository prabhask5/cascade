// The sea the passcode is entered over. It has no words: the boats sail on it, and the front one gets
// further with each digit, until it is right and it sails off.
import type { CSSProperties } from "react";
import { Boat, Water } from "./paper";

/** Its colour, how high its waves are, and how long they take: the lowest last. */
const WATERS = [
  ["var(--w1)", 13, 26],
  ["var(--w2)", 12, -19],
  ["var(--w3)", 10, 14],
  ["var(--w4)", 9, -20],
  ["var(--w5)", 7, 26],
] as const;

/** `sailed`: how much of the passcode there is, from 0 to 1. `off`: it was right. */
export const Sea = ({ sailed, off = false }: { sailed: number; off?: boolean }) => (
  <div
    className="sea"
    data-off={off || undefined}
    style={{ "--sailed": sailed } as CSSProperties}
    aria-hidden
  >
    <i className="sea-sun" />
    {WATERS.map(([fill, amplitude, seconds], i) => [
      i === 1 && (
        <div key="far" className="sea-far">
          <Boat scale={0.6} />
        </div>
      ),
      i === 2 && (
        <div key="near" className="sea-near">
          <Boat scale={1.35} />
        </div>
      ),
      <div key={fill} className="sea-water">
        <Water
          period={390}
          amplitude={amplitude}
          height={900}
          width={1800}
          fill={fill}
          seconds={Math.abs(seconds)}
          top={0}
          style={seconds < 0 ? { animationDirection: "reverse" } : undefined}
        />
      </div>,
    ])}
  </div>
);
