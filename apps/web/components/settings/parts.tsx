// What the pages of Settings are made of.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { App, Layer } from "@/lib/client/app";
import { copy, NOT_COPIED } from "@/lib/client/copy";
import { note, recall } from "@/lib/client/device";
import { close, open, useApp, useView } from "@/lib/client/go";
import { EASE, move } from "@/lib/motion";
import { Icon } from "../paper";
import { Panel } from "../panel";
import { Switch } from "../switch";
import "./set.css";
import "./pages.css";

const TABS = { browse: "Browse", listen: "Listen", saved: "Saved" } as const;

/** One page of it: the name of the page behind it leads back. */
export function SetPage({
  layer,
  title,
  className = "",
  children,
}: {
  layer: Layer;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const from = useView((v) => {
    const under = v.layers[v.layers.indexOf(layer) - 1];
    return under === "settings" ? "Settings" : under === "passcode" ? "Passcode" : TABS[v.tab];
  });
  return (
    <Panel layer={layer} name={title}>
      <div className={`page set ${className}`}>
        <div className="set-back">
          <button type="button" onClick={close}>
            <Icon name="back" size={22} width={2.1} />
            {from}
          </button>
        </div>
        {/* (Choosing a passcode has what it asks for as its title.) */}
        {layer !== "new-passcode" && <h1>{title}</h1>}
        {children}
      </div>
    </Panel>
  );
}

export const Row = ({
  name,
  about,
  to,
  children,
}: {
  name: string;
  about?: ReactNode;
  /** The page it opens. */
  to?: Layer;
  children?: ReactNode;
}) => {
  const app = useApp();
  const text = (
    <span>
      <strong>{name}</strong>
      {about && <small>{about}</small>}
    </span>
  );
  return to ? (
    <button type="button" className="row" onClick={() => open(app, to)}>
      {text}
      <Icon name="next" size={22} width={2} />
    </button>
  ) : (
    <div className="row">
      {text}
      {children}
    </div>
  );
};
export const SwitchRow = ({
  name,
  about,
  on,
  flip,
  disabled,
}: {
  name: string;
  about: ReactNode;
  on: boolean;
  flip: () => void;
  disabled?: boolean;
}) => (
  <Row name={name} about={about}>
    <Switch on={on} label={name} flip={flip} {...(disabled ? { disabled } : {})} />
  </Row>
);

/** Something to take along: a line with a key that copies it. */
export function Copies({ name, children }: { name: string; children: string }) {
  const [done, setDone] = useState(false);
  const [refused, setRefused] = useState(false);
  const mark = useRef<HTMLButtonElement>(null);
  const text = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!done) return;
    move(mark.current, [{ transform: "scale(0.6)" }, { transform: "none" }], { duration: 300 });
    const id = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div className="entry">
      {name}
      <span>
        <code ref={text}>{children}</code>
        <button
          type="button"
          ref={mark}
          aria-label={done ? "Copied" : `Copy: ${name}`}
          onClick={() =>
            void copy(children).then((is) => {
              setDone(is);
              setRefused(!is);
              // It is there to be copied by hand.
              if (!is && text.current) getSelection()?.selectAllChildren(text.current);
            })
          }
        >
          <Icon name={done ? "check" : "copy"} size={21} width={2} />
        </button>
      </span>
      {refused && <small role="status">{NOT_COPIED}</small>}
    </div>
  );
}

// ── a list that only the server knows ──────────────────────────────────────
type What = "devices" | "tokens" | "passkeys";
/** By the app that read them: whoever signs in after a sign-out reads them anew. */
const known = new WeakMap<App, Map<What, unknown[]>>();
/** The page behind has the same list, and says how many there are. */
const readers = new Set<(what: What) => void>();

/**
 * What the server has, read as the page opens. What was read a moment ago is there at once; before
 * that there are blank sheets, as many as there were lines the last time.
 */
export function useServerList<T>(what: What, get: () => Promise<T[]>) {
  const app = useApp();
  const [lines, setLines] = useState(() => known.get(app)?.get(what) as T[] | undefined);
  const [away, setAway] = useState(false);
  const reading = useRef(get);
  reading.current = get;
  const read = useRef(async () => {
    try {
      const found = await reading.current();
      known.set(app, (known.get(app) ?? new Map<What, unknown[]>()).set(what, found));
      note("lines", { ...recall<Record<string, number>>("lines", {}), [what]: found.length });
      setAway(false);
      setLines(found);
      for (const tell of readers) tell(what);
    } catch {
      setAway(true);
      setLines((was) => was ?? []);
    }
  }).current;
  useEffect(() => {
    const tell = (of: What) => of === what && setLines(known.get(app)?.get(what) as T[]);
    readers.add(tell);
    void read();
    return () => void readers.delete(tell);
  }, [read, app, what]);
  // Not reached, it is asked for again as soon as there is a signal.
  const signal = useView((view) => view.signal);
  const missed = useRef(false);
  missed.current = away;
  useEffect(() => {
    if (signal && missed.current) void read();
  }, [signal, read]);
  return { lines, read, away };
}

export function ServerList<T extends { id: string }>({
  what,
  label,
  lines,
  children,
}: {
  what: What;
  label: string;
  /** Nothing until they are known. */
  lines: T[] | undefined;
  children: (each: T) => ReactNode;
}) {
  const [first] = useState(lines);
  const many = recall<Record<string, number>>("lines", {})[what] ?? (what === "devices" ? 1 : 0);
  const list = useRef<HTMLUListElement>(null);
  // Those that stay move up into the place of one that went.
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const el of list.current?.querySelectorAll<HTMLElement>("[data-id]") ?? []) {
      const { id = "" } = el.dataset;
      const was = places.current.get(id);
      now.set(id, el.offsetTop);
      if (was !== undefined && was !== el.offsetTop)
        move(el, [{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: "none" }], {
          duration: 320,
          easing: EASE.calm,
          calm: [{}, {}],
        });
    }
    places.current = now;
  }, [lines]);
  return (
    <ul
      className="set-list"
      aria-label={label}
      aria-busy={!lines}
      data-came={(lines && !first) || undefined}
      ref={list}
    >
      {lines
        ? lines.map((each) => (
            <li key={each.id} data-id={each.id}>
              {children(each)}
            </li>
          ))
        : Array.from({ length: many }, (_, i) => (
            <li key={i} aria-hidden="true">
              <div className="row blank" />
            </li>
          ))}
    </ul>
  );
}
