// The first time on a device: the boat goes down the cascade while the first copy is fetched,
// one step of water for each step of the work.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useStore, useView } from "@/lib/client/go";
import { move } from "@/lib/motion";
import { Boat, Water } from "./paper";

const STEPS = ["Opening what is here", "Fetching the new things", "Ready"] as const;
const FALLS = [
  [420, "var(--w2)", 390, 14],
  [534, "var(--w3)", 195, 10],
  [648, "var(--w4)", 390, 7.5],
] as const;

export function FirstOpen() {
  const first = useView((v) => v.first);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (first === null) return;
    if (first === 2) return setStep(2);
    // The boat is never quite still: it stays a moment at the top before it goes down.
    const id = setTimeout(() => setStep(first), 900);
    return () => clearTimeout(id);
  }, [first]);
  const page = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(first === null);
  useEffect(() => {
    if (first !== null) return setGone(false);
    const over = move(page.current, [{ opacity: 1 }, { opacity: 0 }], {
      duration: 320,
      easing: "linear",
      fill: "forwards",
    });
    void over?.finished.then(
      () => setGone(true),
      () => {},
    );
    if (!over) setGone(true);
  }, [first]);
  // Everything was here before this was: it would only stand in the way.
  const [late] = useState(first === null || first === 2);
  if (late || (gone && first === null)) return null;
  return <Cascade ref_={page} step={step} says={STEPS[step] as string} />;
}

function Cascade({
  step,
  says,
  ref_,
}: {
  step: number;
  says: string;
  ref_?: React.RefObject<HTMLDivElement | null>;
}) {
  const come = useStore((s) => s.items.size + s.episodes.size);
  const total = useStore((s) => s.total);
  return (
    <div className="cascade" ref={ref_} style={{ "--step": step } as CSSProperties}>
      <div className="cascade-sun" />
      <Water
        period={390}
        amplitude={16}
        height={900}
        width={2000}
        fill="var(--w1)"
        seconds={26}
        top={316}
      />
      {FALLS.map(([top, fill, period, seconds], i) => (
        <div key={top}>
          {i === step && (
            <div className="cascade-boat" key={step} data-step={i} style={{ top: top - 48 }}>
              <Boat scale={1.25} />
            </div>
          )}
          <Water
            period={period}
            amplitude={14}
            height={900}
            width={2000}
            fill={fill}
            seconds={seconds}
            top={top}
            className="cut"
          />
        </div>
      ))}
      <Water
        period={195}
        amplitude={12}
        height={900}
        width={2000}
        fill="var(--w5)"
        seconds={5}
        top={760}
        className="cut"
      />
      <i className="foot" aria-hidden />
      <h1>Cascade</h1>
      <p key={says} role="status">
        {says}
      </p>
      {total > 0 && (
        <strong>
          {Math.min(come, total).toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </strong>
      )}
    </div>
  );
}
