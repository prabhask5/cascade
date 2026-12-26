// What lies over the demo: the notice that says so, the guide through every scene, and their list.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exitDemo } from "@/lib/client/demo-switch";
import type { Scene, SCENES } from "./demo-scenes";
import { Sheet } from "./menu";
import { Icon, Pause, Play } from "./paper";

type Groups = typeof SCENES;

export function Guide({
  groups,
  all,
  at,
  scene,
  show,
  aside,
  setAside,
  begin,
  go,
  play,
  stop,
}: {
  groups: Groups;
  all: readonly Scene[];
  at: number | null;
  scene: Scene | null;
  /** They play one after the other. */
  show: boolean;
  aside: boolean;
  setAside: (aside: boolean) => void;
  begin: (n: number | null) => void;
  go: (by: number) => void;
  /** Begins the show, or goes on with it. */
  play: (from: number) => void;
  stop: () => void;
}) {
  const [listed, setListed] = useState(false);
  const shut = useCallback(() => setListed(false), []);
  if (aside)
    return (
      <button type="button" className="demo-tab" onClick={() => setAside(false)}>
        Demo
      </button>
    );
  if (show && scene)
    return (
      <div className="demo-notice" data-show>
        <span>
          <strong>{(at as number) + 1}</strong>
          {scene.name}
        </span>
        <button type="button" aria-label="Stop here" onClick={stop}>
          <Pause size={20} />
        </button>
        <button type="button" aria-label="The next one" className="turned" onClick={() => go(1)}>
          <Icon name="back" size={20} />
        </button>
        <i style={{ transform: `scaleX(${((at as number) + 1) / all.length})` }} />
      </div>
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
      <nav
        className="demo-guide"
        aria-label="Every screen and movement"
        data-on={scene ? "" : undefined}
      >
        <button
          type="button"
          aria-label="Every screen"
          title="Every screen"
          onClick={() => setListed(true)}
        >
          <Icon name="list" size={20} />
        </button>
        <button
          type="button"
          aria-label={scene ? "Play on from here" : "Play everything"}
          title={scene ? "Play on from here" : "Play everything"}
          disabled={!all.length}
          onClick={() => play(at ?? 0)}
        >
          <Play size={20} />
        </button>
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
      {listed && (
        <List
          groups={groups}
          at={at}
          begin={(n) => {
            shut();
            begin(n);
          }}
          play={() => {
            shut();
            play(0);
          }}
          close={shut}
        />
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
  play: () => void;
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
  useEffect(() => void now.current?.scrollIntoView({ block: "center" }), []);
  return (
    <Sheet title="Every screen and movement" close={close}>
      <div className="demo-list">
        <button type="button" className="demo-all" onClick={play}>
          <Play size={22} />
          <span>
            <strong>Play everything</strong>
            <small>By itself, about 11 minutes. Touch the app to stop it</small>
          </span>
        </button>
        <button type="button" onClick={() => begin(null)}>
          <strong>Just the app</strong>
          <small>From the beginning, to use as you like</small>
        </button>
        {groups.map(({ name, scenes }) => (
          <section key={name}>
            <h3>{name}</h3>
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
          </section>
        ))}
      </div>
    </Sheet>
  );
}
