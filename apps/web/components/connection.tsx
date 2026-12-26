// The connection, watched: this device, the server and Supabase as three shores, and what goes
// over the water between them. It is read once a second, and only while it is on the screen.
import { megabytes, plural } from "@cascade/shared";
import type {
  ConnectResponse,
  Connection as Connected,
  MigrateResponse,
  Traffic,
} from "@cascade/shared/api";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { type Asked, watch } from "@/lib/client/watch";
import { move } from "@/lib/motion";
import { Manual } from "./manual";
import { Boat, Icon, Water } from "./paper";
import { PanelHead, usePanel } from "./panel";
import { isWide } from "./table";

const ASK = 3000;
const HOUR = 36e5;
const REST = "color-mix(in srgb, var(--peri) 62%, var(--sheet))";

// ── how it is said ─────────────────────────────────────────────────────────
function long(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}\u00a0s`;
  if (s < 3600) return `${Math.round(s / 60)}\u00a0min`;
  return s < 172_800 ? `${Math.round(s / 3600)}\u00a0h` : `${Math.round(s / 86_400)}\u00a0days`;
}
const ago = (at: number, now: number) => (now - at < 1500 ? "now" : `${long(now - at)}\u00a0ago`);
const took = (ms: number) => (ms < 1000 ? `${ms}\u00a0ms` : `${(ms / 1000).toFixed(1)}\u00a0s`);
const size = (n: number) => (n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);
const time = (at: number, seconds = true) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
  });

const TOLD: Record<string, string> = {
  "cr_states finished": "A story was finished",
  "cr_states removed": "A story was removed",
  "cr_states saved": "A story was saved",
  "cr_states open": "A story was read on",
  "cr_states table": "A story came to Browse",
  cr_listens: "An episode moved on",
  cr_sources: "A source was changed",
  cr_settings: "A setting was changed",
};
const NAMES: [RegExp, string][] = [
  [/^\/sync/, "What changed"],
  [/^\/items/, "Texts"],
  [/^\/table\/deal/, "New things for Browse"],
  [/^\/catalogue\/fetch/, "A story from the library"],
  [/^\/catalogue/, "The library’s titles"],
  [/^\/episodes/, "An episode"],
  [/^\/sources/, "A source"],
  [/^\/auth\/session/, "The session"],
  [/^\/(setup|connection)/, "The connection"],
  [/^\/storage/, "What the server holds"],
  [/^\/(devices|tokens)/, "Devices and keys"],
];
function what({ method, path, about }: Asked): string {
  if (method === "LIVE") {
    const [table = "", state = "", ...device] = path.split(" ");
    const said = TOLD[`${table} ${state}`] ?? TOLD[table] ?? "Something was changed";
    return device.join("") ? `${said} on ${device.join(" ").trim()}` : said;
  }
  if (about) return about === 1 ? "1 thing you did" : `${about} things you did`;
  return NAMES.find(([test]) => test.test(path))?.[1] ?? path;
}
const failed = (a: Asked) => a.status !== null && (a.status === 0 || a.status >= 500);

/** The last thing that went wrong on either side of the server, if it is not long ago. */
function lastTrouble(traffic: Traffic | null, now: number) {
  const asked = watch.log.filter((a) => a.status !== null);
  const mine = asked.findLast(failed);
  const found: { at: number; title: string; over: number | null }[] = [];
  if (mine)
    found.push({
      at: mine.at,
      title: mine.status ? `The server answered ${mine.status}` : "The server was not reached",
      over: asked.find((a) => a.at > mine.at && !failed(a))?.at ?? null,
    });
  const theirs = traffic?.supabase.trouble;
  if (theirs) found.push({ at: theirs.at, title: theirs.message, over: theirs.over });
  const last = found.sort((a, b) => b.at - a.at)[0];
  return last && now - last.at < HOUR ? last : null;
}

export function Connection() {
  const app = useApp();
  const { backend } = app;
  const panel = usePanel("connection");
  const signal = useView((v) => v.signal);
  const waiting = useStore((s) => s.waiting);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [facts, setFacts] = useState<Connected | null>(null);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(Date.now);

  const look = useCallback(
    () => void backend.call<Connected>("GET", "/setup/connection").then(setFacts, () => {}),
    [backend],
  );
  useEffect(look, [look]);
  useEffect(() => {
    let asking = false;
    let asked = 0;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (asking || Date.now() - asked < ASK - 100) return;
      asking = true;
      asked = Date.now();
      backend
        .call<Traffic>("GET", "/connection")
        .then((t) => {
          setSkew((asked + Date.now()) / 2 - t.now);
          setTraffic(t);
        })
        .catch(() => setTraffic((t) => t && { ...t, supabase: { ...t.supabase, answers: false } }))
        .finally(() => {
          asking = false;
          setNow(Date.now());
        });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [backend]);

  const wide = isWide();
  const asked = watch.log.filter((a) => a.status !== null);
  const last = asked.at(-1);
  const there = signal && last !== undefined && last.status !== 0;
  const answers = there && (traffic?.supabase.answers ?? facts?.reachable ?? true);
  const recent = (traffic?.supabase.recent ?? []).filter((r) => r.ok);
  const average = recent.length
    ? Math.round(recent.reduce((sum, r) => sum + r.ms, 0) / recent.length)
    : null;
  const behind = facts?.reachable && (facts.schema_version ?? 0) < facts.latest_version;
  const { live, notes } = watch;
  const devices = traffic?.devices;
  const trouble = lastTrouble(traffic, now);
  const says = !there
    ? "The server is not reached"
    : !answers
      ? "Supabase does not answer"
      : behind
        ? "The tables are behind"
        : !live.on
          ? "All is well, changes come a little later"
          : "All is well";
  const lag = recent.at(-1)?.ms;

  return (
    <div className="panel" ref={panel} role="dialog" aria-modal="true" aria-label="Connection">
      <div className="page watched">
        <PanelHead title="Connection">
          <span className="head-says" role="status">
            {says}
          </span>
        </PanelHead>
        <Shores
          first={there ? took(last.ms) : "No answer"}
          second={!there ? "" : answers ? (lag === undefined ? "" : took(lag)) : "No answer"}
          asked={watch.requests}
          passed={traffic?.supabase.requests ?? 0}
        />
        <div className="tiles">
          <Tile
            colour="peri"
            name="Supabase"
            state={answers ? "well" : "bad"}
            value={!there ? "Not known" : answers ? "Reachable" : "No answer"}
            says={
              !there
                ? "Only the server can say"
                : !answers
                  ? "Asked again every 3\u00a0s"
                  : lag === undefined
                    ? "Asking"
                    : `${lag}\u00a0ms, on average\u00a0${average}`
            }
          />
          <Tile
            colour="aqua"
            name="Live changes"
            state={live.on && there ? "well" : "wait"}
            value={live.on && there ? "Connected" : "Away"}
            says={
              live.heard
                ? `${live.heard} heard, last ${ago(live.last, now)}`
                : live.on
                  ? "None heard yet"
                  : "Asked every 30\u00a0s instead"
            }
          />
          <Tile
            colour="pis"
            name="To send"
            state={waiting ? "wait" : "well"}
            value={waiting ? `${waiting} waiting` : "All sent"}
            says={
              notes.sent ? `${notes.sent} sent, last ${ago(notes.last, now)}` : "Nothing sent yet"
            }
          />
          <Tile
            colour="lil"
            name="Devices"
            state={devices && devices.in_step < devices.signed_in ? "wait" : "well"}
            value={
              !devices
                ? "Not known"
                : devices.in_step === devices.signed_in
                  ? `${devices.in_step} in step`
                  : `${devices.in_step} of ${devices.signed_in} in step`
            }
            says={
              Math.abs(skew) < 30_000
                ? "Clocks agree"
                : `This clock is ${long(Math.abs(skew))} ${skew > 0 ? "fast" : "slow"}`
            }
          />
        </div>
        <Times asked={asked} traffic={traffic} wide={wide} />
        <Section title="Requests, live" says="newest first" area="log">
          <Log now={now} wide={wide} />
        </Section>
        {trouble && (
          <div className="went-wrong">
            <strong>
              {trouble.at ? ago(trouble.at, now) : ""}: {trouble.title}
            </strong>
            {trouble.over
              ? `Asked again after ${long(trouble.over - trouble.at)}, and it did. Nothing was lost.`
              : "It is asked again by itself. What you do meanwhile waits here."}
          </div>
        )}
        <Held />
        <Section title="Where it is kept" area="kept">
          <Kept
            facts={facts}
            traffic={traffic}
            now={now}
            look={look}
            behind={behind === true}
            report={() => report({ says, facts, traffic, now, waiting })}
          />
        </Section>
      </div>
    </div>
  );
}

const Section = ({
  title,
  says,
  area,
  children,
}: {
  title: string;
  says?: string;
  area: string;
  children: ReactNode;
}) => (
  <section className="watch" style={{ gridArea: area }}>
    <header>
      <h2>{title}</h2>
      {says && <span>{says}</span>}
    </header>
    {children}
  </section>
);

// ── three shores ───────────────────────────────────────────────────────────
const ISLES = [
  ["pis", 0.42],
  ["but", 0.5],
  ["lil", 0.46],
] as const;
function Shores({
  first,
  second,
  asked,
  passed,
}: {
  first: string;
  second: string;
  asked: number;
  passed: number;
}) {
  const wide = isWide();
  const here = place();
  return (
    <div className="shores">
      <Water
        period={390}
        amplitude={9}
        height={150}
        width={1600}
        fill={REST}
        seconds={26}
        top={0}
      />
      {ISLES.map(([colour, height], i) => (
        <svg
          key={colour}
          className="isle"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ left: `${i * 37.5}%`, height: `${height * 100}%` }}
          aria-hidden
        >
          <path d="M0 100C12 55 20 12 42 10C62 6 74 50 100 100Z" fill={`var(--${colour})`} />
        </svg>
      ))}
      <Strait at={0} says={first} trips={asked} scale={wide ? 0.62 : 0.46} />
      <Strait at={1} says={second} trips={passed} scale={wide ? 0.62 : 0.46} />
      <Water
        className="near"
        period={195}
        amplitude={6}
        height={90}
        width={1600}
        fill="var(--peri)"
        seconds={15}
        top={0}
      />
      {[
        wide ? `This ${here}` : here[0]?.toUpperCase() + here.slice(1),
        wide ? "Your server" : "Server",
        "Supabase",
      ].map((name, i) => (
        <span key={name} className="shore" style={{ left: `${i * 37.5}%` }}>
          {name}
        </span>
      ))}
    </div>
  );
}
/** A boat goes over with each question, and is back with its answer. */
function Strait({
  at,
  says,
  trips,
  scale,
}: {
  at: number;
  says: string;
  trips: number;
  scale: number;
}) {
  const ferry = useRef<HTMLDivElement>(null);
  const going = useRef<Animation | null>(null);
  useEffect(() => {
    if (!trips || going.current?.playState === "running") return;
    const far = { transform: `translateX(calc(100% - ${Math.round(64 * scale)}px))` };
    going.current = move(
      ferry.current,
      [
        { transform: "none" },
        { ...far, offset: 0.44 },
        { ...far, offset: 0.54 },
        { transform: "none" },
      ],
      { duration: 2600, easing: "ease-in-out", calm: [{}, {}] },
    );
  }, [trips, scale]);
  return (
    <div className="strait" style={{ left: `${25 + at * 37.5}%` }}>
      <strong>{says}</strong>
      <div ref={ferry}>
        <Boat scale={scale} />
      </div>
    </div>
  );
}

function Tile({
  colour,
  name,
  state,
  value,
  says,
}: {
  colour: string;
  name: string;
  state: "well" | "wait" | "bad";
  value: string;
  says: string;
}) {
  return (
    <div style={{ background: `var(--${colour})` }}>
      <p>
        <i data-state={state} />
        {name}
      </p>
      <strong>{value}</strong>
      <p>{says}</p>
    </div>
  );
}

// ── how long answers take ──────────────────────────────────────────────────
function Times({
  asked,
  traffic,
  wide,
}: {
  asked: readonly Asked[];
  traffic: Traffic | null;
  wide: boolean;
}) {
  const [theirs, setTheirs] = useState(false);
  const count = wide ? 40 : 28;
  const mine = asked.map((a) => ({ ms: a.ms, ok: !failed(a) }));
  const list = (theirs ? (traffic?.supabase.recent ?? []) : mine).slice(-count);
  const slowest = Math.max(0, ...list.filter((r) => r.ok).map((r) => r.ms));
  // One that took very long does not make all the others look alike.
  const sorted = list.map((r) => r.ms).sort((a, b) => a - b);
  const top = Math.max(120, Math.min(slowest, 5 * (sorted[Math.floor(sorted.length / 2)] ?? 0)));
  const t = theirs ? traffic?.supabase : watch;
  return (
    <Section
      title="How long answers take"
      says={slowest ? `slowest ${took(slowest)}` : undefined}
      area="times"
    >
      <div className="segments two" role="group" aria-label="Between which two">
        {(wide
          ? ["You to the server", "The server to Supabase"]
          : ["To the server", "To Supabase"]
        ).map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={theirs === (i === 1)}
            onClick={() => setTheirs(i === 1)}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className="bars"
        role="img"
        aria-label={`The last ${list.length} answers. The slowest took ${took(slowest)}.`}
      >
        {Array.from({ length: count }, (_, i) => {
          const one = list[i - (count - list.length)];
          const part = !one ? 0 : one.ok ? Math.max(0.05, 0.94 * Math.min(1, one.ms / top)) : 0.94;
          return (
            <i key={i}>
              <i
                data-failed={(one && !one.ok) || undefined}
                style={{
                  transform: `translateY(${(1 - part) * 100}%)`,
                  opacity: one && !one.ok ? 1 : 0.3 + (0.7 * i) / count,
                }}
              />
            </i>
          );
        })}
      </div>
      <dl className="sums">
        {[
          ["Requests", t?.requests.toLocaleString("en-US")],
          ["Failed", t?.failed.toLocaleString("en-US")],
          ["Sent", t && size(t.sent)],
          ["Received", t && size(t.received)],
        ].map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value ?? ""}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** Its own questions about the connection are not worth a line. */
const worth = (a: Asked) => !/^\/(setup\/)?connection/.test(a.path);
function Log({ now, wide }: { now: number; wide: boolean }) {
  const list = watch.log.filter(worth).slice(-6).reverse();
  if (!list.length) return <p className="about">Nothing yet. It shows here as it happens.</p>;
  return (
    <ol className="log">
      {list.map((a) => (
        <li key={`${a.at}${a.path}${a.ms}`} data-failed={failed(a) || undefined}>
          <span>{time(a.at, wide)}</span>
          {wide && <span>{a.method[0] + a.method.slice(1).toLowerCase()}</span>}
          <strong>{what(a)}</strong>
          {wide && <span>{a.status || ""}</span>}
          <span>{a.status === null ? ago(a.at, now) : a.status ? took(a.ms) : "No answer"}</span>
        </li>
      ))}
    </ol>
  );
}

// ── what this device holds ─────────────────────────────────────────────────
function Held() {
  const app = useApp();
  const store = useStore((s) => s);
  const { all, lasting } = useLive(app.shelf.live, (s) => s);
  const [room, setRoom] = useState<StorageEstimate | null>(null);
  const audio = app.shelf.bytes();
  useEffect(() => {
    if (app.backend.demo) return setRoom({ usage: 171e6, quota: 41e9 });
    void navigator.storage?.estimate?.().then(setRoom, () => {});
  }, [app, audio]);
  const here = [...all.values()].filter((d) => d.step === "here").length;
  const rows: [string, string][] = [
    ["Stories", String(store.items.size)],
    ["Their texts", String(store.texts.size)],
    ["Episodes known", String(store.episodes.size)],
    ["Downloads", here ? `${here}, ${megabytes(audio)}` : "0"],
    ["Places heard", String([...store.listens.values()].filter((l) => l.second > 0).length)],
    ["Waiting to go", String(store.waiting)],
  ];
  return (
    <Section title={`On this ${place()}`} area="held">
      <dl className="held">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="about">
        {room?.usage && room.quota
          ? `${megabytes(room.usage)} of ${Math.round(room.quota / 1e9)} GB. `
          : ""}
        {lasting === false
          ? "The browser may clear it when it runs short."
          : "The browser keeps it."}
      </p>
    </Section>
  );
}

// ── where it is kept, and trying it ────────────────────────────────────────
function Kept({
  facts,
  traffic,
  now,
  look,
  behind,
  report,
}: {
  facts: Connected | null;
  traffic: Traffic | null;
  now: number;
  look: () => void;
  behind: boolean;
  report: () => string;
}) {
  const app = useApp();
  const { call } = app.backend;
  const [busy, setBusy] = useState<"test" | "migrate" | null>(null);
  const [checks, setChecks] = useState<ConnectResponse["checks"] | null>(null);
  const [sql, setSql] = useState<string | null>(null);
  const run = async (name: "test" | "migrate", act: () => Promise<string | null>) => {
    setBusy(name);
    try {
      const said = await act();
      if (said) app.say(said);
    } catch (error) {
      app.say((error as Error).message);
    }
    setBusy(null);
    look();
  };
  const test = () =>
    run("test", async () => {
      const { checks } = await call<ConnectResponse>("POST", "/setup/connect", {
        check_only: true,
      });
      setChecks(checks);
      return null;
    });
  const update = () =>
    run("migrate", async () => {
      const answer = await call<MigrateResponse>("POST", "/setup/migrate");
      if (!answer.ok && answer.method === "manual") setSql(await call<string>("GET", "/setup/sql"));
      if (!answer.ok) throw new Error(answer.message);
      setSql(null);
      return answer.applied.length ? "The tables are up to date now" : "The tables were up to date";
    });
  const copy = () =>
    void navigator.clipboard.writeText(report()).then(
      () => app.say("Copied. There are no keys in it."),
      () => app.say("This browser does not let it be copied."),
    );
  if (!facts) return <p className="about">Asking the server.</p>;
  const jobs = [...(traffic?.jobs ?? [])]
    .sort((a, b) => b.next - a.next)
    .flatMap(({ name, at, next, ok }) =>
      name === "tidy"
        ? [`Tidied at ${time(at, false)}`]
        : name === "feeds"
          ? [ok ? `next feeds in ${long(Math.max(0, next - now))}` : "the last feeds went wrong"]
          : [],
    );
  const cards: [string, string][] = [
    [facts.supabase_url, "Where everything is kept"],
    [
      facts.schema_version === null
        ? "The tables’ version is not known"
        : `Tables at version ${facts.schema_version} of ${facts.latest_version}`,
      behind
        ? "They are behind. Update them below"
        : `They update themselves, ${facts.has_database_url ? "straight in Postgres" : "through Supabase"}`,
    ],
    facts.secret_from === "env"
      ? ["Key in the environment", "Encrypts what the server keeps"]
      : ["Key in the data folder", "APP_SECRET in the environment is safer"],
    [
      traffic ? `Up for ${long(now - traffic.since)}` : "Asking",
      [`Version ${facts.version}`, jobs.join(", ")].filter(Boolean).join(". "),
    ],
  ];
  if (facts.reset_pin_env)
    cards.push(["RESET_PIN is still set", "Take it away: the next start clears your PIN"]);
  return (
    <>
      <ul className="kept">
        {cards.map(([name, says]) => (
          <li key={says}>
            <strong>{name}</strong>
            <span>{says}</span>
          </li>
        ))}
      </ul>
      {checks && (
        <ul className="lines">
          {checks.map((c) => (
            <li key={c.id}>
              <span>
                <strong>{c.label}</strong>
                <small>{c.hint ? `${c.message} ${c.hint}` : c.message}</small>
              </span>
              <Icon name={c.ok ? "check" : "x"} size={20} width={2.4} />
            </li>
          ))}
        </ul>
      )}
      {sql && <Manual sql={sql} />}
      <div className="buttons">
        <button type="button" className="act" disabled={busy !== null} onClick={() => void test()}>
          {busy === "test" ? "Trying" : "Test the connection"}
        </button>
        {(behind || sql) && (
          <button
            type="button"
            className="act"
            disabled={busy !== null}
            onClick={() => void update()}
          >
            {busy === "migrate" ? "Working" : sql ? "I have run it" : "Update the tables"}
          </button>
        )}
        <button type="button" className="act quiet" onClick={copy}>
          Copy a report
        </button>
      </div>
    </>
  );
}

/** All of it as text, for whoever is asked for help. */
function report({
  says,
  facts,
  traffic,
  now,
  waiting,
}: {
  says: string;
  facts: Connected | null;
  traffic: Traffic | null;
  now: number;
  waiting: number;
}): string {
  const lines = [
    `Cascade ${facts?.version ?? ""}, ${new Date(now).toISOString()}`,
    `State: ${says}`,
    facts &&
      `Tables ${facts.schema_version} of ${facts.latest_version}, Supabase ${facts.reachable ? "answers" : "does not answer"}`,
    `This device: ${plural(watch.requests, "request")}, ${watch.failed} failed, ${size(watch.sent)} sent, ${size(watch.received)} received`,
    `Live changes: ${watch.live.on ? "connected" : "away"}, ${watch.live.heard} heard`,
    `To send: ${waiting} waiting, ${watch.notes.sent} sent`,
    traffic &&
      `Server: up ${long(now - traffic.since)}, ${plural(traffic.listening, "phone")} listening, ${plural(traffic.supabase.requests, "request")} to Supabase, ${traffic.supabase.failed} failed`,
    traffic?.supabase.trouble &&
      `Last trouble: ${new Date(traffic.supabase.trouble.at).toISOString()} ${traffic.supabase.trouble.message}`,
    ...(traffic?.jobs ?? []).map(
      (j) => `Job ${j.name}: ${new Date(j.at).toISOString()} ${j.ok ? "well" : "failed"}`,
    ),
    "",
    ...watch.log
      .slice(-40)
      .map(
        (a) =>
          `${new Date(a.at).toISOString()} ${a.method} ${a.path.split("?")[0]} ${a.status ?? ""} ${a.ms} ms`,
      ),
  ];
  return lines.filter((l) => l !== null && l !== undefined).join("\n");
}
