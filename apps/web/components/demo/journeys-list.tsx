// The list of the journeys: all of them one after another, the one that was stopped, or one of them. It is
// a page like the app's own: a sheet that comes up, over everything on a phone and beside the menu of a
// computer.
import { useEffect, useLayoutEffect, useRef } from "react";
import { EASE, move, ms, over, still } from "@/lib/motion";
import { Edge, Icon, Round } from "../paper";
import { isWide } from "../table";
import { JOURNEYS } from "./journeys";
import { lastLeft } from "./player";

export function Journeys({
  start,
  close,
}: {
  start: (journey: number, part?: number) => void;
  close: () => void;
}) {
  const left = lastLeft();
  const sheet = useRef<HTMLDivElement>(null);
  const isGoing = useRef(false);
  useLayoutEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    if (still()) return;
    move(
      sheet.current,
      isWide()
        ? [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ]
        : [{ transform: "translateY(106%)" }, { transform: "none" }],
      { duration: ms("settle"), easing: EASE.calm },
    );
  }, []);
  const leave = async () => {
    if (isGoing.current) return;
    isGoing.current = true;
    if (!still())
      await over(
        move(
          sheet.current,
          isWide()
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [{ transform: "none" }, { transform: "translateY(106%)" }],
          { duration: isWide() ? 160 : 320, easing: EASE.inOut, fill: "forwards" },
        ),
      );
    close();
  };
  // The menu beside it can still be pressed, and leads away from it.
  const latest = useRef(leave);
  useLayoutEffect(() => {
    latest.current = leave;
  });
  useEffect(() => {
    const pressed = (event: Event) => {
      if (!sheet.current?.contains(event.target as Node)) void latest.current();
    };
    const typed = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") void latest.current();
    };
    // (Not by the press that opened it.)
    const id = setTimeout(() => addEventListener("click", pressed, true));
    addEventListener("keydown", typed, true);
    return () => {
      clearTimeout(id);
      removeEventListener("click", pressed, true);
      removeEventListener("keydown", typed, true);
    };
  }, []);
  return (
    <div className="demo-list">
      <div
        className="panel"
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Journeys"
        tabIndex={-1}
      >
        <Edge seed={7} height={26} fill="var(--ground)" />
        <div className="page">
          <header className="head">
            <h1>Journeys</h1>
            <Round label="Close" onClick={() => void leave()}>
              <Icon name="x" size={24} width={2.1} />
            </Round>
          </header>
          <p>
            All of Cascade, as you would come by it. They play by themselves. Touch the page, and it
            stands still.
          </p>
          <button type="button" className="key" data-main onClick={() => start(0)}>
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
        </div>
      </div>
      <i className="demo-foot" aria-hidden />
    </div>
  );
}
