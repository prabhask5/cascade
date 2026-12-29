// Sources and settings: how much of each, what is on, what this device holds, and the rest of
// what the app can be told.
import { GROUPS, megabytes, moveEdge, type Widths } from "@cascade/shared";
import type {
  ApiToken,
  Connection as Connected,
  Device,
  Export,
  OpmlResponse,
  Settings,
  Source,
} from "@cascade/shared/api";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { hop } from "@/lib/client/hop";
import { forgetDevice } from "@/lib/client/app";
import { deviceName, home, installed } from "@/lib/client/device";
import { place } from "@/lib/client/place";
import { open, useApp, useStore, useView } from "@/lib/client/go";
import { ask, forgetSession } from "@/lib/client/api";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { enterDemo } from "@/lib/client/demo-switch";
import { useLive } from "@/lib/client/live";
import { readLock, updateLock } from "@/lib/client/lock";
import { still } from "@/lib/motion";
import { Chips, Icon } from "./paper";
import { Panel, PanelHead } from "./panel";
import { PasscodePad, PasscodeSays } from "./pad";
import { Switch } from "./switch";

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
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(name: string, act: () => Promise<T>, said?: (got: T) => string | null) => {
      setBusy(name);
      try {
        const got = await act();
        void app.sync.kick();
        const text = said?.(got);
        if (text) app.say(text);
        return true;
      } catch (error) {
        app.say((error as Error).message);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [app],
  );
  return (
    <Panel layer="sources" name="Sources and settings">
      <div className="page">
        <PanelHead title="Sources" />
        <Parts />
        <div data-part="mix">
          <p className="under-head">Wider means more of it in Browse. Drag an edge.</p>
          <Mix />
        </div>
        <ul className="rows sources">
          {sources
            .filter((s) => !s.removed)
            .map((s) => (
              <SourceRow key={s.id} source={s} busy={busy} run={run} signal={signal} />
            ))}
        </ul>
        <AddFeed busy={busy === "add"} run={run} />
        <OnThisDevice />
        <Rest run={run} busy={busy} />
      </div>
    </Panel>
  );
}

