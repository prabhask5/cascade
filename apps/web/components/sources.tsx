// Sources and settings: how much of each, what is on, what this device holds, and the rest of
// what the app can be told.
import { GROUPS, megabytes, moveEdge, type Widths } from "@cascade/shared";
import type {
  ApiToken,
  ConnectResponse,
  Connection as Connected,
  Device,
  Export,
  MigrateResponse,
  OpmlResponse,
  Settings,
  Source,
} from "@cascade/shared/api";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { forgetDevice } from "@/lib/client/app";
import { deviceName, installed } from "@/lib/client/device";
import { close, useApp, useStore, useView } from "@/lib/client/go";
import { ask, forgetSession } from "@/lib/client/api";
import { keepPin } from "@/lib/client/keep-pin";
import { useLive } from "@/lib/client/live";
import { readLock, updateLock } from "@/lib/client/lock";
import { createPasskey, passkeyAvailable } from "@/lib/client/passkey";
import { still } from "@/lib/motion";
import { Icon, Round } from "./paper";
import { Manual } from "./manual";
import { usePanel } from "./panel";
import { PinPad, PinSays } from "./pin-pad";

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
  const panel = usePanel("sources");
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
    <div
      className="panel"
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label="Sources and settings"
    >
      <div className="page">
        <header className="head">
          <h1>Sources</h1>
          <div className="head-buttons">
            <Round label="Close" bg="var(--sheet)" onClick={close}>
              <Icon name="x" />
            </Round>
          </div>
        </header>
        <p className="under-head">Wider means more of it in Browse. Drag an edge.</p>
        <Mix />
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
          <strong>{widths[g]}%</strong>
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
function Switch({
  on,
  label,
  flip,
  disabled,
}: {
  on: boolean;
  label: string;
  flip: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={flip}
      disabled={disabled}
    >
      <span>
        <i />
      </span>
    </button>
  );
}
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
    <section className="holds">
      <div>
        <strong>On this phone</strong>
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
              void app.keepArt();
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
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="group">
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
      <Group title="Looks">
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
      <Group title="My list of episodes">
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
      <Group title="In and out">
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
      <Devices run={run} />
      <Tokens run={run} />
      <Pin />
      {!app.backend.demo && <LockChoice />}
      {!app.backend.demo && <Connection run={run} busy={busy} />}
      <Group title="This device">
        <div className="buttons">
          <Sure
            label="Sign out"
            sure="Sign out? What is kept here goes."
            act={() => void app.signOut()}
          />
          <Sure
            label="Sign out everywhere"
            sure="Every device? Each asks for the PIN again."
            act={() =>
              void run("everywhere", async () => {
                await call("POST", "/auth/logout-everywhere");
                app.stop();
                app.store.close();
                await forgetDevice();
                location.assign("/signin");
              })
            }
          />
        </div>
        <p className="about">
          Cascade Reader. Wikipedia texts are CC BY-SA 4.0, SCP texts CC BY-SA 3.0; each names its
          author. Episodes are for your own listening.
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
    <Group title="API tokens">
      <p>
        For Shortcuts, scripts and other clients. The API is described at{" "}
        <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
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
  current: "Your PIN now",
  new: "The new one, 6 to 12 digits",
  again: "The new one again",
} as const;
function Pin() {
  const app = useApp();
  const [step, setStep] = useState<"no" | keyof typeof ASKS>("no");
  const [typed, setTyped] = useState({ current: "", next: "" });
  const [pin, setPin] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [busy, setBusy] = useState(false);
  const go = (to: typeof step, said: string | null = null) => {
    setPin("");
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
      <Group title="PIN">
        <div className="buttons">
          <button type="button" className="act" onClick={() => go("current")}>
            Change the PIN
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
    if (value !== typed.next) return go("new", "Those didn’t match. Enter the new PIN again.");
    setBusy(true);
    try {
      await app.backend.call("POST", "/auth/pin/change", {
        current: typed.current,
        pin: value,
        confirm: value,
      });
      await keepPin(value);
      go("no");
      app.say("The PIN is changed. Other devices ask for it again.");
    } catch (error) {
      go("current", (error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group title="PIN">
      <PinSays trouble={trouble}>{ASKS[step]}</PinSays>
      <div ref={pad}>
        <PinPad
          label={ASKS[step]}
          value={pin}
          change={(value) => {
            setPin(value);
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
          disabled={pin.length < 6 || busy}
          onClick={() => void send(pin)}
        >
          {step === "again" ? "Change the PIN" : "Continue"}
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
  const [face, setFace] = useState(() => readLock()?.passkey ?? null);
  const [able, setAble] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);
  useEffect(() => void passkeyAvailable().then(setAble), []);
  const set = (lock_after_s: Settings["lock_after_s"]) => {
    updateLock({ after: lock_after_s });
    app.settings({ lock_after_s });
  };
  const send = async (value: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await ask("POST", "/auth/pin", {
        pin: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      forgetSession();
      if (!(await keepPin(value)))
        throw new Error("This browser keeps nothing, so it cannot lock.");
      updateLock({ after });
      setKept(true);
    } catch (error) {
      setTrouble((error as Error).message);
      setWrong((n) => n + 1);
    }
    setPin("");
    setBusy(false);
  };
  return (
    <Group title="Lock">
      <div className="lock-choice">
        <div className="switch-line">
          <span>
            Ask for the PIN when Cascade was out of sight for a while. It opens with no signal too.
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
            <PinSays trouble={trouble}>
              Enter your PIN once, so that this device can check it by itself.
            </PinSays>
            <PinPad
              label="Your PIN"
              value={pin}
              change={(value) => (setPin(value), setTrouble(null))}
              send={(value) => void send(value)}
              sender="Lock"
              busy={busy}
              wrong={wrong}
            />
          </>
        )}
        {after !== null && kept && able && (
          <div className="switch-line">
            <span>Open it with Face ID or Touch ID on this device</span>
            <Switch
              on={face !== null}
              label="Face ID or Touch ID"
              flip={() =>
                void (face ? Promise.resolve(null) : createPasskey()).then((passkey) => {
                  updateLock({ passkey });
                  setFace(passkey);
                })
              }
            />
          </div>
        )}
      </div>
    </Group>
  );
}

// ── the connection ─────────────────────────────────────────────────────────
function Connection({ run, busy }: { run: Run; busy: string | null }) {
  const { backend } = useApp();
  const [now, setNow] = useState<Connected | null>(null);
  const [checks, setChecks] = useState<ConnectResponse["checks"] | null>(null);
  const [sql, setSql] = useState<string | null>(null);
  const look = useCallback(
    () => void backend.call<Connected>("GET", "/setup/connection").then(setNow, () => {}),
    [backend],
  );
  useEffect(look, [look]);
  if (!now) return null;
  const behind = now.reachable && (now.schema_version ?? 0) < now.latest_version;
  const update = () =>
    void run(
      "migrate",
      async () => {
        const answer = await backend.call<MigrateResponse>("POST", "/setup/migrate");
        if (!answer.ok && answer.method === "manual")
          setSql(await backend.call<string>("GET", "/setup/sql"));
        if (!answer.ok) throw new Error(answer.message);
        setSql(null);
        return answer;
      },
      (a) => (a.applied.length ? "The tables are up to date now" : "The tables were up to date"),
    ).then(look);
  return (
    <Group title="Connection">
      <ul className="lines facts">
        <Fact
          name={now.supabase_url}
          says={now.reachable ? "Supabase answers" : "Supabase does not answer"}
        />
        <Fact
          name={behind ? "The tables are behind" : "The tables are up to date"}
          says={
            now.schema_version === null
              ? "Their version is not known"
              : `Version ${now.schema_version} of ${now.latest_version}. ${
                  now.has_database_url ? "Updated straight in Postgres" : "Updated through Supabase"
                }`
          }
        />
        <Fact
          name={now.secret_from === "env" ? "Key in the environment" : "Key in the data folder"}
          says="Encrypts what the server keeps"
        />
        {now.reset_pin_env && (
          <Fact name="RESET_PIN is still set" says="Take it away: the next start clears your PIN" />
        )}
        {checks?.map((c) => (
          <Fact
            key={c.id}
            name={c.label}
            says={c.hint ? `${c.message} ${c.hint}` : c.message}
            ok={c.ok}
          />
        ))}
      </ul>
      {sql && <Manual sql={sql} />}
      <div className="buttons">
        <button
          type="button"
          className="act"
          disabled={busy !== null}
          onClick={() =>
            void run("test", async () =>
              setChecks(
                (
                  await backend.call<ConnectResponse>("POST", "/setup/connect", {
                    check_only: true,
                  })
                ).checks,
              ),
            ).then(look)
          }
        >
          {busy === "test" ? "Trying" : "Test the connection"}
        </button>
        {(behind || sql) && (
          <button type="button" className="act" disabled={busy !== null} onClick={update}>
            {busy === "migrate" ? "Working" : sql ? "I have run it" : "Update the tables"}
          </button>
        )}
      </div>
      <p className="about">Cascade {now.version}</p>
    </Group>
  );
}
const Fact = ({ name, says, ok }: { name: string; says: string; ok?: boolean }) => (
  <li>
    <span>
      <strong>{name}</strong>
      <small>{says}</small>
    </span>
    {ok !== undefined && <Icon name={ok ? "check" : "x"} size={20} width={2.4} />}
  </li>
);
