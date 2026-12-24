"use client";
// Setup: connect Supabase, choose a PIN, choose what you like. The work is shown as sheets of
// paper laid one on another, and the boat climbs with them.
import type {
  ConnectResponse,
  LibraryState,
  MigrateResponse,
  SetupState,
} from "@cascade/shared/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask, call, forgetSession } from "@/lib/client/api";
import { deviceName, installed, note } from "@/lib/client/device";
import { forgetDevice } from "@/lib/client/app";
import { EASE, move } from "@/lib/motion";
import { Boat, Edge, Icon, Round } from "./paper";
import { PinPad, PinSays } from "./pin-pad";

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
interface LayerOf {
  title: string;
  done: boolean;
}

export function Setup() {
  const [state, setState] = useState<SetupState | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerOf[] | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const look = useCallback(
    () =>
      ask<SetupState>("GET", "/setup/state").then(setState, (e: Error) => setTrouble(e.message)),
    [],
  );
  useEffect(() => void look(), [look]);

  const migrate = async () => {
    setTrouble(null);
    setManual(null);
    const names = ["Supabase answers", "Keys work", "Tables made", "Rules in place"];
    const put = (n: number) => setLayers(names.map((title, i) => ({ title, done: i < n })));
    put(2);
    try {
      const [answer] = await Promise.all([
        ask<MigrateResponse>("POST", "/setup/migrate"),
        pause(1500),
      ]);
      if (!answer.ok) {
        setLayers(null);
        if (answer.method === "manual") setManual(await ask<string>("GET", "/setup/sql"));
        return setTrouble(answer.message);
      }
      put(3);
      await pause(600);
      put(4);
      await pause(1000);
      setLayers(null);
      setState(answer.state);
    } catch (error) {
      setLayers(null);
      setTrouble((error as Error).message);
    }
  };

  if (layers)
    return (
      <Layers title="Setting the table" says="About a minute, the first time only." list={layers} />
    );
  if (!state)
    return (
      <main className="setup">
        {trouble && (
          <p className="setup-trouble" role="alert">
            {trouble}
          </p>
        )}
      </main>
    );
  if (state.stage === "connect") return <Connect state={state} trouble={trouble} go={migrate} />;
  if (state.stage === "database")
    return (
      <Page art="f-tale2" colour="aqua" step="Step 1 of 3" title="Make the tables">
        <p>
          Supabase answers, and the keys work. What is left is to make Cascade’s own tables in it.
          Their names begin with cr_, so they can live beside another app’s.
        </p>
        {trouble && (
          <p className="setup-trouble" role="alert">
            {trouble}
          </p>
        )}
        {manual && (
          <div className="sql">
            <p>
              There is no automatic way in. Paste this in Supabase’s SQL editor, run it, and come
              back.
            </p>
            <textarea
              readOnly
              value={manual}
              rows={6}
              aria-label="SQL to paste"
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="act"
              onClick={() => void navigator.clipboard?.writeText(manual)}
            >
              Copy it
            </button>
          </div>
        )}
        <Go onClick={() => void migrate()}>{manual ? "I have run it" : "Set up the database"}</Go>
      </Page>
    );
  if (state.stage === "pin") return <ChoosePin done={look} />;
  return <Choose />;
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
        src={`/board/${art}.webp`}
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
const Go = ({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <div className="setup-go">
    <button type="button" {...rest}>
      {children}
    </button>
  </div>
);

function Connect({
  state,
  trouble,
  go,
}: {
  state: SetupState;
  trouble: string | null;
  go: () => Promise<void>;
}) {
  const [fields, setFields] = useState(EMPTY);
  // What was found, and what the fields held when it was asked: it says nothing of a value that
  // was typed or pasted since.
  const [tried, setTried] = useState<{ fields: Fields; checks: ConnectResponse["checks"] }>({
    fields: EMPTY,
    checks: [],
  });
  const turn = useRef(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const fixed: Record<keyof Fields, boolean> = {
    supabase_url: state.from_env.supabase_url,
    anon_key: state.from_env.anon_key,
    service_role_key: state.from_env.service_role_key,
    database_url: state.from_env.database_url,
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
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setSaid(null);
          send(false)
            .then(async (r) => {
              if (r.ok) return go();
              setSaid(r.checks.find((c) => !c.ok)?.message ?? "It does not work yet.");
            })
            .catch((error: Error) => setSaid(error.message))
            .finally(() => setBusy(false));
        }}
      >
        {FIELDS.map(([name, label, placeholder, ids]) => {
          const mine = tried.checks.filter((c) => ids.includes(c.id));
          const filled =
            fixed[name] || (fields[name].trim() !== "" && fields[name] === tried.fields[name]);
          const bad = filled ? mine.find((c) => !c.ok) : undefined;
          const good = filled && mine.length > 0 && !bad;
          return (
            <label key={name}>
              {label}
              <span data-bad={bad ? "" : undefined}>
                <input
                  // Never a password field: a browser would fill it, and offer to keep it.
                  type={name === "supabase_url" ? "url" : "text"}
                  className={name === "supabase_url" ? undefined : "hidden-letters"}
                  autoCorrect="off"
                  placeholder={fixed[name] ? "Set by the server" : placeholder}
                  disabled={fixed[name]}
                  value={fields[name]}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={bad ? `${name}-says` : undefined}
                  aria-invalid={bad ? true : undefined}
                  onChange={(e) => setFields((f) => ({ ...f, [name]: e.target.value }))}
                  onBlur={left}
                />
                {good && <Icon name="check" size={20} width={2.4} />}
              </span>
              {bad && <small id={`${name}-says`}>{bad.message}</small>}
            </label>
          );
        })}
        <p className="setup-note">
          Kept encrypted on your server. Each one is tried as soon as you leave the field.
        </p>
        {(said || trouble) && (
          <p className="setup-trouble" role="alert">
            {said ?? trouble}
          </p>
        )}
        <Go type="submit" disabled={busy}>
          {busy ? "Trying them" : "Set up the database"}
        </Go>
      </form>
    </Page>
  );
}

function ChoosePin({ done }: { done: () => Promise<void> }) {
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [wrong, setWrong] = useState(0);
  const [busy, setBusy] = useState(false);
  const again = first !== null;
  const start = (said: string | null) => {
    setFirst(null);
    setPin("");
    setTrouble(said);
    if (said) setWrong((n) => n + 1);
  };
  const send = async (value: string) => {
    if (busy) return;
    if (!again) {
      setFirst(value);
      setPin("");
      return setTrouble(null);
    }
    if (value !== first) return start("Those didn’t match. Start again.");
    setBusy(true);
    try {
      await ask("POST", "/setup/pin", { pin: value, confirm: value });
      await ask("POST", "/auth/pin", {
        pin: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      note("pin-length", value.length);
      forgetSession();
      await forgetDevice();
      await done();
    } catch (error) {
      start((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <Page
      art="b-scp"
      colour="aqua"
      step="Step 2 of 3"
      title={again ? "Enter it again" : "Choose a PIN"}
      sheet={130}
    >
      <PinSays trouble={trouble}>
        {again ? "Just to be sure." : "6 to 12 digits. It opens Cascade on every device."}
      </PinSays>
      <PinPad
        label={again ? "The same PIN again" : "New PIN"}
        value={pin}
        change={(value) => {
          setPin(value);
          setTrouble(null);
        }}
        send={(value) => void send(value)}
        busy={busy}
        wrong={wrong}
      />
      <div className="setup-go pin-go">
        {again && (
          <Round
            label="Back"
            size={56}
            bg="var(--sheet)"
            disabled={busy}
            onClick={() => start(null)}
          >
            <Icon name="back" />
          </Round>
        )}
        <button type="button" disabled={pin.length < 6 || busy} onClick={() => void send(pin)}>
          {again ? "Set the PIN" : "Continue"}
        </button>
      </div>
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
const STEP_NAMES = {
  wiki: "Wikipedia indexed",
  scp: "SCP pages indexed",
  tale: "SCP tales indexed",
  episodes: "Episodes listed",
} as const;
const STEP_COLOURS: Record<string, string> = {
  "Wikipedia indexed": "peri",
  "SCP pages indexed": "rose",
  "SCP tales indexed": "lil",
  "Episodes listed": "but",
  "The first cards cut": "pis",
};

function Choose() {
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
    if (library.ready >= 20 || library.done) {
      const id = setTimeout(() => location.assign("/"), 1400);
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
    const list = [
      ...library.steps.map((s) => ({
        title: STEP_NAMES[s.id],
        done: s.state === "done" || s.state === "failed",
      })),
      { title: "The first cards cut", done: library.ready >= 20 || library.done },
    ];
    return (
      <Layers
        title="Setting the table"
        says={
          library.steps.some((s) => s.state === "failed")
            ? "One source did not answer. It is tried again by itself."
            : "About a minute, the first time only."
        }
        list={list}
      />
    );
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
      step="Step 3 of 3, after your PIN"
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
      <Go disabled={busy || !Object.values(on).some(Boolean)} onClick={() => void fill()}>
        Fill my table
      </Go>
    </Page>
  );
}

/** Sheets of paper, one for each piece of work, laid from the bottom up as it is done. */
function Layers({ title, says, list }: { title: string; says: string; list: readonly LayerOf[] }) {
  const COLOURS = ["peri", "lil", "rose", "apr", "but"];
  const done = list.filter((l) => l.done).length;
  // The one being worked on has been laid down, and has no tick yet.
  const laid = Math.min(list.length, done + 1);
  return (
    <main className="layers" aria-label={title}>
      <h1>{title}</h1>
      <p role="status">{says}</p>
      <div className="layers-stack" style={{ "--count": list.length } as React.CSSProperties}>
        <div className="layers-boat" style={{ transform: `translateY(${-(laid - 1) * 92}px)` }}>
          <Boat scale={1.2} />
        </div>
        {list
          .map((l, i) => ({ ...l, i }))
          .reverse()
          .map(({ title: name, done: ok, i }) => (
            <div
              key={name}
              className="layer-sheet"
              data-laid={i < laid || undefined}
              style={{ bottom: `${i * 92}px` }}
            >
              <Edge
                seed={3 + i}
                height={30}
                parts={2 + (i % 2)}
                fill={`var(--${STEP_COLOURS[name] ?? COLOURS[i % 5]})`}
              />
              <div style={{ background: `var(--${STEP_COLOURS[name] ?? COLOURS[i % 5]})` }}>
                <span>{name}</span>
                <span className="tick-in" data-on={ok || undefined}>
                  <Icon name="check" size={26} width={2.6} />
                </span>
              </div>
            </div>
          ))}
      </div>
    </main>
  );
}