// ── from part to part ──────────────────────────────────────────────────────
const PARTS = [
  ["mix", "Sources"],
  ["looks", "Looks"],
  ["list", "My list"],
  ["passcode", "Passcode and lock"],
  ["tokens", "API tokens"],
  ["connection", "Connection"],
  ["files", "In and out"],
  ["device", "This device"],
] as const;
type Part = (typeof PARTS)[number][0] | "here";
const names = (): readonly (readonly [Part, string])[] => [
  PARTS[0],
  ["here", `On this ${place()}`],
  ...PARTS.slice(1),
];
/** A long page: its parts by name, and the one that is being looked at. */
function Parts() {
  const [on, setOn] = useState<Part>("mix");
  const row = useRef<HTMLDivElement>(null);
  /** Where a touch on a name leads: until it is there, and while it stays there, that name is lit. */
  const going = useRef<{ to: number; until: number } | null>(null);
  const page = () => row.current?.closest(".page") as HTMLElement;
  const from = () =>
    (row.current?.offsetHeight ?? 0) +
    (parseFloat(getComputedStyle(row.current as Element).top) || 0);
  useEffect(() => {
    const el = page();
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | undefined;
    const see = () => {
      clearTimeout(late);
      frame = 0;
      const { to = -1, until = 0 } = going.current ?? {};
      if (performance.now() < until) return void (late = setTimeout(see, 200));
      if (Math.abs(el.scrollTop - to) < 4) return;
      going.current = null;
      const line = el.getBoundingClientRect().top + from() + 60;
      const parts = [...el.querySelectorAll<HTMLElement>("[data-part]")];
      const past = parts.filter((p) => p.getBoundingClientRect().top <= line);
      const end = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      const at = (end ? parts : past).at(-1);
      setOn((at?.dataset.part as Part | undefined) ?? "mix");
    };
    const moved = () => (frame ||= requestAnimationFrame(see));
    el.addEventListener("scroll", moved, { passive: true });
    return () => {
      clearTimeout(late);
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", moved);
    };
  }, []);
  // The name of the part is in sight too.
  useEffect(() => {
    const chips = row.current?.firstElementChild;
    const chip = chips?.querySelector<HTMLElement>(`[aria-pressed="true"]`);
    if (!chips || !chip) return;
    chips.scrollTo({
      left: chip.offsetLeft - (chips.clientWidth - chip.offsetWidth) / 2,
      behavior: still() ? "auto" : "smooth",
    });
  }, [on]);
  return (
    <div className="stick parts" ref={row}>
      <Chips
        label="Parts of this page"
        items={names()}
        on={on}
        pick={(id) => {
          const el = page();
          const part = el.querySelector(`[data-part="${id}"]`);
          if (!part) return;
          const line = el.getBoundingClientRect().top + from();
          const top = Math.min(
            id === "mix" ? 0 : el.scrollTop + part.getBoundingClientRect().top - line,
            el.scrollHeight - el.clientHeight,
          );
          going.current = { to: top, until: performance.now() + 700 };
          setOn(id);
          el.scrollTo({ top, behavior: still() ? "auto" : "smooth" });
        }}
      />
    </div>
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
    <li style={{ background: `var(--${colourOf(s.kind)})` }} data-more={more || undefined}>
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
        disabled={!signal && !app.backend.demo}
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
            <button
              type="button"
              className="act"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  `check-${s.id}`,
                  () => app.backend.call("POST", `/sources/${s.id}/check`),
                  () => "Checked",
                )
              }
            >
              {busy === `check-${s.id}` ? "Checking" : "Check now"}
            </button>
            {feed && (
              <Sure
                label="Take it away"
                sure="Take it away? What came stays."
                act={() => void run(s.id, () => app.backend.call("DELETE", `/sources/${s.id}`))}
              />
            )}
          </div>
        </div>
      )}
    </li>
  );
}
function Sure({ label, sure, act }: { label: string; sure: string; act: () => void }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const id = setTimeout(() => setAsked(false), 5000);
    return () => clearTimeout(id);
  }, [asked]);
  return (
    <button
      type="button"
      className="act warn"
      onClick={() => {
        if (!asked) return setAsked(true);
        setAsked(false);
        act();
      }}
    >
      {asked ? sure : label}
    </button>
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
      <button type="submit" className="act" disabled={busy}>
        {busy ? "Looking" : "Add"}
      </button>
    </form>
  );
}

// ── what this device holds ─────────────────────────────────────────────────
function OnThisDevice() {
  const app = useApp();
  const items = useStore((s) => s.items);
  const texts = useStore((s) => s.texts);
  const listens = useStore((s) => s.listens);
  const { all, lasting } = useLive(app.shelf.live, (s) => s);
  const [stories, setStories] = useState<number | null>(null);
  const audio = app.shelf.bytes();
  const count = [...items.values()].filter((i) => texts.has(i.id)).length;
  const held = [...all.values()].filter((d) => d.step === "here");
  const heard = held.filter((d) => listens.get(d.number)?.heard);
  useEffect(() => {
    if (app.backend.demo) return setStories(count * 3.2e6);
    void navigator.storage
      ?.estimate?.()
      .then(({ usage }) => setStories(Math.max(0, (usage ?? 0) - audio)));
  }, [app, audio, count]);
  const whole = (stories ?? 0) + audio;
  return (
    <section className="holds" data-part="here">
      <div>
        <strong>On this {place()}</strong>
        <strong>{stories === null ? "" : megabytes(whole)}</strong>
      </div>
      <div className="holds-bar" aria-hidden>
        <span style={{ flex: Math.max(1, stories ?? 1), background: "var(--peri)" }} />
        <span style={{ flex: Math.max(whole * 0.01, audio), background: "var(--but)" }} />
      </div>
      <div>
        <span>
          {count} {count === 1 ? "story" : "stories"}
        </span>
        <span>
          {held.length} {held.length === 1 ? "episode" : "episodes"}
        </span>
      </div>
      <div className="holds-do">
        <button
          type="button"
          className="act"
          onClick={() => {
            app.shelf.carryOn();
            void app.sync.kick().then((ok) => {
              app.keepArt();
              app.say(
                ok
                  ? `${app.store.snapshot.texts.size} stories are here for the ride`
                  : "No signal. What is here is here.",
              );
            });
          }}
        >
          Fetch now for a ride
        </button>
        {heard.length > 0 && (
          <button
            type="button"
            className="act"
            onClick={() => heard.forEach((d) => app.shelf.drop(d.number))}
          >
            Clear {heard.length} heard
          </button>
        )}
      </div>
      {lasting === false && (
        <p>
          This browser may clear what is kept here when it runs out of room.{" "}
          {installed() ? "" : "Add Cascade to the Home Screen, and it is asked to keep it."}
        </p>
      )}
    </section>
  );
}

