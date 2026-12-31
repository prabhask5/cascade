"use client";
// Setting up, on a server that has nothing in it yet, in three pages: where it lives, a passcode, and
// what to put on the table. A check is ticked when it has really passed.
import type {
  ApiErrorBody,
  CheckFieldRequest,
  ConnectResponse,
  FieldCheck,
  LibraryState,
  MigrateEvent,
  MigrateResponse,
  SetupState,
} from "@cascade/shared/api";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ask, call, forgetSession, Refused } from "@/lib/client/api";
import { deviceName, home, recall, thisDevice } from "@/lib/client/device";
import { forgetDevice } from "@/lib/client/forget";
import { hop } from "@/lib/client/hop";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { addPasskey, canHavePasskeys } from "@/lib/client/passkey";
import { warm } from "@/lib/client/verifier";
import { EASE, move } from "@/lib/motion";
import { Choosing, type Refusal } from "./choosing";
import { type Layer, Layers } from "./layers";
import { Manual } from "./manual";
import { NOT_THAT, shake, wait } from "./keys";
import { Icon } from "./paper";
import "./settings/set.css";
import "./waits.css";
import "./setup.css";
import { Switch } from "./switch";

type Fields = Record<"supabase_url" | "anon_key" | "service_role_key" | "database_url", string>;
type Checked = CheckFieldRequest["field"];
const EMPTY: Fields = { supabase_url: "", anon_key: "", service_role_key: "", database_url: "" };
const CONNECTED = [
  "Reached it",
  "Both keys work",
  "Live updates are on",
  "Tables are ready",
] as const;
const AWAY = "Your server can’t be reached.";
const words = (error: unknown) => (error instanceof Refused ? error.message : AWAY);

/** Anybody's until there is a passcode; after that its owner's, who is signed in by then. */
type Send = <T>(path: string, body?: unknown) => Promise<T>;

export function Setup() {
  const [state, setState] = useState<SetupState | null>(null);
  const [step, setStep] = useState(0);
  /** Which way the pages go: a page that is come back to comes from the left. */
  const [way, setWay] = useState(1);
  const [trouble, setTrouble] = useState("");
  const [offered, setOffered] = useState(false);
  /** The passcode that was chosen, for whoever comes back and chooses another. */
  const chosen = useRef<string | null>(null);
  const [mine, setMine] = useState(false);
  // What was typed stays, whatever page is on show.
  const [fields, setFields] = useState(EMPTY);
  const send: Send = useCallback(
    (path, body) => (mine ? call("POST", path, body) : ask("POST", path, body)),
    [mine],
  );

  const look = useCallback(async () => {
    try {
      const now = await ask<SetupState>("GET", "/setup/state");
      setTrouble("");
      setState(now);
      setFields((was) => ({ ...was, supabase_url: was.supabase_url || (now.supabase_url ?? "") }));
      if (now.stage === "complete") setMine(true);
      setStep(now.stage === "complete" ? 2 : now.stage === "passcode" ? 1 : 0);
      return true;
    } catch (error) {
      setTrouble(words(error));
      return false;
    }
  }, []);
  useEffect(() => {
    warm();
    let again: ReturnType<typeof setTimeout> | undefined;
    const begin = () => void look().then((ok) => ok || (again = setTimeout(begin, 3000)));
    begin();
    return () => clearTimeout(again);
  }, [look]);

  const go = (to: number) => {
    setWay(to > step ? 1 : -1);
    setOffered(false);
    setStep(to);
  };
  if (!state)
    return (
      <Page step={0} title="Looking for your server" busy={!trouble}>
        <p className="say" role="status">
          {trouble ? `${trouble} It is tried again by itself.` : "One moment."}
        </p>
      </Page>
    );
  const back = (
    <button type="button" className="key square" aria-label="Back" onClick={() => go(step - 1)}>
      <Icon name="back" />
    </button>
  );
  if (step === 0)
    return (
      <Connect
        key="connect"
        way={way}
        state={state}
        fields={fields}
        type={setFields}
        send={send}
        done={(now) => {
          setState(now);
          go(1);
        }}
      />
    );
  if (step === 1) {
    const reset = state.passcode_reset;
    /** After it: the last page, or, when only the passcode was taken away, the app. */
    const next = () => (reset ? (state.reset_passcode_env ? go(3) : hop(home())) : go(2));
    if (offered) return <Offer done={next} />;
    return (
      <Page
        key="passcode"
        step={1}
        way={way}
        narrow
        title={null}
        {...(reset ? { name: "Your passcode was taken away" } : {})}
      >
        <Choose
          reset={reset}
          // (Signed in, and come back to this page: whoever changes it knows the one there is.)
          has={mine ? chosen : null}
          done={async (passcode) => {
            chosen.current = passcode;
            forgetSession();
            // Another server may have been here before. After a reset it is the same one, and what
            // was read on this device and not sent yet is still wanted.
            if (!mine && !reset) await forgetDevice();
            await keepPasscode(passcode);
            setMine(true);
            if (canHavePasskeys()) setOffered(true);
            else next();
          }}
        />
        {!reset && <div className="two setup-end">{back}</div>}
      </Page>
    );
  }
  if (step === 3)
    return (
      <Page step={2} name="Your new passcode is set" title="One thing is left">
        <div className="panel-box">
          <strong>Take RESET_PASSCODE away</strong>
          <p>It is still set on your server. The next start would take your passcode away again.</p>
        </div>
        <div className="two setup-end">
          <button type="button" className="key main" onClick={() => hop(home())}>
            Open Cascade
          </button>
        </div>
      </Page>
    );
  return <Likes key="likes" way={way} state={state} back={back} />;
}

