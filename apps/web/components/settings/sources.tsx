// The sources: how much of each, and what is on.
import { GROUPS, moveEdge, type Widths } from "@cascade/shared";
import type { Source } from "@cascade/shared/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp, useStore, useView } from "@/lib/client/go";
import { Icon } from "../paper";
import { Switch } from "../switch";
import { useWaits, WaitKey } from "../waits";
import { SetPage } from "./parts";

const NAMES = { wiki: "Wikipedia", scp: "SCP", tale: "Tales", feed: "Feeds" } as const;
const PAPER = { wiki: "peri", scp: "rose", tale: "lil", feed: "pis" } as const;
const colourOf = (kind: Source["kind"]) =>
  kind.startsWith("wiki")
    ? "peri"
    : kind === "scp-page"
      ? "rose"
      : kind.startsWith("scp")
        ? "lil"
        : "pis";

export function Sources() {
  const app = useApp();
  const sources = useStore((s) => s.sources);
  const signal = useView((v) => v.signal);
  const [busy, wait] = useWaits();
  const run = useCallback(
    async <T,>(name: string, act: () => Promise<T>, said?: (got: T) => string | null) => {
      app.mine++;
      try {
        const got = await wait(name, async () => {
          const answer = await act();
          await app.sync.kick();
          return answer;
        });
        const text = said?.(got);
        if (text) app.say(text);
        return true;
      } catch (error) {
        app.say((error as Error).message);
        return false;
      } finally {
        app.mine--;
      }
    },
    [app, wait],
  );
  return (
    <SetPage layer="sources" title="Sources">
      <p className="say">Wider means more of it in Browse. Drag an edge.</p>
      <Mix />
      <ul className="rows sources">
        {sources
          .filter((s) => !s.removed)
          .map((s) => (
            <SourceRow key={s.id} source={s} busy={busy} run={run} signal={signal} />
          ))}
      </ul>
      <AddFeed busy={busy === "add"} run={run} />
      <MyList busy={busy === "list"} run={run} />
    </SetPage>
  );
}

type Run = <T>(
  name: string,
  act: () => Promise<T>,
  said?: (got: T) => string | null,
) => Promise<boolean>;