// ── everything else ────────────────────────────────────────────────────────
const THEMES = [
  ["system", "As the phone"],
  ["day", "Day"],
  ["night", "Night"],
] as const;
function Group({ title, id, children }: { title: string; id?: Part; children: ReactNode }) {
  return (
    <section className="group" data-part={id}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function download(name: string, text: string, type: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
function File({
  label,
  accept,
  take,
  busy,
}: {
  label: string;
  accept: string;
  take: (text: string) => void;
  busy: boolean;
}) {
  return (
    <label className="act file" aria-disabled={busy || undefined}>
      {busy ? "Working" : label}
      <input
        type="file"
        accept={accept}
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void file.text().then(take);
        }}
      />
    </label>
  );
}

function Rest({ run, busy }: { run: Run; busy: string | null }) {
  const app = useApp();
  const settings = useStore((s) => s.settings);
  const set = (changes: Partial<Settings>) => app.settings(changes);
  const [numbers, setNumbers] = useState("");
  const { call } = app.backend;
  return (
    <>
      <Group title="Looks" id="looks">
        <div className="segments three" role="group" aria-label="Day or night">
          {THEMES.map(([id, text]) => (
            <button
              key={id}
              type="button"
              aria-pressed={settings.theme === id}
              onClick={() => set({ theme: id })}
            >
              {text}
            </button>
          ))}
        </div>
      </Group>
      <Group title="My list of episodes" id="list">
        <form
          className="line"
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
                call<{ added: number; unknown: number[] }>("POST", "/episodes/list", {
                  numbers: list,
                }),
              ({ added, unknown }) =>
                `${added} on My list${unknown.length ? `. Not in the archive: ${unknown.slice(0, 5).join(", ")}` : ""}`,
            ).then((ok) => ok && setNumbers(""));
          }}
        >
          <input
            type="text"
            aria-label="Episode numbers"
            placeholder="Numbers: 550, 513, 355"
            value={numbers}
            onChange={(e) => setNumbers(e.target.value)}
          />
          <button type="submit" className="act" disabled={busy !== null}>
            Add
          </button>
        </form>
      </Group>
      <Passcode />
      <LockChoice />
      <Devices run={run} />
      <Tokens run={run} />
      <Connection />
      <Group title="In and out" id="files">
        <p>Your feeds as OPML, and everything you did as one file.</p>
        <div className="buttons">
          <File
            label="Bring in feeds"
            accept=".opml,.xml,text/xml"
            busy={busy === "opml"}
            take={(opml) =>
              void run(
                "opml",
                () => call<OpmlResponse>("POST", "/sources/opml", { opml }),
                (r) =>
                  `${r.added} added${r.already ? `, ${r.already} were here` : ""}${r.failed.length ? `, ${r.failed.length} not found` : ""}`,
              )
            }
          />
          <button
            type="button"
            className="act"
            onClick={() =>
              void run(
                "opml-out",
                () => call<string>("GET", "/sources/opml"),
                (text) => {
                  download("cascade-feeds.opml", text, "text/x-opml");
                  return null;
                },
              )
            }
          >
            Take out feeds
          </button>
          <button
            type="button"
            className="act"
            onClick={() =>
              void run(
                "export",
                () => call<Export>("GET", "/export"),
                (all) => {
                  download(
                    `cascade-${all.exported_at.slice(0, 10)}.json`,
                    JSON.stringify(all),
                    "application/json",
                  );
                  return null;
                },
              )
            }
          >
            Take out everything
          </button>
          <File
            label="Bring it back"
            accept=".json,application/json"
            busy={busy === "import"}
            take={(text) =>
              void run(
                "import",
                async () => {
                  let all: unknown;
                  try {
                    all = JSON.parse(text);
                  } catch {
                    throw new Error("That is not a file from here.");
                  }
                  return call<{ items: number; listens: number; sources: number }>(
                    "POST",
                    "/import",
                    all,
                  );
                },
                (r) =>
                  `${r.items} stories, ${r.listens} episodes and ${r.sources} feeds brought back`,
              )
            }
          />
        </div>
      </Group>
      <Server run={run} busy={busy} />
      {!app.backend.demo && (
        <Group title="Demo mode">
          <p>
            The app with made-up things, to show it to somebody or to look at every screen of it.
            Yours stay out of it, and Exit brings you back.
          </p>
          <div className="buttons">
            <button type="button" className="act" onClick={() => void enterDemo()}>
              Open the demo
            </button>
          </div>
        </Group>
      )}
      <Group title="This device" id="device">
        <div className="buttons">
          <Sure
            label="Sign out"
            sure="Sign out? What is kept here goes."
            act={() => void app.signOut()}
          />
          <Sure
            label="Sign out everywhere"
            sure="Every device? Each asks for the passcode again."
            act={() =>
              void run("everywhere", async () => {
                await call("POST", "/auth/logout-everywhere");
                app.stop();
                app.store.close();
                await forgetDevice();
                hop(home("signin"));
              })
            }
          />
        </div>
        <p className="about">
          Cascade. Wikipedia texts are CC BY-SA 4.0, SCP texts CC BY-SA 3.0; each names its author.
          Episodes are for your own listening.
        </p>
      </Group>
    </>
  );
}

