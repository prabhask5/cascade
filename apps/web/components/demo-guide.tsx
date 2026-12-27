// What lies over the demo: the notice that says so, the journeys with their hand, and the guide
// through every single scene.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { exitDemo } from "@/lib/client/demo-switch";
import { JOURNEYS } from "./demo-journeys";
import type { Scene, SCENES } from "./demo-scenes";
import { minutes, type Now, stepsOf, type Tour } from "./demo-tour";
import { Sheet } from "./menu";
import { Boat, Edge, Icon, Pause, Play } from "./paper";

type Groups = typeof SCENES;
const none = () => () => {};
const NOWHERE: Now = { journey: null, step: 0, paused: false, cover: null };

export function Guide({
  groups,
  all,
  at,
  scene,
  tour,
  aside,
  setAside,
  begin,
  go,
}: {
  groups: Groups;
  all: readonly Scene[];
  at: number | null;
  scene: Scene | null;
  tour: Tour | null;
  aside: boolean;
  setAside: (aside: boolean) => void;
  begin: (n: number | null) => void;
  go: (by: number) => void;
}) {
  const [listed, setListed] = useState(false);
  const shut = useCallback(() => setListed(false), []);
  const now = useSyncExternalStore(
    tour?.subscribe ?? none,
    tour?.snapshot ?? (() => NOWHERE),
    () => NOWHERE,
  );
  const list = listed && (
    <List
      groups={groups}
      at={at}
      begin={(n) => {
        shut();
        tour?.stop();
        begin(n);
      }}
      play={(n) => {
        shut();
        void tour?.play(n);
      }}
      close={shut}
    />
  );
  if (tour && (now.journey !== null || now.cover))
    return (
      <>
        <Playing tour={tour} now={now} all={() => (tour.pause(), setListed(true))} />
        {list}
      </>
    );
  if (aside)
    return (
      <button type="button" className="demo-tab" onClick={() => setAside(false)}>
        Demo
      </button>
    );
  return (
    <>
      <div className="demo-notice" role="status">
        <span>
          <strong>Demo</strong>
          {scene ? scene.name : "Sample things, nothing is saved"}
        </span>
        <button type="button" onClick={() => void exitDemo()}>
          Exit
        </button>
      </div>
      <nav className="demo-guide" aria-label="Guide" data-on={scene ? "" : undefined}>
        <button
          type="button"
          aria-label="Journeys and screens"
          title="Journeys and screens"
          onClick={() => setListed(true)}
        >
          <Icon name="list" size={20} />
        </button>
        {!scene && (
          <button
            type="button"
            aria-label="Play every journey"
            title="Play every journey"
            disabled={!tour}
            onClick={() => void tour?.play(0)}
          >
            <Play size={20} />
          </button>
        )}
        {scene && (
          <>
            <button type="button" aria-label="The one before" onClick={() => go(-1)}>
              <Icon name="back" size={20} />
            </button>
            <button type="button" aria-label="Once more" onClick={() => begin(at)}>
              <Icon name="undo" size={20} />
            </button>
            <button
              type="button"
              aria-label="The next one"
              className="turned"
              onClick={() => go(1)}
            >
              <Icon name="back" size={20} />
            </button>
            <small aria-hidden>
              {(at as number) + 1}/{all.length}
            </small>
          </>
        )}
        <button
          type="button"
          aria-label="Put this aside"
          title="Put this aside"
          onClick={() => setAside(true)}
        >
          <Icon name="x" size={20} />
        </button>
      </nav>
      {list}
    </>
  );
}