/** One of the three: what is being set up, how far it is, and its name. */
function Page({
  step,
  way = 1,
  title,
  name = null,
  narrow = false,
  busy = false,
  children,
}: {
  step: number;
  way?: number;
  title: string | null;
  /** Instead of how far it is: it is none of the three. */
  name?: string | null;
  narrow?: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () =>
      void move(
        box.current,
        [
          { opacity: 0, transform: `translateX(${way * 36}px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration: 320, easing: EASE.out },
      ),
    [way],
  );
  return (
    <main className="setup set" data-narrow={narrow || undefined} aria-busy={busy}>
      <div className="setup-page" ref={box}>
        <div className="setup-top">
          <span>{name ?? "Setting up Cascade"}</span>
          {!name && <span>{step + 1} of 3</span>}
        </div>
        {!name && (
          <div className="setup-steps" aria-hidden>
            {[0, 1, 2].map((i) => (
              <i key={i} data-done={i <= step || undefined} />
            ))}
          </div>
        )}
        {title && <h1>{title}</h1>}
        {children}
      </div>
    </main>
  );
}

// ── where it lives ─────────────────────────────────────────────────────────
function Connect({
  way,
  state,
  fields,
  type,
  send,
  done,
}: {
  way: number;
  state: SetupState;
  fields: Fields;
  type: (change: (was: Fields) => Fields) => void;
  send: Send;
  done: (state: SetupState) => void;
}) {
  const [found, setFound] = useState<Partial<Record<keyof Fields, FieldCheck>>>({});
  const looked = useRef<Partial<Record<keyof Fields, string>>>({});
  const [busy, setBusy] = useState(false);
  const [ticked, setTicked] = useState(0);
  /** Changes are not told as they happen: all the rest works. */
  const [quiet, setQuiet] = useState(false);
  const [said, setSaid] = useState("");
  const [sql, setSql] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  /** The keys are saved, and what is left is to make the tables. */
  const saved = state.stage !== "connect" && !state.unreadable;
  // What is said comes above the button, and pushes it down: both stay in sight.
  useEffect(() => {
    if (said || sql) button.current?.scrollIntoView({ block: "nearest" });
  }, [said, sql]);

  /** What is wrong with one field, as it is left. */
  const look = async (field: Checked) => {
    const value = fields[field].trim();
    if (value === looked.current[field]) return;
    looked.current[field] = value;
    if (!value) return setFound((was) => ({ ...was, [field]: undefined }));
    const { supabase_url, anon_key, service_role_key } = fields;
    const answer = await send<FieldCheck>("/setup/check", {
      field,
      supabase_url,
      anon_key,
      service_role_key,
    }).catch(() => undefined);
    // What is in it by now may be something else.
    if (looked.current[field] !== value) return;
    setFound((was) => ({ ...was, [field]: answer }));
    // What could not be told yet is looked at again when it is left again.
    if (!answer || answer.ok === null) delete looked.current[field];
  };
  const fail = (message: string) => {
    setBusy(false);
    setSaid(message);
    void shake(button.current);
  };
  const connect = async () => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    // What was ticked the last time is of the last time.
    setTicked(0);
    setQuiet(false);
    const tick = async (n: number) => {
      setTicked(n);
      await wait(300);
    };
    try {
      const typed = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()));
      const { checks, ok } = await send<ConnectResponse>("/setup/connect", typed);
      const passed = (id: string) => checks.some((check) => check.id === id && check.ok);
      if (passed("url")) await tick(1);
      if (!ok) {
        const wrong = checks.find((check) => !check.ok && check.id !== "live");
        if (wrong?.id === "postgres") setMore(true);
        return fail(wrong ? [wrong.message, wrong.hint].filter(Boolean).join(" ") : AWAY);
      }
      await tick(2);
      if (!passed("live")) setQuiet(true);
      await tick(3);
      let steps = 0;
      let made = 0;
      const answer = await migrate((event) => {
        if (event.type === "plan") steps = event.steps.length;
        else if (event.type === "step" && ["done", "skipped"].includes(event.status))
          setSaid(`Making the tables, ${++made} of ${steps}.`);
      });
      setSaid("");
      if (!answer.ok) {
        if (answer.method !== "manual") return fail(answer.message);
        setSql(await ask<string>("GET", "/setup/sql"));
        return fail("");
      }
      setSql(null);
      await tick(4);
      await wait(400);
      done(answer.state);
    } catch (error) {
      fail(error instanceof Error && !(error instanceof Refused) ? error.message : words(error));
    }
  };
  const field = (name: keyof Fields, label: string, placeholder = "") => {
    const fixed = state.from_env[name];
    const is = found[name];
    const bad = is?.ok === false;
    return (
      <label className="entry">
        {label}
        {/* Never a password field, nor letters that a style turns into dots, which Safari takes for one:
            it would fill it, and offer to keep it. So the dots lie over it, once it is left. */}
        <span
          data-hidden={
            name !== "supabase_url" && fields[name]
              ? "•".repeat(Math.min(40, fields[name].length))
              : undefined
          }
        >
          <input
            type={name === "supabase_url" ? "url" : "text"}
            placeholder={
              fixed
                ? "Set by the server"
                : saved &&
                    name !== "supabase_url" &&
                    (name !== "database_url" || state.has_database_url)
                  ? "Saved. Leave it empty to keep it."
                  : placeholder
            }
            disabled={fixed}
            value={fields[name]}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${name}-said` : undefined}
            onChange={(e) => {
              const { value } = e.target;
              type((was) => ({ ...was, [name]: value }));
              // It was about what stood here before.
              delete looked.current[name];
              setFound((was) => ({ ...was, [name]: undefined }));
            }}
            onBlur={(e) => {
              // Another window came to the front, to copy the next key: it was not left.
              if (document.activeElement !== e.target && name !== "database_url") void look(name);
            }}
          />
          {is?.ok && (
            <span className="ok">
              <Icon name="check" size={20} width={2.4} />
            </span>
          )}
        </span>
        {bad && (
          <em role="alert" id={`${name}-said`}>
            {is.message}
          </em>
        )}
      </label>
    );
  };
  return (
    <Page step={0} way={way} title="Where does your table stand?">
      <p className="say">Cascade keeps everything in your own Supabase.</p>
      {state.unreadable && (
        <p className="setup-said" role="alert">
          The saved settings can’t be read with this APP_SECRET. Put the old one back, or connect
          again to start over.
        </p>
      )}
      <form
        // The server knows better what an address is: it understands one with no https as well.
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void connect();
        }}
      >
        {field("supabase_url", "Supabase address", "https://database.example.com")}
        {field("anon_key", "Publishable key (anon)")}
        {field("service_role_key", "Secret key (service role)")}
        <button
          type="button"
          className="setup-more"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          <Icon name="next" size={14} width={3} />
          The tables can’t be made with the keys alone?
        </button>
        {more && (
          <>
            {field(
              "database_url",
              "Postgres connection string",
              "postgresql://postgres:…@host:5432/postgres",
            )}
            <p className="note setup-note">
              With it Cascade makes its tables itself. Without it, it gives you one piece of SQL to
              paste.
            </p>
          </>
        )}
        <ul className="checks">
          {CONNECTED.map((name, i) => (
            <li key={name} data-is={i < ticked && !(quiet && i === 2) ? "well" : undefined}>
              <i>
                <Icon name="check" size={16} width={3} />
              </i>
              {quiet && i === 2 ? "No live updates. Cascade asks by itself instead" : name}
            </li>
          ))}
        </ul>
        {sql && <Manual sql={sql} />}
        {said && (
          <p className="setup-said" role="alert" data-busy={busy || undefined}>
            {said}
          </p>
        )}
        <button
          type="submit"
          className="key main"
          ref={button}
          data-go
          aria-disabled={busy || undefined}
          data-waits={busy || undefined}
          aria-busy={busy || undefined}
        >
          {sql ? "I have run it" : "Connect"}
        </button>
      </form>
    </Page>
  );
}