function Server({ run, busy }: { run: Run; busy: string | null }) {
  const { backend } = useApp();
  const [held, setHeld] = useState<{
    episodes: { number: number; bytes: number }[];
    pictures_bytes: number;
    library_bytes: number;
  } | null>(null);
  const look = useCallback(
    () => void backend.call<NonNullable<typeof held>>("GET", "/storage").then(setHeld, () => {}),
    [backend],
  );
  useEffect(look, [look]);
  if (!held) return null;
  const bytes = held.episodes.reduce((sum, e) => sum + e.bytes, 0);
  return (
    <Group title="On the server">
      <p>
        {held.episodes.length} {held.episodes.length === 1 ? "episode" : "episodes"},{" "}
        {megabytes(bytes)}. Pictures, {megabytes(held.pictures_bytes)}. The SCP library,{" "}
        {megabytes(held.library_bytes)}. An episode goes two weeks after it was fetched.
      </p>
      {held.episodes.length > 0 && (
        <div className="buttons">
          <button
            type="button"
            className="act"
            disabled={busy !== null}
            onClick={() =>
              void run(
                "storage",
                () => backend.call("DELETE", "/storage"),
                () => "Episodes cleared from the server",
              ).then(look)
            }
          >
            Clear its episodes
          </button>
        </div>
      )}
    </Group>
  );
}

