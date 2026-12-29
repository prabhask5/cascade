"use client";
// Setup: connect Supabase, choose a passcode, choose what you like. The work is shown as sheets of
// paper laid one on another, and the boat climbs with them.
import type {
  ApiErrorBody,
  ConnectResponse,
  LibraryState,
  MigrateEvent,
  MigrateResponse,
  SetupState,
} from "@cascade/shared/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { hop } from "@/lib/client/hop";
import { ask, call, forgetSession } from "@/lib/client/api";
import { deviceName, home, installed } from "@/lib/client/device";
import { forgetDevice } from "@/lib/client/app";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { EASE, move, still } from "@/lib/motion";
import { type Layer, Layers } from "./layers";
import { Manual } from "./manual";
import { Edge, Icon, Round } from "./paper";
import { PasscodePad, PasscodeSays } from "./pad";
import { Ashore } from "./sea";

type Fields = {
  supabase_url: string;
  anon_key: string;
  service_role_key: string;
  database_url: string;
};
const EMPTY: Fields = { supabase_url: "", anon_key: "", service_role_key: "", database_url: "" };
const FIELDS: readonly [keyof Fields, string, string, string[]][] = [
  ["supabase_url", "Address", "https://supabase.example.com", ["url"]],
  ["anon_key", "Anon key", "", ["auth", "rest"]],
  ["service_role_key", "Service role key", "", ["service"]],
  ["database_url", "Postgres connection (optional)", "", ["postgres"]],
];
const COMMON = "About a minute, the first time only.";
/** What the database is brought through, as it is told by the server. */
const DATABASE = [
  ["answers", "Reaching Supabase", "Supabase answers", "peri"],
  ["keys", "Trying the keys", "Keys work", "lil"],
  ["tables", "Making the tables", "Tables made", "rose"],
  ["rules", "Putting the rules in place", "Rules in place", "apr"],
] as const;
const databaseLayers = (done: number, says: string | null): Layer[] =>
  DATABASE.map(([id, doing, did, colour], i) => ({
    id,
    doing,
    did,
    colour,
    state: i < done ? "done" : i === done ? "working" : "waiting",
    says: i === done ? says : null,
  }));

/** Where in setup the owner is, when it is not simply where the server says they are. */
type At = "welcome" | "connect" | "done" | null;