/** The migrations, told one by one as the server runs them. */
async function migrate(tell: (event: MigrateEvent) => void): Promise<MigrateResponse> {
  const response = await fetch("/api/v1/setup/migrate", {
    method: "POST",
    headers: { Accept: "application/x-ndjson" },
    cache: "no-store",
  }).catch(() => {
    throw new Error(AWAY);
  });
  if (!response.ok) {
    const said = (await response.json().catch(() => null)) as ApiErrorBody | null;
    throw new Error(said?.error.message ?? `The server answered ${response.status}.`);
  }
  let result: MigrateResponse | null = null;
  const line = (text: string) => {
    if (!text.trim()) return;
    const event = JSON.parse(text) as MigrateEvent;
    if (event.type === "result") result = event;
    tell(event);
  };
  const reader = response.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    let rest = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        rest += decoder.decode(value, { stream: !done });
        const lines = rest.split("\n");
        rest = lines.pop() ?? "";
        lines.forEach(line);
        if (done) break;
      }
    } catch {
      // Said below: what was done is done, and trying again goes on from there.
    }
    if (rest) line(rest);
  } else (await response.text()).split("\n").forEach(line);
  if (!result)
    throw new Error("The connection was lost on the way. Try again: it goes on from there.");
  return result;
}

// ── the passcode ───────────────────────────────────────────────────────────
function Choose({
  reset,
  has,
  done,
}: {
  reset: boolean;
  /** There is one already: the one that was chosen here, if it was here. */
  has: { current: string | null } | null;
  done: (passcode: string) => Promise<void>;
}) {
  const known = has?.current;
  const choose = async (passcode: string, now: string): Promise<Refusal | undefined> => {
    try {
      if (has)
        await call("POST", "/auth/passcode/change", {
          current: known ?? now,
          passcode,
          confirm: passcode,
        });
      else {
        await ask("POST", "/setup/passcode", { passcode, confirm: passcode });
        await ask("POST", "/auth/passcode", { passcode, device: thisDevice() });
      }
    } catch (error) {
      if (has && !known && error instanceof Refused && error.code === "unauthorized")
        return { said: NOT_THAT, ask: "now" };
      return { said: words(error), ask: "fresh" };
    }
    await done(passcode);
    return undefined;
  };
  return (
    <Choosing
      first={has && !known ? "now" : "fresh"}
      now={recall("passcode-length", 6)}
      words={{
        now: ["Your passcode now", "There is one already"],
        fresh: [
          reset ? "Choose a new passcode" : "Choose a passcode",
          "Six digits, or more. It opens Cascade on every device.",
        ],
        again: ["Once more", "So that it is the one you meant"],
      }}
      onChosen={choose}
    />
  );
}