function Devices({ run }: { run: Run }) {
  const { backend } = useApp();
  const [list, setList] = useState<Device[]>([]);
  const look = useCallback(
    () =>
      void backend.call<{ devices: Device[] }>("GET", "/devices").then(
        (r) => setList(r.devices),
        () => {},
      ),
    [backend],
  );
  useEffect(look, [look]);
  if (!list.length) return null;
  return (
    <Group title="Signed in">
      <ul className="lines">
        {list.map((d) => (
          <li key={d.id}>
            <span>
              <strong>{d.name}</strong>
              <small>
                {d.current
                  ? "This one"
                  : `Last here ${new Date(d.last_seen_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
              </small>
            </span>
            {!d.current && (
              <Sure
                label="Sign out"
                sure="Sure?"
                act={() =>
                  void run("device", () => backend.call("DELETE", `/devices/${d.id}`)).then(look)
                }
              />
            )}
          </li>
        ))}
      </ul>
    </Group>
  );
}

function Tokens({ run }: { run: Run }) {
  const { backend, say } = useApp();
  const [list, setList] = useState<ApiToken[]>([]);
  const [name, setName] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const look = useCallback(
    () =>
      void backend.call<{ tokens: ApiToken[] }>("GET", "/tokens").then(
        (r) => setList(r.tokens),
        () => {},
      ),
    [backend],
  );
  useEffect(look, [look]);
  void say;
  return (
    <Group title="API tokens" id="tokens">
      <p>
        For Shortcuts, scripts and other clients. The API is described at{" "}
        <a className="alone" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
          /api/v1/openapi.json
        </a>
        .
      </p>
      <ul className="lines">
        {list.map((t) => (
          <li key={t.id}>
            <span>
              <strong>{t.name}</strong>
              <small>
                Ends in {t.hint}
                {t.last_used_at
                  ? `, used ${new Date(t.last_used_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
                  : ", not used yet"}
              </small>
            </span>
            <Sure
              label="Revoke"
              sure="Sure?"
              act={() =>
                void run("token", () => backend.call("DELETE", `/tokens/${t.id}`)).then(look)
              }
            />
          </li>
        ))}
      </ul>
      {made && (
        <p className="made" role="status">
          Copy it now. It is not shown again.<code>{made}</code>
        </p>
      )}
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void run(
            "token",
            () => backend.call<{ token: string }>("POST", "/tokens", { name: name.trim() }),
            ({ token }) => {
              setMade(token);
              setName("");
              look();
              return null;
            },
          );
        }}
      >
        <input
          type="text"
          aria-label="Name of the token"
          placeholder="What it is for"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="act">
          Make one
        </button>
      </form>
    </Group>
  );
}