export function Setup() {
  const [state, setState] = useState<SetupState | null>(null);
  const [at, setAt] = useState<At>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [layers, setLayers] = useState<Layer[] | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  /** Setup could not tell of changes as they happen; said at the end. */
  const [asks, setAsks] = useState(false);
  const look = useCallback(async () => {
    setTrouble(null);
    try {
      const s = await ask<SetupState>("GET", "/setup/state");
      setState(s);
      const step = new URLSearchParams(location.search).get("step");
      if (s.stage === "complete") setAt(step === "done" ? "done" : null);
      else setAt(s.stage === "connect" && !s.unreadable && !s.supabase_url ? "welcome" : null);
    } catch (error) {
      setTrouble((error as Error).message);
    }
  }, []);
  useEffect(() => void look(), [look]);
  const finish = useCallback(() => {
    history.replaceState(null, "", `${home("setup")}?step=done`);
    void look();
  }, [look]);

  const database = async () => {
    setTrouble(null);
    setAt(null);
    let steps = 0;
    let made = 0;
    setLayers(databaseLayers(2, null));
    const slow = pause(1500);
    try {
      const answer = await migrateSteps((event) => {
        if (event.type === "plan") steps = event.steps.length;
        else if (event.type === "step" && ["done", "skipped"].includes(event.status))
          setLayers(databaseLayers(2, `${++made} of ${steps}`));
      });
      await slow;
      if (!answer.ok) {
        setLayers(null);
        if (answer.method === "manual") setManual(await ask<string>("GET", "/setup/sql"));
        setState(answer.state);
        return setTrouble(answer.message);
      }
      setLayers(databaseLayers(3, null));
      await pause(700);
      setLayers(databaseLayers(4, null));
      await pause(1000);
      setLayers(null);
      setManual(null);
      setState(answer.state);
    } catch (error) {
      setLayers(null);
      setTrouble((error as Error).message);
      void ask<SetupState>("GET", "/setup/state").then(setState, () => {});
    }
  };

  if (layers) return <Layers says={COMMON} list={layers} />;
  if (!state)
    return (
      <Ashore aria-busy={!trouble}>
        <PasscodeSays trouble={trouble && `Setup can’t start. ${trouble}`}>
          Looking for the server
        </PasscodeSays>
        {trouble && <Go onClick={() => void look()}>Try again</Go>}
      </Ashore>
    );
  if (at === "welcome") return <Welcome state={state} go={() => setAt("connect")} />;
  if (state.stage === "connect" || at === "connect")
    return (
      <Connect
        state={state}
        trouble={trouble}
        back={
          state.stage === "connect"
            ? state.unreadable
              ? null
              : () => setAt("welcome")
            : () => setAt(null)
        }
        go={async (live) => {
          setAsks(!live);
          await database();
        }}
      />
    );
  if (state.stage === "database")
    return (
      <Page art="f-tale2" colour="aqua" step="Step 1 of 3" title="Make the tables">
        {manual ? (
          <Manual sql={manual} />
        ) : (
          <p>
            Supabase answers, and the keys work. What is left is to make Cascade’s own tables in it.
            Their names begin with cr_, so they can live beside another app’s.
          </p>
        )}
        {trouble && (
          <p className="setup-trouble" role="alert">
            {trouble}
          </p>
        )}
        <Go back={() => (setTrouble(null), setAt("connect"))} onClick={() => void database()}>
          {manual ? "I have run it" : trouble ? "Try again" : "Set up the database"}
        </Go>
      </Page>
    );
  if (state.stage === "passcode")
    return (
      <ChoosePasscode
        reset={state.passcode_reset}
        back={state.passcode_reset ? null : () => setAt("connect")}
        done={() => (state.passcode_reset ? finish() : void look())}
      />
    );
  if (at === "done") return <Done state={state} asks={asks} />;
  return <Choose done={finish} />;
}