// ── how much of each ───────────────────────────────────────────────────────
function Mix() {
  const app = useApp();
  const kept = useStore((s) => s.settings.widths);
  const [now, setNow] = useState<Widths | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; edge: number; widths: Widths } | null>(null);
  const widths = now ?? kept;
  const settle = (w: Widths) => {
    app.settings({ widths: w });
    setNow(null);
  };
  return (
    <div className="mix" ref={box} role="group" aria-label="How much of each">
      {GROUPS.map((g, i) => (
        <div
          key={g}
          style={{ flex: `${Math.max(widths[g], 0.01)} 1 0`, background: `var(--${PAPER[g]})` }}
          data-thin={widths[g] < 13 || undefined}
        >
          <span>{NAMES[g]}</span>
          {/* On a sliver it would lie over its neighbours. */}
          {widths[g] > 5 && <strong>{widths[g]}%</strong>}
          {i < GROUPS.length - 1 && (
            <span
              className="mix-edge"
              role="slider"
              tabIndex={0}
              aria-label={`Between ${NAMES[g]} and ${NAMES[GROUPS[i + 1] as keyof typeof NAMES]}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={widths[g]}
              aria-valuetext={`${NAMES[g]} ${widths[g]} percent`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                from.current = { x: e.clientX, edge: i, widths };
              }}
              onPointerMove={(e) => {
                const f = from.current;
                if (f && box.current)
                  setNow(
                    moveEdge(f.widths, f.edge, ((e.clientX - f.x) / box.current.clientWidth) * 100),
                  );
              }}
              onPointerUp={() => {
                from.current = null;
                if (now) settle(now);
              }}
              onPointerCancel={() => {
                from.current = null;
                setNow(null);
              }}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -2, ArrowRight: 2, ArrowDown: -2, ArrowUp: 2 }[e.key];
                if (!by) return;
                e.preventDefault();
                settle(moveEdge(widths, i, by));
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ── the sources ────────────────────────────────────────────────────────────
const ago = (at: string | null): string => {
  if (!at) return "Not checked yet";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
  return m < 1
    ? "Checked just now"
    : m < 60
      ? `Checked ${m} min ago`
      : m < 1440
        ? `Checked ${Math.round(m / 60)} h ago`
        : `Checked ${Math.round(m / 1440)} days ago`;
};
function SourceRow({
  source: s,
  busy,
  run,
  signal,
}: {
  source: Source;
  busy: string | null;
  run: Run;
  signal: boolean;
}) {
  const app = useApp();
  const [more, setMore] = useState(false);
  const [on, setOn] = useState(s.enabled);
  useEffect(() => setOn(s.enabled), [s.enabled]);
  const feed = s.kind === "feed";
  return (
    <li
      style={{ background: `var(--${colourOf(s.kind)})` }}
      data-source={s.id}
      data-more={more || undefined}
    >
      <button
        type="button"
        className="row-open"
        aria-expanded={more}
        disabled={!feed && !s.last_error}
        onClick={() => setMore((m) => !m)}
      >
        <strong>{s.title}</strong>
        <span>
          {s.last_error
            ? "Not answering. What came is still here."
            : (s.subtitle ?? ago(s.last_checked_at))}
        </span>
      </button>
      <Switch
        on={on}
        label={s.title}
        disabled={!signal}
        flip={() => {
          setOn(!on);
          void run(s.id, () =>
            app.backend.call("PATCH", `/sources/${s.id}`, { enabled: !on }),
          ).then((ok) => !ok && setOn(on));
        }}
      />
      {more && (
        <div className="row-more">
          {s.last_error && <p>{s.last_error}</p>}
          <p>
            {ago(s.last_checked_at)}
            {s.address ? <>. {s.address}</> : null}
          </p>
          <div>
            <WaitKey
              className="act"
              waits={busy === `check-${s.id}`}
              doing="Checking"
              disabled={busy !== null && busy !== `check-${s.id}`}
              onClick={() =>
                void run(
                  `check-${s.id}`,
                  () => app.backend.call("POST", `/sources/${s.id}/check`),
                  () => "Checked",
                )
              }
            >
              Check now
            </WaitKey>
            {feed && (
              <WaitKey
                className="act warn"
                waits={busy === `gone-${s.id}`}
                doing="Taking it away"
                onClick={async () => {
                  const isSure = await app.ask({
                    question: `Take away ${s.title}?`,
                    about: "No new stories come from it. What came stays.",
                    verb: "Take it away",
                  });
                  if (isSure)
                    void run(`gone-${s.id}`, () => app.backend.call("DELETE", `/sources/${s.id}`));
                }}
              >
                Take it away
              </WaitKey>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
function AddFeed({ busy, run }: { busy: boolean; run: Run }) {
  const app = useApp();
  const [asking, setAsking] = useState(false);
  const [address, setAddress] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (asking) input.current?.focus();
  }, [asking]);
  if (!asking)
    return (
      <button type="button" className="add" onClick={() => setAsking(true)}>
        <Icon name="plus" />
        Add a feed or a website
      </button>
    );
  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault();
        if (address.trim().length < 3) return;
        void run(
          "add",
          () => app.backend.call<Source>("POST", "/sources", { address: address.trim() }),
          (s) => `Added ${s.title}`,
        ).then((ok) => {
          if (!ok) return;
          setAddress("");
          setAsking(false);
        });
      }}
    >
      <input
        ref={input}
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        aria-label="Address of a feed or a website"
        placeholder="example.com"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          setAsking(false);
        }}
      />
      <WaitKey type="submit" className="act" waits={busy} doing="Looking">
        Add
      </WaitKey>
    </form>
  );
}

/** Episodes by their numbers, as a friend writes them down. */
function MyList({ busy, run }: { busy: boolean; run: Run }) {
  const app = useApp();
  const [numbers, setNumbers] = useState("");
  return (
    <form
      className="my-list"
      onSubmit={(e) => {
        e.preventDefault();
        const list = [
          ...new Set(
            numbers
              .match(/\d+/g)
              ?.map(Number)
              .filter((n) => n > 0 && n < 100_000) ?? [],
          ),
        ];
        if (!list.length) return;
        void run(
          "list",
          () =>
            app.backend.call<{ added: number; unknown: number[] }>("POST", "/episodes/list", {
              numbers: list,
            }),
          ({ added, unknown }) =>
            `${added} on My list${unknown.length ? `. Not in the archive: ${unknown.slice(0, 5).join(", ")}` : ""}`,
        ).then((ok) => ok && setNumbers(""));
      }}
    >
      <h2>My list of episodes</h2>
      <label className="entry">
        Their numbers
        <span>
          <input
            type="text"
            placeholder="550, 513, 355"
            value={numbers}
            onChange={(e) => setNumbers(e.target.value)}
          />
        </span>
      </label>
      <WaitKey type="submit" className="key" waits={busy} doing="Looking them up">
        Put them on My list
      </WaitKey>
    </form>
  );
}
