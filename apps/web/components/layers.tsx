// Work that takes a while, as sheets of paper laid one on another: each says what is being done
// while it is being done, and what was done when it is.
import { Boat, Edge, Icon } from "./paper";

export interface Layer {
  id: string;
  /** While it is worked on: "Making the tables". */
  doing: string;
  /** When it is there: "Tables made". */
  did: string;
  colour: string;
  state: "waiting" | "working" | "done" | "failed";
  /** How far it is. */
  says?: string | null;
}

export function Layers({ says, list }: { says: string; list: readonly Layer[] }) {
  const laid = 1 + list.findLastIndex((l) => l.state !== "waiting");
  const done = list.filter((l) => l.state === "done" || l.state === "failed").length;
  return (
    <main className="layers" aria-label="Setting the table">
      <h1>Setting the table</h1>
      <p role="status">
        <strong>
          {done === list.length ? "Ready" : `Working, ${done} of ${list.length} done`}
        </strong>
        {says}
      </p>
      <div className="layers-stack" style={{ "--count": list.length } as React.CSSProperties}>
        <div
          className="layers-boat"
          style={{ transform: `translateY(calc(var(--step) * ${1 - Math.max(1, laid)}))` }}
        >
          <Boat scale={1.2} />
        </div>
        {list
          .map((l, i) => ({ ...l, i }))
          .reverse()
          .map(({ id, doing, did, colour, state, says: more, i }) => (
            <div
              key={id}
              className="layer-sheet"
              data-laid={i < laid || undefined}
              data-state={state}
              style={{ bottom: `calc(var(--step) * ${i})`, transitionDelay: `${i * 90}ms` }}
            >
              <Edge seed={3 + i} height={30} parts={2 + (i % 2)} fill={`var(--${colour})`} />
              <div style={{ background: `var(--${colour})` }}>
                <span>
                  {state === "done" ? did : doing}
                  {more && <small>{more}</small>}
                </span>
                {state === "working" && (
                  <span className="working" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                <span className="tick-in" data-on={state === "done" || undefined}>
                  <Icon name="check" size={26} width={2.6} />
                </span>
              </div>
            </div>
          ))}
      </div>
      {laid > 0 && (
        <i className="foot" style={{ background: `var(--${list[0]?.colour})` }} aria-hidden />
      )}
    </main>
  );
}