/** Offers a passkey, once, after a passcode has been chosen. */
function Offer({ done }: { done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const add = async () => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      if (await addPasskey(deviceName())) return done();
    } catch {
      setSaid("It could not be added. Try again, or do it later.");
    }
    setBusy(false);
  };
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () =>
      void move(box.current, [{ opacity: 0 }, { opacity: 1 }], {
        duration: 260,
        easing: "ease-out",
      }),
    [],
  );
  return (
    <main className="setup set offer" data-narrow>
      <div className="setup-page" ref={box}>
        <div className="offer-about">
          <Icon name="passkey" size={92} width={1.4} />
          <h1>Add a passkey?</h1>
          <p className="say">
            Then Face ID or Touch ID opens Cascade here. Your passcode goes on working, on every
            device.
          </p>
        </div>
        <button
          type="button"
          className="key main"
          aria-disabled={busy || undefined}
          data-waits={busy || undefined}
          aria-busy={busy || undefined}
          onClick={() => void add()}
        >
          <Icon name="passkey" size={20} width={2.1} />
          Add a passkey
        </button>
        <button type="button" className="key" onClick={done}>
          Not now
        </button>
        <p className="note" role="status">
          {said || "You can add one later, in Settings under Passcode."}
        </p>
      </div>
    </main>
  );
}

