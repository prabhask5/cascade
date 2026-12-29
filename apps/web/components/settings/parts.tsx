// What the pages of Settings are made of.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Layer } from "@/lib/client/app";
import { note, recall } from "@/lib/client/device";
import { close, open, useApp, useView } from "@/lib/client/go";
import { EASE, move } from "@/lib/motion";
import { Icon } from "../paper";
import { Panel } from "../panel";
import { Switch } from "../switch";
import "./set.css";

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
  const mark = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!done) return;
    move(mark.current, [{ transform: "scale(0.6)" }, { transform: "none" }], { duration: 300 });
    const id = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div className="field">
      {name}
      <span>
        <code>{children}</code>
        <button
          type="button"
          ref={mark}
          aria-label={done ? "Copied" : `Copy: ${name}`}
          onClick={() =>
            void navigator.clipboard?.writeText(children).then(
              () => setDone(true),
              () => {},
            )
          }
        >
          <Icon name={done ? "check" : "copy"} size={21} width={2} />
        </button>
      </span>
    </div>
  );
}

// ── a list that only the server knows ──────────────────────────────────────
type What = "devices" | "tokens" | "passkeys";
const known = new Map<What, unknown[]>();
/** Another owner may sign in here. */
export const forgetLists = (): void => known.clear();

/**
 * What the server has, read as the page opens. What was read a moment ago is there at once; before
 * that there are blank sheets, as many as there were lines the last time.
 */
export function useServerList<T>(what: What, get: () => Promise<T[]>) {
  const [lines, setLines] = useState(() => known.get(what) as T[] | undefined);
  const [away, setAway] = useState(false);
  const reading = useRef(get);
  reading.current = get;
  const read = useRef(async () => {
    try {
      const found = await reading.current();
      known.set(what, found);
      note("lines", { ...recall<Record<string, number>>("lines", {}), [what]: found.length });
      setAway(false);
      setLines(found);
    } catch {
      setAway(true);
      setLines((was) => was ?? []);
    }
  }).current;
  useEffect(() => void read(), [read]);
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
        move(
          el,
          [{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: "none" }],
          { duration: 320, easing: EASE.calm, calm: [{}, {}] },
        );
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

// ── when ───────────────────────────────────────────────────────────────────
/** How long ago today, and before that the day. */
export function whenInWords(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  if (minutes < 24 * 60 && new Date(iso).toDateString() === now.toDateString())
    return minutes < 120 ? "an hour ago" : `${Math.floor(minutes / 60)} hours ago`;
  return dayInWords(iso, now);
}
/** "today", "yesterday", or the day: with its year once that is another. */
export function dayInWords(iso: string, today = new Date()): string {
  const at = new Date(iso);
  if (at.toDateString() === today.toDateString()) return "today";
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return "yesterday";
  return at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(at.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