const ASKS = {
  current: "Your passcode now",
  new: "The new one, 6 to 12 digits",
  again: "The new one again",
} as const;
function Passcode() {
  const app = useApp();
  const [step, setStep] = useState<"no" | keyof typeof ASKS>("no");
  const [typed, setTyped] = useState({ current: "", next: "" });
  const [passcode, setPasscode] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [busy, setBusy] = useState(false);
  const go = (to: typeof step, said: string | null = null) => {
    setPasscode("");
    setTrouble(said);
    if (said) setWrong((n) => n + 1);
    setStep(to);
  };
  // All of the pad is in sight, and not under the bar.
  const asking = step !== "no";
  const pad = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking)
      pad.current?.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
  }, [asking]);
  if (step === "no")
    return (
      <Group title="Passcode" id="passcode">
        <div className="buttons">
          <button type="button" className="act" onClick={() => go("current")}>
            Change the passcode
          </button>
        </div>
      </Group>
    );
  const send = async (value: string) => {
    if (busy) return;
    if (step === "current") {
      setTyped({ current: value, next: "" });
      return go("new");
    }
    if (step === "new") {
      setTyped((t) => ({ ...t, next: value }));
      return go("again");
    }
    if (value !== typed.next) return go("new", "Those didn’t match. Enter the new passcode again.");
    setBusy(true);
    try {
      await app.backend.call("POST", "/auth/passcode/change", {
        current: typed.current,
        passcode: value,
        confirm: value,
      });
      await keepPasscode(value);
      go("no");
      app.say("The passcode is changed. Other devices ask for it again.");
    } catch (error) {
      go("current", (error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group title="Passcode" id="passcode">
      <PasscodeSays trouble={trouble}>{ASKS[step]}</PasscodeSays>
      <div ref={pad}>
        <PasscodePad
          label={ASKS[step]}
          value={passcode}
          change={(value) => {
            setPasscode(value);
            setTrouble(null);
          }}
          send={(value) => void send(value)}
          busy={busy}
          wrong={wrong}
        />
      </div>
      <div className="buttons">
        <button
          type="button"
          className="act"
          disabled={passcode.length < 6 || busy}
          onClick={() => void send(passcode)}
        >
          {step === "again" ? "Change the passcode" : "Continue"}
        </button>
        <button type="button" className="act" disabled={busy} onClick={() => go("no")}>
          Leave it as it is
        </button>
      </div>
    </Group>
  );
}

// ── the lock ───────────────────────────────────────────────────────────────
const AFTER = [
  [0, "At once"],
  [60, "1 min"],
  [300, "5 min"],
  [3600, "1 hour"],
] as const;
function LockChoice() {
  const app = useApp();
  const after = useStore((s) => s.settings.lock_after_s ?? null);
  const [kept, setKept] = useState(() => readLock() !== null);
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);
  const set = (lock_after_s: Settings["lock_after_s"]) => {
    updateLock({ after: lock_after_s });
    app.settings({ lock_after_s });
  };
  const send = async (value: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await ask("POST", "/auth/passcode", {
        passcode: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      forgetSession();
      if (!(await keepPasscode(value)))
        throw new Error("This browser keeps nothing, so it cannot lock.");
      updateLock({ after });
      setKept(true);
    } catch (error) {
      setTrouble((error as Error).message);
      setWrong((n) => n + 1);
    }
    setPasscode("");
    setBusy(false);
  };
  return (
    <Group title="Lock">
      <div className="lock-choice">
        <div className="switch-line">
          <span>
            Ask for the passcode when Cascade was out of sight for a while. It opens with no signal
            too.
          </span>
          <Switch
            on={after !== null}
            label="Lock Cascade"
            flip={() => set(after === null ? 300 : null)}
          />
        </div>
        {after !== null && (
          <div className="segments three" role="group" aria-label="Lock after">
            {AFTER.map(([seconds, text]) => (
              <button
                key={seconds}
                type="button"
                aria-pressed={after === seconds}
                onClick={() => set(seconds)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        {after !== null && !kept && (
          <>
            <PasscodeSays trouble={trouble}>
              Enter your passcode once, so that this device can check it by itself.
            </PasscodeSays>
            <PasscodePad
              label="Your passcode"
              value={passcode}
              change={(value) => (setPasscode(value), setTrouble(null))}
              send={(value) => void send(value)}
              sender="Lock"
              busy={busy}
              wrong={wrong}
            />
          </>
        )}
      </div>
    </Group>
  );
}

// ── the connection ─────────────────────────────────────────────────────────
/** Whether it is well, and the way to where it is watched. */
function Connection() {
  const app = useApp();
  const signal = useView((v) => v.signal);
  const [now, setNow] = useState<Connected | null>(null);
  useEffect(
    () => void app.backend.call<Connected>("GET", "/setup/connection").then(setNow, () => {}),
    [app],
  );
  const behind = now?.reachable && (now.schema_version ?? 0) < now.latest_version;
  return (
    <Group title="Connection" id="connection">
      <button type="button" className="onward" onClick={() => open(app, "connection")}>
        <span>
          <strong>
            {!signal
              ? "The server is not reached"
              : !now
                ? "Asking the server"
                : !now.reachable
                  ? "Supabase does not answer"
                  : behind
                    ? "The tables are behind"
                    : "All is well"}
          </strong>
          <small>What goes over it, how long it takes, and what went wrong</small>
        </span>
        <Icon name="back" size={24} width={2.1} />
      </button>
    </Group>
  );
}
