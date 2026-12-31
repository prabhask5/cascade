// The connection, watched: this device, the server and Supabase as three shores, and what goes over
// the water between them. It is read once a second, and only while it is on the screen.
import { megabytes, plural } from "@cascade/shared";
import type {
  Connection as Connected,
  ConnectionTest,
  MigrateResponse,
  Traffic,
} from "@cascade/shared/api";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { copy, NOT_COPIED } from "@/lib/client/copy";
import { useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { type Asked, watch } from "@/lib/client/watch";
import { move } from "@/lib/motion";
import { VERSION } from "@/lib/version";
import { Manual } from "../manual";
import { shake, wait } from "../keys";
import { Boat, Icon, Water } from "../paper";
import { isWide } from "../table";
import { Soon, useWaits, WaitKey } from "../waits";
import "./connection.css";
import { SetPage } from "./parts";

const ASK = 3000;
/** Columns that stand side by side. */
const COLUMNS = 24;
const REST = "color-mix(in srgb, var(--peri) 62%, var(--sheet))";

// ── how it is said ─────────────────────────────────────────────────────────
function long(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}\u00a0s`;
  if (s < 3600) return `${Math.round(s / 60)}\u00a0min`;
  return s < 172_800 ? `${Math.round(s / 3600)}\u00a0h` : `${Math.round(s / 86_400)}\u00a0days`;
}
/** Not to the second: what changes by itself all the time is not read. */
function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (!at) return "none yet";
  if (s < 5) return "just now";
  if (s < 60) return `${Math.floor(s / 5) * 5}\u00a0s ago`;
  if (s < 3600) return s < 120 ? "a minute ago" : `${Math.floor(s / 60)} minutes ago`;
  return s < 7200 ? "an hour ago" : `${Math.floor(s / 3600)} hours ago`;
}
const took = (ms: number) => (ms < 1000 ? `${ms}\u00a0ms` : `${(ms / 1000).toFixed(1)}\u00a0s`);
const size = (n: number) =>
  n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`;
const time = (at: number) => new Date(at).toLocaleTimeString("en-GB");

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

/** Its own questions about the connection are not worth a line. */
const worth = (a: Asked) => !/^\/(setup\/)?connection/.test(a.path);

interface Known {
  signal: boolean;
  there: boolean;
  answers: boolean;
  facts: Connected | null;
  refused: number;
}
/** The whole state in one sentence: that all is well, or the first thing that is not. */
function stateOf({ signal, there, answers, facts, refused }: Known): string {
  if (!signal) return "No signal. What you do is kept here, and sent when there is.";
  if (!there) return "Your server does not answer.";
  if (!answers) return "Your Supabase does not answer.";
  if (facts?.reset_passcode_env) return "RESET_PASSCODE is still set on your server.";
  if (facts && facts.schema_version !== facts.latest_version)
    return "The tables are older than this Cascade. Update them below.";
  if (refused) return `Your server refused ${plural(refused, "change")}.`;
  if (!watch.live.on) return "Live updates are not heard. Cascade asks by itself instead.";
  return facts ? "All is well." : "Having a look.";
}

export function Connection() {
  const app = useApp();
  const { backend } = app;
  const signal = useView((v) => v.signal);
  const store = useStore((s) => s);
  const { waiting, refused } = store;
  const { all } = useLive(app.shelf.live, (s) => s);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [facts, setFacts] = useState<Connected | null>(null);
  const [skew, setSkew] = useState<number | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);

  const look = useCallback(
    () => void backend.call<Connected>("GET", "/setup/connection").then(setFacts, () => {}),
    [backend],
  );
  useEffect(look, [look]);
  const isKnown = useRef(false);
  isKnown.current = facts !== null;
  useEffect(() => {
    void backend.used().then(setRoom, () => {});
  }, [backend]);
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
          // It did not answer as the page was opened, and does now.
          if (!isKnown.current) look();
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
  }, [backend, look]);

  const asked = watch.log.filter((a) => a.status !== null);
  const last = asked.at(-1);
  const there = signal && last !== undefined && last.status !== 0 && !last.proxy;
  const answers = there && (traffic?.supabase.answers ?? facts?.reachable ?? true);
  const times = (traffic?.supabase.recent ?? [])
    .filter((r) => r.ok)
    .map((r) => r.ms)
    .sort((a, b) => a - b);
  const usual = times[Math.floor(times.length / 2)];
  const { live, notes } = watch;
  const devices = traffic?.devices;
  const state = stateOf({ signal, there, answers, facts, refused: refused.length });
  const report = () => reportOf({ state, facts, traffic, usual, waiting, refused: refused.length });
  const theirs = traffic?.supabase.trouble;
  const wrongs = [
    ...asked.filter(failed).map((a) => ({
      at: a.at,
      name: what(a),
      why: a.status ? `It answered ${a.status}` : "Nothing answered",
    })),
    ...(theirs ? [{ at: theirs.at, name: "Your server and Supabase", why: theirs.message }] : []),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);
  const episodes = [...all.values()].filter((d) => d.step === "here").length;

  return (
    <SetPage layer="connection" title="Connection" className="watched">
      <p className="say" role="status">
        {state} This is what goes between this device and your Supabase.
      </p>
      <Shores
        first={there ? took(last.ms) : signal ? "No answer" : "No signal"}
        second={
          !there
            ? ""
            : answers
              ? usual === undefined
                ? ""
                : took(times.at(-1) ?? usual)
              : "No answer"
        }
        asked={watch.requests}
        passed={traffic?.supabase.requests ?? 0}
      />
      <dl className="dials">
        <Dial
          colour="peri"
          name="Database"
          says={
            !there && !signal
              ? "No signal"
              : !there
                ? "Not known"
                : answers
                  ? "Answers"
                  : "No answer"
          }
          is={answers ? "well" : "bad"}
        >
          {usual === undefined ? "nothing asked yet" : `in ${usual}\u00a0ms, usually`}
        </Dial>
        <Dial
          colour="aqua"
          name="Live updates"
          says={live.on && there ? "Listening" : "Not heard"}
          is={live.on && there ? "well" : "wait"}
        >
          {live.heard ? `${live.heard} heard, ${ago(live.last, now)}` : "none heard yet"}
        </Dial>
        <Dial
          colour="pis"
          name="To send"
          says={waiting ? `${waiting} waiting` : "Nothing"}
          is={waiting ? "wait" : "well"}
        >
          {notes.sent ? `${notes.sent} sent, ${ago(notes.last, now)}` : "nothing sent yet"}
        </Dial>
        <Dial
          colour="lil"
          name="Devices"
          says={
            !devices
              ? "Not known"
              : devices.signed_in === 1
                ? "Only this"
                : `${devices.signed_in} in all`
          }
          is={devices ? "well" : "wait"}
        >
          {devices && devices.in_step < devices.signed_in
            ? `${devices.in_step} up to date`
            : "signed in to it"}
        </Dial>
      </dl>

      <h2>How long it takes</h2>
      <Times asked={asked.filter(worth)} />
      <dl className="sums">
        {[
          ["Requests", watch.requests.toLocaleString("en-US")],
          ["Failed", watch.failed.toLocaleString("en-US")],
          ["Sent", size(watch.sent)],
          ["Received", size(watch.received)],
        ].map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <h2>The tape</h2>
      <Tape />

      <h2>On this {place()}</h2>
      <Facts
        all={[
          ["Stories", store.items.size.toLocaleString("en-US")],
          ["Texts", store.texts.size.toLocaleString("en-US")],
          ["Episodes", String(episodes)],
          ["Refused by your server", String(refused.length)],
          ["Room it takes", room === null ? "Your browser does not say" : megabytes(room)],
        ]}
      />
      <Supabase
        facts={facts}
        traffic={traffic}
        skew={skew}
        usual={usual}
        now={now}
        look={look}
        report={report}
      />
      {wrongs.length > 0 && (
        <>
          <h2>What went wrong</h2>
          <Facts all={wrongs.map((w) => [`${time(w.at)}, ${w.name}`, w.why])} />
        </>
      )}
    </SetPage>
  );
}

