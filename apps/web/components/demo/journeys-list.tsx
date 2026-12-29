// The list of the journeys: all of them one after another, the one that was stopped, or one of them.
import { type RefObject, useLayoutEffect } from "react";
import { move } from "@/lib/motion";
import { JOURNEYS } from "./journeys";
import { lastLeft } from "./player";

export function Journeys({
  ref_,
  start,
  close,
}: {
  ref_: RefObject<HTMLElement | null>;
  start: (journey: number, part?: number) => void;
  close: () => void;
}) {
  const left = lastLeft();
  useLayoutEffect(() => {
    ref_.current?.focus({ preventScroll: true });
    move(
      ref_.current,
      [
        { opacity: 0, transform: "translateY(-20px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 280, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    );
  }, [ref_]);
  return (
    <section
      className="demo-list"
      ref={ref_}
      tabIndex={-1}
      aria-label="Journeys"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") close();
      }}
    >
      <h1>Journeys</h1>
      <p>
        All of Cascade, as you would come by it. They play by themselves. Touch the page, and it
        stands still.
      </p>
      <button type="button" className="key main" onClick={() => start(0)}>
        Play all
      </button>
      {left && (
        <button type="button" className="key" onClick={() => start(left.journey, left.part)}>
          Go on with {left.journey + 1}, {JOURNEYS[left.journey]?.name}
        </button>
      )}
      <ol>
        {JOURNEYS.map(({ name, about }, i) => (
          <li key={name}>
            <button type="button" onClick={() => start(i)}>
              <b>{i + 1}</b>
              <span>
                <strong>{name}</strong>
                <small>{about}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