/** A journey that plays: what happens next, in words; the hand; and nothing in the way of either. */
function Playing({ tour, now, all }: { tour: Tour; now: Now; all: () => void }) {
  const { journey: n, step, paused, cover } = now;
  const journey = n === null ? undefined : JOURNEYS[n];
  const steps = journey ? stepsOf(journey) : [];
  useEffect(() => {
    document.documentElement.dataset.tour = "";
    return () => void delete document.documentElement.dataset.tour;
  }, []);
  // What was written on the sheet is there until it has gone.
  const last = useRef(cover);
  if (cover) last.current = cover;
  const words = cover ?? last.current;
  return (
    <>
      {/* A touch on the app only stops the journey: it never does something by accident. */}
      <div className="demo-shield" onPointerDown={() => tour.pause()} aria-hidden />
      <div className="demo-hand" aria-hidden>
        <i />
      </div>
      <div className="demo-cover" data-on={cover ? "" : undefined} aria-hidden={!cover}>
        <Edge seed={6} height={44} fill="var(--peri)" />
        <div>
          <Boat scale={1.2} />
          {words?.n !== undefined && (
            <p className="from">
              {words.n + 1} of {JOURNEYS.length}
            </p>
          )}
          <h2>{words?.title}</h2>
          <p>{words?.says}</p>
        </div>
        <Edge seed={4} height={44} fill="var(--peri)" />
      </div>
      {journey && steps[step] && !cover && (
        <section className="demo-tour" data-paused={paused || undefined} aria-label="Journey">
          <div>
            <p role="status" key={step}>
              {steps[step].says}
            </p>
            <button
              type="button"
              aria-label={paused ? "Go on" : "Stop here"}
              onClick={() => (paused ? tour.goOn() : tour.pause())}
            >
              {paused ? <Play size={22} /> : <Pause size={22} />}
            </button>
          </div>
          <i style={{ transform: `scaleX(${(step + 1) / steps.length})` }} />
          {paused && (
            <>
              <small>
                {journey.name}, step {step + 1} of {steps.length}
              </small>
              <nav aria-label="This journey">
                <button type="button" onClick={() => tour.go(-1)}>
                  <Icon name="back" size={18} />
                  Step back
                </button>
                <button type="button" className="turned" onClick={() => tour.go(1)}>
                  Step on
                  <Icon name="back" size={18} />
                </button>
                <button type="button" onClick={() => tour.stop()}>
                  Try it here
                </button>
                <button type="button" onClick={all}>
                  All journeys
                </button>
              </nav>
            </>
          )}
        </section>
      )}
    </>
  );
}

function List({
  groups: all,
  at,
  begin,
  play,
  close,
}: {
  groups: Groups;
  at: number | null;
  begin: (n: number | null) => void;
  play: (n: number) => void;
  close: () => void;
}) {
  const groups = useMemo(() => {
    let n = 0;
    return all.map(([name, scenes]) => ({
      name,
      scenes: scenes.map((scene) => ({ ...scene, n: n++ })),
    }));
  }, [all]);
  const now = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The list alone: the sheet that it is in stays where it is.
    const [one, list] = [now.current, now.current?.closest(".demo-list")];
    if (one && list)
      list.scrollTop += one.getBoundingClientRect().top - list.getBoundingClientRect().top - 120;
  }, []);
  return (
    <Sheet title="The demo" close={close}>
      <div className="demo-list">
        <button type="button" className="demo-all" onClick={() => play(0)}>
          <Play size={22} />
          <span>
            <strong>Play every journey</strong>
            <small>
              All of Cascade, by itself, in about {minutes(JOURNEYS)} minutes. A touch stops it
            </small>
          </span>
        </button>
        <button type="button" onClick={() => begin(null)}>
          <strong>Just the app</strong>
          <small>From the beginning, to use as you like</small>
        </button>
        <section>
          <h3>Journeys</h3>
          {JOURNEYS.map((journey, n) => (
            <button key={journey.name} type="button" onClick={() => play(n)}>
              <strong>{journey.name}</strong>
              <small>
                {journey.says}, {minutes([journey])} min
              </small>
            </button>
          ))}
        </section>
        <h3 className="demo-single">Every screen by itself</h3>
        {groups.map(({ name, scenes }) => (
          <details key={name} open={scenes.some((s) => s.n === at)}>
            <summary>{name}</summary>
            {scenes.map((scene) => (
              <button
                key={scene.n}
                type="button"
                ref={scene.n === at ? now : undefined}
                aria-current={scene.n === at || undefined}
                onClick={() => begin(scene.n)}
              >
                <strong>{scene.name}</strong>
                {scene.says && <small>{scene.says}</small>}
              </button>
            ))}
          </details>
        ))}
      </div>
    </Sheet>
  );
}