function Dial({
  colour,
  name,
  says,
  is,
  children,
}: {
  colour: string;
  name: string;
  says: string;
  is: "well" | "wait" | "bad";
  children: ReactNode;
}) {
  return (
    <div style={{ background: `var(--${colour})` }}>
      <dt>
        <i data-is={is} />
        {name}
      </dt>
      <dd>
        <strong>{says}</strong>
        <span>{children}</span>
      </dd>
    </div>
  );
}
const Facts = ({ all }: { all: readonly (readonly [string, ReactNode])[] }) => (
  <dl className="facts">
    {all.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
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

// ── how long answers take ──────────────────────────────────────────────────
/** A column is as tall as the root of its time: a slow answer does not flatten the others. */
const heightOf = (ms: number) => Math.max(0.06, Math.min(1, Math.sqrt(ms / 2500)));
function Times({ asked }: { asked: readonly Asked[] }) {
  const list = asked.slice(-COLUMNS);
  const times = list
    .filter((a) => !failed(a))
    .map((a) => a.ms)
    .sort((a, b) => a - b);
  const [first, last] = [times[0], times.at(-1)];
  return (
    <>
      <div className="cols" role="img" aria-label={`How long the last ${list.length} answers took`}>
        {Array.from({ length: COLUMNS }, (_, i) => {
          const one = list[i - (COLUMNS - list.length)];
          const part = !one ? 0 : failed(one) ? 1 : heightOf(one.ms);
          return (
            <i key={i}>
              <i
                data-wrong={(one && failed(one)) || undefined}
                style={{ transform: `translateY(${(1 - part) * 100}%)` }}
              />
            </i>
          );
        })}
      </div>
      <p className="note">
        {first === undefined || last === undefined
          ? "A column for each answer, as it comes."
          : times.length === 1
            ? `The one so far took ${took(first)}.`
            : `From ${first} to ${took(last)}, the last ${times.length}.`}
      </p>
    </>
  );
}

function Tape() {
  const list = watch.log.filter(worth).slice(-30).reverse();
  return (
    <div className="tape" tabIndex={0} role="region" aria-label="The last requests">
      {list.length === 0 && <p>Nothing has gone over it yet.</p>}
      <ol>
        {list.map((a) => (
          <li key={a.nth} data-wrong={failed(a) || undefined}>
            <time>{time(a.at)}</time>
            <em>{a.method}</em>
            <b>{what(a)}</b>
            <i>{a.status === null ? "" : a.status || "none"}</i>
            <i>{a.status === null ? "" : took(a.ms)}</i>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── the server's side, and trying it ───────────────────────────────────────
const CHECKS = [
  [["url"], "Reached it"],
  [["auth", "rest", "service"], "Both keys work"],
  [["live"], "Live updates are on"],
  [["tables"], "Tables are ready"],
] as const;
function Supabase({
  facts,
  traffic,
  skew,
  usual,
  now,
  look,
  report,
}: {
  facts: Connected | null;
  traffic: Traffic | null;
  skew: number | null;
  usual: number | undefined;
  now: number;
  look: () => void;
  report: () => string;
}) {
  const { call } = useApp().backend;
  const [busy, whileIt] = useWaits();
  const [said, setSaid] = useState("");
  const [is, setIs] = useState<Record<string, "well" | "wrong">>({});
  const [sql, setSql] = useState<string | null>(null);
  const keys = useRef<HTMLDivElement>(null);
  const checks = useRef<HTMLUListElement>(null);
  const behind = facts !== null && facts.schema_version !== facts.latest_version;
  const run = async (name: "test" | "tables", act: () => Promise<string>) => {
    if (busy) return;
    setSaid("");
    // What was found the last time is of the last time.
    setIs({});
    try {
      setSaid(await whileIt(name, act));
    } catch (error) {
      setSaid((error as Error).message);
      void shake(keys.current);
    }
    look();
  };
  const test = () =>
    run("test", async () => {
      const found = await call<ConnectionTest>("POST", "/connection/test");
      const all = [
        ...found.checks.map((c) => ({ id: c.id as string, ok: c.ok, message: c.message })),
        {
          id: "tables",
          ok: !behind,
          message: "The tables are older than this Cascade. Update them.",
        },
      ];
      for (const [i, [ids]] of CHECKS.entries()) {
        const mine = all.filter((c) => (ids as readonly string[]).includes(c.id));
        // What comes after one that failed may not have been looked at.
        if (!mine.length) continue;
        const ok = mine.every((c) => c.ok);
        setIs((now) => ({ ...now, [i]: ok ? "well" : "wrong" }));
        if (!ok) void shake(checks.current?.children[i] ?? null);
        await wait(280);
      }
      const wrong = all.find((c) => !c.ok);
      if (wrong) void shake(keys.current);
      return wrong ? wrong.message : "All of it works.";
    });
  const update = () =>
    run("tables", async () => {
      const made = await call<MigrateResponse>("POST", "/setup/migrate");
      if (!made.ok) {
        if (made.method !== "manual") throw new Error(made.message);
        setSql(await call<string>("GET", "/setup/sql"));
        return "Your server has no way in to do it by itself.";
      }
      setSql(null);
      const { length } = made.applied;
      return length === 0
        ? "The tables were up to date already."
        : `${length === 1 ? "One change was" : `${length} changes were`} made to the tables.`;
    });
  const off = skew === null ? null : Math.round(Math.abs(skew) / 1000);
  const jobs = [...(traffic?.jobs ?? [])].find((job) => job.name === "feeds");
  return (
    <>
      <h2>Your Supabase</h2>
      <Facts
        all={[
          ["Where it is", facts ? new URL(facts.supabase_url).host : <Soon />],
          [
            "From your server",
            !facts ? (
              <Soon />
            ) : !facts.reachable ? (
              "Does not answer"
            ) : usual === undefined ? (
              "Answers"
            ) : (
              `Answers in ${took(usual)}`
            ),
          ],
          [
            "Its tables",
            !facts ? (
              <Soon />
            ) : facts.schema_version === null ? (
              "Not known"
            ) : behind ? (
              `Version ${facts.schema_version} of ${facts.latest_version}`
            ) : (
              `Version ${facts.schema_version}, the newest`
            ),
          ],
          [
            "Kept up to date",
            !facts ? (
              <Soon />
            ) : facts.has_database_url ? (
              "By itself, in Postgres"
            ) : (
              "By itself, if Supabase lets it"
            ),
          ],
          [
            "The key to its keys",
            !facts ? <Soon /> : facts.secret_from === "env" ? "APP_SECRET" : "A file beside them",
          ],
          [
            "This device’s clock",
            off === null || skew === null ? (
              <Soon />
            ) : off <= 2 ? (
              "As your server’s"
            ) : (
              `${long(off * 1000)} ${skew > 0 ? "ahead" : "behind"}`
            ),
          ],
          [
            "Your server",
            traffic && facts ? (
              `Version ${facts.version}, up for ${long(now - traffic.since)}`
            ) : (
              <Soon />
            ),
          ],
          [
            "Your feeds",
            !jobs
              ? "Not asked yet"
              : jobs.ok
                ? `Asked ${ago(jobs.at, now)}`
                : "The last time went wrong",
          ],
        ]}
      />
      <ul className="checks" ref={checks} aria-label="Checks">
        {CHECKS.map(([, name], i) => (
          <li key={name} data-is={is[i]}>
            <i>
              <Icon name={is[i] === "wrong" ? "x" : "check"} size={16} width={3} />
            </i>
            {name}
          </li>
        ))}
      </ul>
      {/* Room is kept for what is said, so that nothing below it moves. */}
      <p className="note two-lines" role="status">
        {busy === "test" ? "Asking it" : busy === "tables" ? "Looking at the tables" : said}
      </p>
      <div className="two" ref={keys}>
        <WaitKey
          className="key"
          waits={busy === "test"}
          doing="Asking it"
          disabled={busy === "tables"}
          onClick={() => void test()}
        >
          Test it
        </WaitKey>
        <WaitKey
          className={behind ? "key main" : "key"}
          waits={busy === "tables"}
          doing="Looking"
          disabled={busy === "test"}
          onClick={() => void update()}
        >
          {sql ? "I have run it" : "Update the tables"}
        </WaitKey>
      </div>
      {sql && <Manual sql={sql} />}
      <button
        type="button"
        className="key"
        style={{ marginTop: 8 }}
        onClick={() =>
          void copy(report()).then((is) => setSaid(is ? "The report is copied." : NOT_COPIED))
        }
      >
        <Icon name="copy" size={20} width={2} />
        Copy a report
      </button>
      <p className="note">There are no keys in the report.</p>
    </>
  );
}

/** All of it as text, for whoever is asked for help: no key, no title, and nothing that was read. */
function reportOf({
  state,
  facts,
  traffic,
  usual,
  waiting,
  refused,
}: {
  state: string;
  facts: Connected | null;
  traffic: Traffic | null;
  usual: number | undefined;
  waiting: number;
  refused: number;
}): string {
  const now = Date.now();
  const iso = (at: number) => new Date(at).toISOString();
  const lines: (string | null | undefined | false)[] = [
    state,
    `Cascade: ${VERSION}, server ${facts?.version ?? "?"}`,
    `When: ${iso(now)}`,
    `Device: ${navigator.userAgent}`,
    `Tables: ${facts ? `version ${facts.schema_version ?? "?"} of ${facts.latest_version}` : "?"}`,
    `Supabase: ${facts?.reachable ? `answers, in ${usual ?? "?"} ms usually` : "no answer"}`,
    `Live updates: ${watch.live.on ? "on" : "off"}, ${watch.live.heard} heard`,
    `Requests: ${watch.requests}, ${watch.failed} failed, ${size(watch.sent)} sent, ${size(watch.received)} received`,
    `Waiting: ${waiting}, ${watch.notes.sent} sent, ${refused} refused`,
    traffic &&
      `Server: up ${long(now - traffic.since)}, ${traffic.listening} listening, ${traffic.supabase.requests} requests to Supabase, ${traffic.supabase.failed} failed`,
    traffic?.supabase.trouble &&
      `Last trouble: ${iso(traffic.supabase.trouble.at)} ${traffic.supabase.trouble.message}`,
    ...(traffic?.jobs ?? []).map((j) => `Job ${j.name}: ${iso(j.at)} ${j.ok ? "well" : "failed"}`),
    "",
    ...watch.log
      .slice(-40)
      .map((a) => `${iso(a.at)} ${a.method} ${a.path.split("?")[0]} ${a.status ?? ""} ${a.ms} ms`),
  ];
  return lines.filter((line) => typeof line === "string").join("\n");
}