// ── what to put on the table ───────────────────────────────────────────────
const LIKES = [
  ["wiki", "Wikipedia", "The interesting part"],
  ["scp", "SCP pages", "9,990 of them"],
  ["tale", "SCP tales", "6,858 stories"],
  ["episodes", "This American Life", "Every episode since 1995"],
] as const;
type Like = (typeof LIKES)[number][0];
const STEPS = {
  wiki: ["Indexing Wikipedia", "Wikipedia indexed", "peri", "articles"],
  scp: ["Indexing SCP pages", "SCP pages indexed", "rose", "pages"],
  tale: ["Indexing SCP tales", "SCP tales indexed", "lil", "tales"],
  episodes: ["Listing the episodes", "Episodes listed", "but", "episodes"],
} as const;
/** As many as are wanted on the table before it is opened. */
const ENOUGH = 20;

const COMMON = "About a minute, the first time only.";

function Likes({ way, state, back }: { way: number; state: SetupState; back: ReactNode }) {
  const [on, setOn] = useState<Record<Like, boolean>>({
    wiki: true,
    scp: true,
    tale: true,
    episodes: true,
  });
  const [more, setMore] = useState(false);
  const [feeds, setFeeds] = useState("");
  const [opml, setOpml] = useState<{ name: string; text: string } | null>(null);
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [trouble, setTrouble] = useState("");
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!library) return;
    // Ready to begin as soon as there is a hand to deal; the rest goes on by itself.
    if (library.ready >= ENOUGH || library.done) {
      const id = setTimeout(() => hop(home()), 1400);
      return () => clearTimeout(id);
    }
    const id = setTimeout(
      () =>
        call<LibraryState>("GET", "/setup/library").then(setLibrary, () =>
          setLibrary((l) => l && { ...l }),
        ),
      1500,
    );
    return () => clearTimeout(id);
  }, [library]);

  if (library) {
    const cut = library.ready >= ENOUGH || library.done;
    const list: Layer[] = [
      ...library.steps.map((step): Layer => {
        const [doing, did, colour, what] = STEPS[step.id];
        const count = step.count > 1 ? step.count.toLocaleString("en-US") : null;
        return {
          id: step.id,
          doing,
          did,
          colour,
          state: step.state === "done" ? "done" : step.state === "failed" ? "failed" : "working",
          says:
            step.state === "failed"
              ? "No answer. It is tried again by itself."
              : count && `${count} ${what}${step.state === "done" ? "" : " so far"}`,
        };
      }),
      {
        id: "cards",
        doing: "Cutting the first cards",
        did: "The first cards are cut",
        colour: "pis",
        state: cut ? "done" : "working",
        says: cut ? null : `${library.ready} of ${ENOUGH}`,
      },
    ];
    return <Layers says={cut ? "The rest goes on by itself." : COMMON} list={list} />;
  }
  const fill = async () => {
    if (busy) return;
    const addresses = feeds
      .split(/\s+/)
      .map((f) => f.trim())
      .filter((f) => f.length > 3);
    // Nothing is a choice too: the app says then what to do.
    if (!Object.values(on).some(Boolean) && !addresses.length && !opml) return hop(home());
    setBusy(true);
    setTrouble("");
    try {
      setLibrary(
        await call<LibraryState>("POST", "/setup/sources", {
          ...on,
          feeds: addresses,
          ...(opml ? { opml: opml.text } : {}),
        }),
      );
    } catch (error) {
      setTrouble(words(error));
      setBusy(false);
      void shake(button.current);
    }
  };
  return (
    <Page step={2} way={way} title="What do you like?">
      <p className="say">All of it is optional, and can change later.</p>
      {LIKES.map(([id, title, about]) => (
        <div className="row" key={id}>
          <span>
            <strong>{title}</strong>
            <small>{about}</small>
          </span>
          <Switch on={on[id]} label={title} flip={() => setOn((o) => ({ ...o, [id]: !o[id] }))} />
        </div>
      ))}
      <button
        type="button"
        className="setup-more"
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        <Icon name="next" size={14} width={3} />
        Bring your own feeds along?
      </button>
      {more && (
        <div className="feeds">
          <label className="entry">
            Addresses of feeds or websites, one on each line
            <textarea
              rows={3}
              value={feeds}
              onChange={(e) => setFeeds(e.target.value)}
              placeholder="example.com"
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="key file">
            {opml ? opml.name : "Or an OPML file"}
            <input
              type="file"
              accept=".opml,.xml,text/xml"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void file.text().then((text) => setOpml({ name: file.name, text }));
              }}
            />
          </label>
        </div>
      )}
      <div className="panel-box setup-server">
        <strong>Two things to do on your server</strong>
        <p>
          Switch off sign-ups in Supabase: <code>GOTRUE_DISABLE_SIGNUP=true</code>
        </p>
        <p>
          Back up the <code>/data</code> folder.{" "}
          {state.secret_from === "file"
            ? "The key to your settings is in it."
            : "Your settings are in it."}
        </p>
      </div>
      {trouble && (
        <p className="setup-said" role="alert">
          {trouble}
        </p>
      )}
      <div className="two setup-end">
        {back}
        <button
          type="button"
          className="key main"
          ref={button}
          data-go
          aria-disabled={busy || undefined}
          data-waits={busy || undefined}
          aria-busy={busy || undefined}
          onClick={() => void fill()}
        >
          Fill my table
        </button>
      </div>
    </Page>
  );
}