/** The migrations, told one by one as the server runs them. */
async function migrateSteps(tell: (event: MigrateEvent) => void): Promise<MigrateResponse> {
  const response = await fetch("/api/v1/setup/migrate", {
    method: "POST",
    headers: { Accept: "application/x-ndjson" },
    cache: "no-store",
  }).catch(() => {
    throw new Error("The server was not reached.");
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

/** What setup will ask for, before it asks. */
function Welcome({ state, go }: { state: SetupState; go: () => void }) {
  return (
    <Ashore>
      <div className="welcome">
        <h2>Good things to read and hear, all here before you go underground.</h2>
        <p>
          Setup takes about two minutes. You need the address of your Supabase and its two keys;
          then you choose a passcode, and what you like.
        </p>
        <SecretNote state={state} />
        <Go onClick={go}>Get started</Go>
      </div>
    </Ashore>
  );
}
const SecretNote = ({ state }: { state: { secret_from: "env" | "file" } }) =>
  state.secret_from === "file" && (
    <p className="setup-note">
      Your settings are encrypted with a key that was made for you, in the data folder. Setting
      APP_SECRET in the server’s environment keeps the two apart, which is safer.
    </p>
  );

/** The last page: what is left to do on the server, if anything is. */
function Done({ state, asks }: { state: SetupState; asks: boolean }) {
  return (
    <Page
      art="f-feed1"
      colour="pis"
      step={state.reset_passcode_env ? "Your new passcode is set" : "That is all"}
      title={state.reset_passcode_env ? "One thing is left" : "The table is set"}
      sheet={140}
    >
      <ul className="notes">
        {state.reset_passcode_env && (
          <li data-first>
            <strong>Take RESET_PASSCODE away</strong>
            It is still set on your server. The next start would take your passcode away again.
          </li>
        )}
        <li>
          <strong>Switch off sign-ups in Supabase</strong>
          Cascade has one owner and needs no others: GOTRUE_DISABLE_SIGNUP=true, or
          DISABLE_SIGNUP=true in a self-hosted .env. Leave it if another app uses them.
        </li>
        {state.secret_from === "file" && (
          <li>
            <strong>Back up the data folder</strong>
            The key that opens your settings is in it. APP_SECRET in the server’s environment is
            safer, and is chosen before setup.
          </li>
        )}
        {asks && (
          <li>
            <strong>Other devices hear of changes a little later</strong>
            Your Supabase has no Realtime that answers, so Cascade asks every few minutes.
          </li>
        )}
      </ul>
      <Go onClick={() => hop(home())}>Open Cascade</Go>
    </Page>
  );
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Page({
  art,
  colour,
  step,
  title,
  children,
  sheet = 170,
}: {
  art: string;
  colour: string;
  step: string;
  title: string;
  children: React.ReactNode;
  sheet?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      void move(
        box.current,
        [
          { transform: "translateY(120px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 520, easing: EASE.calm },
      ),
    [],
  );
  return (
    <main
      className="setup"
      style={
        {
          "--tint": `color-mix(in srgb, var(--${colour}) ${colour === "aqua" ? 30 : 26}%, var(--ground))`,
          "--sheet-top": `${sheet}px`,
        } as React.CSSProperties
      }
    >
      <img
        className="art setup-art"
        src={`/demo/board/${art}.webp`}
        alt=""
        style={art === "f-feed1" ? { objectPosition: "50% 60%" } : undefined}
      />
      <div className="setup-sheet" ref={box}>
        <Edge seed={art === "f-feed1" ? 5 : 4} parts={2} fill="var(--tint)" />
        <div>
          <p className="from">{step}</p>
          <h1>{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
function Go({
  back = null,
  busy = false,
  children,
  ...rest
}: { back?: (() => void) | null; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <div className="setup-go passcode-go">
      {back && (
        <Round label="Back" size={56} bg="var(--sheet)" disabled={busy} onClick={back}>
          <Icon name="back" />
        </Round>
      )}
      <button type="button" {...rest} disabled={busy || rest.disabled}>
        {children}
      </button>
    </div>
  );
}

function Connect({
  state,
  trouble,
  back,
  go,
}: {
  state: SetupState;
  trouble: string | null;
  back: (() => void) | null;
  go: (live: boolean) => Promise<void>;
}) {
  // Coming back: the address is shown again; the keys are kept, and are not shown.
  const [fields, setFields] = useState({ ...EMPTY, supabase_url: state.supabase_url ?? "" });
  // What was found, and what the fields held when it was asked: it says nothing of a value that
  // was typed or pasted since.
  const [tried, setTried] = useState<{ fields: Fields; checks: ConnectResponse["checks"] }>({
    fields: EMPTY,
    checks: [],
  });
  const turn = useRef(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // What is said comes where the button was, and pushes it down: both stay in sight.
  useEffect(() => {
    if (said)
      document.querySelector(".setup-go")?.scrollIntoView({
        block: "nearest",
        behavior: still() ? "auto" : "smooth",
      });
  }, [said]);
  const fixed: Record<keyof Fields, boolean> = {
    supabase_url: state.from_env.supabase_url,
    anon_key: state.from_env.anon_key,
    service_role_key: state.from_env.service_role_key,
    database_url: state.from_env.database_url,
  };
  const same = state.supabase_url !== null && fields.supabase_url === state.supabase_url;
  const kept: Record<keyof Fields, boolean> = {
    supabase_url: false,
    anon_key: same,
    service_role_key: same,
    database_url: same && state.has_database_url,
  };
  const given = () =>
    Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim())) as Partial<Fields>;
  const send = async (check_only: boolean) => {
    const mine = ++turn.current;
    const answer = await ask<ConnectResponse>("POST", "/setup/connect", {
      ...given(),
      ...(check_only ? { check_only } : {}),
    });
    if (mine === turn.current) setTried({ fields, checks: answer.checks });
    return answer;
  };
  const left = (e: React.FocusEvent<HTMLInputElement>) => {
    // Another window came to the front, to copy the next key: the field itself was not left.
    if (document.activeElement === e.target) return;
    if (!fields.supabase_url.trim() && !fixed.supabase_url) return;
    send(true).catch(() => {});
  };
  return (
    <Page art="f-tale2" colour="aqua" step="Step 1 of 3" title="Connect your Supabase">
      {state.unreadable && (
        <p className="setup-trouble" role="alert">
          The saved settings cannot be read with this APP_SECRET. Put the old one back, or connect
          again to start over.
        </p>
      )}
      <form
        className="fields"
        // The server knows better what an address is: it understands one with no https as well.
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setSaid(null);
          send(false)
            .then(async (r) => {
              if (r.ok) return go(r.checks.find((c) => c.id === "live")?.ok !== false);
              // Each is said at its own field.
              const wrong = r.checks.filter((c) => !c.ok);
              setSaid(
                wrong.length > 1
                  ? `${wrong.length} things do not work yet: ${wrong.map((c) => c.label.toLowerCase()).join(", ")}.`
                  : `The ${wrong[0]?.label.toLowerCase() ?? "connection"} does not work yet.`,
              );
            })
            .catch((error: Error) => setSaid(error.message))
            .finally(() => setBusy(false));
        }}
      >
        {FIELDS.map(([name, label, placeholder, ids]) => {
          const mine = tried.checks.filter((c) => ids.includes(c.id));
          const filled =
            fixed[name] ||
            (kept[name] && fields[name] === "" && tried.fields[name] === "") ||
            (fields[name].trim() !== "" && fields[name] === tried.fields[name]);
          const bad = filled ? mine.find((c) => !c.ok) : undefined;
          const good = filled && mine.length > 0 && !bad;
          // The address was understood as another one: say which.
          const found = good && name === "supabase_url" && mine[0]?.message.startsWith("Found");
          return (
            <label key={name}>
              {label}
              <span data-bad={bad ? "" : undefined}>
                <input
                  // Never a password field: a browser would fill it, and offer to keep it.
                  type={name === "supabase_url" ? "url" : "text"}
                  className={name === "supabase_url" ? undefined : "hidden-letters"}
                  autoCorrect="off"
                  placeholder={
                    fixed[name]
                      ? "Set by the server"
                      : kept[name]
                        ? "Saved. Leave it empty to keep it."
                        : placeholder
                  }
                  disabled={fixed[name]}
                  value={fields[name]}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={bad ? `${name}-says` : undefined}
                  aria-invalid={bad ? true : undefined}
                  onChange={(e) => {
                    setFields((f) => ({ ...f, [name]: e.target.value }));
                    // It was about what stood here before.
                    setSaid(null);
                  }}
                  onBlur={left}
                />
                {good && <Icon name="check" size={20} width={2.4} />}
              </span>
              {bad && (
                <small id={`${name}-says`}>
                  {bad.message}
                  {bad.hint && ` ${bad.hint}`}
                </small>
              )}
              {found && <small>{mine[0]?.message}</small>}
            </label>
          );
        })}
        <p className="setup-note">
          Kept encrypted on your server. With the last one, Cascade makes and updates its tables by
          itself.
        </p>
        {(said || trouble) && (
          <p className="setup-trouble" role="alert">
            {said ?? trouble}
          </p>
        )}
        <Go type="submit" back={back} busy={busy}>
          {busy ? "Trying them" : "Set up the database"}
        </Go>
      </form>
    </Page>
  );
}

function ChoosePasscode({
  reset,
  back,
  done,
}: {
  reset: boolean;
  back: (() => void) | null;
  done: () => void;
}) {
  const [first, setFirst] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [busy, setBusy] = useState(false);
  const again = first !== null;
  const start = (said: string | null) => {
    setFirst(null);
    setPasscode("");
    setTrouble(said);
    if (said) setWrong((n) => n + 1);
  };
  const send = async (value: string) => {
    if (busy) return;
    if (!again) {
      setFirst(value);
      setPasscode("");
      return setTrouble(null);
    }
    if (value !== first) return start("Those didn’t match. Start again.");
    setBusy(true);
    try {
      await ask("POST", "/setup/passcode", { passcode: value, confirm: value });
      await ask("POST", "/auth/passcode", {
        passcode: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      forgetSession();
      // Another server may have been here before. After a reset it is the same one, and what was
      // read on this device and not sent yet is still wanted.
      if (!reset) await forgetDevice();
      await keepPasscode(value);
      done();
    } catch (error) {
      start((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <Page
      art="b-scp"
      colour="aqua"
      step={reset ? "Your passcode was taken away" : "Step 2 of 3"}
      title={again ? "Enter it again" : reset ? "Choose a new passcode" : "Choose a passcode"}
      sheet={130}
    >
      <PasscodeSays trouble={trouble}>
        {again ? "Just to be sure." : "6 to 12 digits. It opens Cascade on every device."}
      </PasscodeSays>
      <PasscodePad
        label={again ? "The same passcode again" : "New passcode"}
        value={passcode}
        change={(value) => {
          setPasscode(value);
          setTrouble(null);
        }}
        send={(value) => void send(value)}
        busy={busy}
        wrong={wrong}
      />
      <Go
        back={again ? () => start(null) : back}
        busy={busy}
        disabled={passcode.length < 6}
        onClick={() => void send(passcode)}
      >
        {again ? "Set the passcode" : "Continue"}
      </Go>
    </Page>
  );
}

const LIKES = [
  ["wiki", "Wikipedia", "the interesting part", "peri"],
  ["scp", "SCP pages", "9,990 of them", "rose"],
  ["tale", "SCP tales", "6,858 stories", "lil"],
  ["feeds", "Your feeds", "paste or import OPML", "pis"],
  ["episodes", "This American Life", "every episode since 1995", "but"],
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

function Choose({ done }: { done: () => void }) {
  const [on, setOn] = useState<Record<Like, boolean>>({
    wiki: true,
    scp: true,
    tale: true,
    feeds: false,
    episodes: true,
  });
  const [asking, setAsking] = useState(false);
  const [feeds, setFeeds] = useState("");
  const [opml, setOpml] = useState<{ name: string; text: string } | null>(null);
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!library) return;
    // Ready to begin as soon as there is a hand to deal; the rest goes on by itself.
    if (library.ready >= ENOUGH || library.done) {
      const id = setTimeout(done, 1400);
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
  }, [library, done]);

  if (library) {
    const cut = library.ready >= ENOUGH || library.done;
    const list: Layer[] = [
      ...library.steps.map((step): Layer => {
        const [doing, did, colour, what] = STEPS[step.id];
        const count = step.count ? step.count.toLocaleString("en-US") : null;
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
    setBusy(true);
    setTrouble(null);
    try {
      setLibrary(
        await call<LibraryState>("POST", "/setup/sources", {
          wiki: on.wiki,
          scp: on.scp,
          tale: on.tale,
          episodes: on.episodes,
          feeds: on.feeds
            ? feeds
                .split(/\s+/)
                .map((f) => f.trim())
                .filter((f) => f.length > 3)
            : [],
          ...(on.feeds && opml ? { opml: opml.text } : {}),
        }),
      );
    } catch (error) {
      setTrouble((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <Page
      art="f-feed1"
      colour="pis"
      step="Step 3 of 3, after your passcode"
      title="What do you like?"
      sheet={140}
    >
      <div className="likes">
        {LIKES.map(([id, title, says, colour]) => (
          <button
            key={id}
            type="button"
            aria-pressed={on[id]}
            data-wide={id === "episodes" || undefined}
            style={{ background: `var(--${colour})` }}
            onClick={() => {
              setOn((o) => ({ ...o, [id]: !o[id] }));
              if (id === "feeds") setAsking(!on.feeds);
            }}
          >
            <i>{on[id] && <Icon name="check" size={16} width={2.6} />}</i>
            <strong>{title}</strong>
            <span>{says}</span>
          </button>
        ))}
      </div>
      {asking && on.feeds && (
        <div className="feeds">
          <label>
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
          <label className="act file">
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
      {trouble && (
        <p className="setup-trouble" role="alert">
          {trouble}
        </p>
      )}
      <Go busy={busy} disabled={!Object.values(on).some(Boolean)} onClick={() => void fill()}>
        Fill my table
      </Go>
    </Page>
  );
}
