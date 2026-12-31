// The pages behind the settings that are short.
import type {
  ApiToken,
  Device,
  Export,
  Instance,
  OpmlResponse,
  Passkey,
  Settings,
} from "@cascade/shared/api";
import { type ReactNode, useEffect, useState } from "react";
import { ask, Refused } from "@/lib/client/api";
import { deviceName } from "@/lib/client/device";
import { useApp, useStore } from "@/lib/client/go";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { countFailure, readLock, updateLock } from "@/lib/client/lock";
import { addPasskey, canHavePasskeys, readPasskeys, removePasskey } from "@/lib/client/passkey";
import { place } from "@/lib/client/place";
import { signOutEverywhere, signOutHere } from "@/lib/client/sign-out";
import { checkVerifier, warm } from "@/lib/client/verifier";
import { close } from "@/lib/client/go";
import { dayInWords, whenInWords } from "@/lib/client/words";
import { VERSION } from "@/lib/version";
import { Choosing, type NotNow, type Refusal } from "../choosing";
import { NOT_THAT } from "../keys";
import { Icon } from "../paper";
import type { Refused as Kept } from "@cascade/local";
import { decide } from "@cascade/local/elsewhere";
import { useWaits, WaitKey } from "../waits";
import { setLock } from "./lock-setting";
import { Copies, Row, ServerList, SetPage, useServerList } from "./parts";

const AWAY = "Your server knows them, and it can’t be reached just now.";
/** Keeps the place of what is said, so that nothing moves when it comes. */
const Said = ({ children }: { children: ReactNode }) => (
  <p className="note" role="status">
    {children}
  </p>
);

// ── looks ──────────────────────────────────────────────────────────────────
const THEMES = [
  ["system", "phone"],
  ["day", "Day"],
  ["night", "Night"],
] as const;
export function Looks() {
  const app = useApp();
  const { theme, text_size: size } = useStore((s) => s.settings);
  const set = (n: number) => app.settings({ text_size: Math.max(15, Math.min(27, n)) });
  return (
    <SetPage layer="looks" title="Looks">
      <div className="segments three" role="group" aria-label="Day or night">
        {THEMES.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={theme === id}
            onClick={() => app.settings({ theme: id })}
          >
            {id === "system" ? `As the ${place()}` : text}
          </button>
        ))}
      </div>
      <h2>The size of the text</h2>
      <Row name={`${size} points`} about="In stories, on every device">
        <span className="size-keys" role="group" aria-label="Text size">
          <button
            type="button"
            className="small-key"
            aria-label="Smaller"
            disabled={size <= 15}
            onClick={() => set(size - 2)}
          >
            <Icon name="minus" size={18} width={2.2} />
          </button>
          <button
            type="button"
            className="small-key"
            aria-label="Larger"
            disabled={size >= 27}
            onClick={() => set(size + 2)}
          >
            <Icon name="plus" size={18} width={2.2} />
          </button>
        </span>
      </Row>
      <p className="size-sample">
        At the edge of Taylor Glacier, in one of the driest valleys on Earth, a slow red stream runs
        out of the ice.
      </p>
    </SetPage>
  );
}

// ── the passcode ───────────────────────────────────────────────────────────
const AFTER = [
  ["0", "At once"],
  ["60", "A minute"],
  ["300", "Five minutes"],
  ["3600", "An hour"],
  ["never", "Never"],
] as const;
export function PasscodePage() {
  const app = useApp();
  const after = String(useStore((s) => s.settings.lock_after_s ?? "never"));
  return (
    <SetPage layer="passcode" title="Passcode">
      <p className="say">It opens Cascade on every device.</p>
      <Row
        name="Change it"
        about="6 to 12 digits. It asks for the one you have first."
        to="new-passcode"
      />
      <Row name="Ask for it" about="When you come back after">
        <label className="small-key">
          {AFTER.find(([value]) => value === after)?.[1]}
          <Icon name="down" size={14} width={2.6} />
          <select
            aria-label="Ask for it when you come back after"
            value={after}
            onChange={(event) =>
              void setLock(
                app,
                event.target.value === "never"
                  ? null
                  : (Number(event.target.value) as Settings["lock_after_s"]),
              )
            }
          >
            {AFTER.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </Row>
      <Passkeys />
      <p className="note">
        Forgotten your passcode? Start the container once with <code>RESET_PASSCODE=1</code>.
      </p>
      <p className="note">
        The lock keeps other eyes off this {place()}, with no signal too. It is not encryption.
      </p>
    </SetPage>
  );
}
function Passkeys() {
  const app = useApp();
  const { lines, read, away } = useServerList<Passkey>("passkeys", readPasskeys);
  const [waits, wait] = useWaits();
  const [said, setSaid] = useState("");
  const add = async () => {
    if (waits) return;
    setSaid("");
    try {
      await wait("add", async () => {
        if (await addPasskey(deviceName())) await read();
      });
    } catch (error) {
      setSaid(error instanceof Refused ? error.message : "It could not be added. Try again.");
    }
  };
  const remove = async (passkey: Passkey) => {
    const isSure = await app.ask({
      question: "Remove this passkey?",
      about: "It no longer opens Cascade. Your passcode does.",
      verb: "Remove it",
    });
    if (!isSure) return;
    try {
      await wait(passkey.id, async () => {
        await removePasskey(passkey.id);
        setSaid("");
        await read();
      });
    } catch {
      setSaid("It could not be removed. Try again.");
    }
  };
  return (
    <>
      <h2>Passkeys</h2>
      <ServerList what="passkeys" label="Passkeys" lines={lines}>
        {(passkey) => (
          <Row
            name={passkey.name}
            about={
              <>
                Added {dayInWords(passkey.created_at)},{" "}
                {passkey.last_used_at
                  ? `used ${whenInWords(passkey.last_used_at)}`
                  : "not used yet"}
                {/* One of another address opens nothing here. */}
                {passkey.host !== location.hostname && `, for ${passkey.host}`}
              </>
            }
          >
            <WaitKey
              className="small-key"
              waits={waits === passkey.id}
              doing="Removing"
              aria-label={`Remove: ${passkey.name}`}
              onClick={() => void remove(passkey)}
            >
              Remove
            </WaitKey>
          </Row>
        )}
      </ServerList>
      {canHavePasskeys() && (
        <WaitKey
          className="key"
          style={{ marginTop: 14 }}
          waits={waits === "add"}
          doing="Adding it"
          onClick={() => void add()}
        >
          <Icon name="plus" size={18} width={2.2} />
          Add a passkey
        </WaitKey>
      )}
      <Said>
        {said ||
          (away
            ? AWAY
            : "Face ID, Touch ID or a security key. A passkey is optional: the passcode always works too.")}
      </Said>
    </>
  );
}

export function NewPasscode() {
  const app = useApp();
  const [lock] = useState(readLock);
  useEffect(warm, []);
  /** The device knows the passcode as the lock does, and counts the wrong ones as the lock does. */
  const isNow = async (passcode: string): Promise<NotNow | undefined> => {
    const { until = 0 } = readLock() ?? {};
    if (until > Date.now()) return { until };
    // Without one of its own to compare with, the server says it at the end.
    if (!lock || lock.stale || (await checkVerifier(passcode, lock.verifier))) {
      updateLock({ fails: 0, until: 0 });
      return undefined;
    }
    const ms = countFailure();
    return ms > 0 ? { until: Date.now() + ms } : { said: NOT_THAT };
  };
  const change = async (passcode: string, current: string): Promise<Refusal | undefined> => {
    try {
      await app.backend.call("POST", "/auth/passcode/change", {
        current,
        passcode,
        confirm: passcode,
      });
    } catch (error) {
      if (!(error instanceof Refused))
        return { said: "Your server can’t be reached. It is as it was.", ask: "again" };
      if (error.code === "unauthorized") return { said: NOT_THAT, ask: "now" };
      return { said: error.message, ask: error.retryAfter ? "now" : "fresh" };
    }
    await keepPasscode(passcode);
    close();
    app.say("The passcode is changed.");
    return undefined;
  };
  return (
    <SetPage layer="new-passcode" title="Change the passcode" className="full">
      <Choosing
        first="now"
        now={lock?.length ?? 6}
        words={{
          now: ["Your passcode now", "The one you open Cascade with"],
          fresh: ["A new one", "Six digits, or more"],
          again: ["Once more", "So that it is the one you meant"],
        }}
        onNow={isNow}
        onChosen={change}
      />
    </SetPage>
  );
}

// ── devices ────────────────────────────────────────────────────────────────
export function Devices() {
  const app = useApp();
  const { backend } = app;
  const waiting = useStore((s) => s.waiting);
  const [said, setSaid] = useState("");
  const [waits, wait] = useWaits();
  const { lines, read, away } = useServerList<Device>("devices", () =>
    backend.call<{ devices: Device[] }>("GET", "/devices").then((r) => r.devices),
  );
  const signOut = async (device: Device) => {
    const isSure = await app.ask({
      question: `Sign out ${device.name}?`,
      about: "It has to sign in again to come back.",
      verb: "Sign out",
    });
    if (!isSure) return;
    try {
      await wait(device.id, async () => {
        await backend.call("DELETE", `/devices/${device.id}`);
        setSaid(`${device.name} is signed out.`);
        await read();
      });
    } catch (error) {
      setSaid(
        error instanceof Refused
          ? error.message
          : "Your server can’t be reached. Nothing was signed out.",
      );
    }
  };
  const leave = async (everywhere: boolean) => {
    if (waits) return;
    const lost = waiting
      ? ` ${waiting === 1 ? "One thing has" : `${waiting} things have`} not been sent yet, and would be lost.`
      : "";
    const isSure = await app.ask(
      everywhere
        ? {
            question: "Sign out everywhere?",
            about: `Every device is signed out, this one too. Tokens go on working.${lost}`,
            verb: "Sign out",
          }
        : {
            question: "Sign out here?",
            about: `Your stories are taken off this ${place()}. They stay in your Supabase.${lost}`,
            verb: "Sign out",
          },
    );
    if (!isSure) return;
    try {
      await wait(everywhere ? "everywhere" : "here", () =>
        (everywhere ? signOutEverywhere : signOutHere)(app),
      );
    } catch {
      setSaid("Your server can’t be reached. Nothing was signed out.");
    }
  };
  return (
    <SetPage layer="devices" title="Devices">
      <ServerList what="devices" label="Signed-in devices" lines={lines}>
        {(device) => (
          <Row
            name={device.name}
            about={device.current ? "Here now" : `Last seen ${whenInWords(device.last_seen_at)}`}
          >
            {device.current ? (
              <span className="this-one">This one</span>
            ) : (
              <WaitKey
                className="small-key"
                waits={waits === device.id}
                doing="Signing out"
                aria-label={`Sign out: ${device.name}`}
                onClick={() => void signOut(device)}
              >
                Sign out
              </WaitKey>
            )}
          </Row>
        )}
      </ServerList>
      <div className="two" style={{ marginTop: 20 }}>
        <WaitKey
          className="key"
          waits={waits === "here"}
          doing="Signing out"
          onClick={() => void leave(false)}
        >
          Sign out here
        </WaitKey>
        <WaitKey
          className="key"
          waits={waits === "everywhere"}
          doing="Signing out"
          onClick={() => void leave(true)}
        >
          Sign out everywhere
        </WaitKey>
      </div>
      <Said>{said || (away ? AWAY : "Tokens go on working. Stop them under API tokens.")}</Said>
    </SetPage>
  );
}

// ── tokens ─────────────────────────────────────────────────────────────────
const APP = "iPhone app";
/** What an app or a script signs in with. It is shown once, beside the address, which is all that an
 *  iPhone app asks for; after that only its first letters are. */
export function Tokens() {
  const app = useApp();
  const { backend } = app;
  const [name, setName] = useState("");
  const [made, setMade] = useState<{ name: string; token: string }>();
  const [waits, wait] = useWaits();
  const [said, setSaid] = useState("");
  const { lines, read, away } = useServerList<ApiToken>("tokens", () =>
    backend.call<{ tokens: ApiToken[] }>("GET", "/tokens").then((r) => r.tokens),
  );
  const make = async () => {
    if (waits) return;
    const called = name.trim() || APP;
    try {
      const { token } = await wait("make", () =>
        backend.call<{ token: string }>("POST", "/tokens", { name: called }),
      );
      setSaid("");
      setName("");
      setMade({ name: called, token });
      document
        .querySelector('.panel[aria-label="API tokens"] .page')
        ?.scrollTo({ top: 0, behavior: "smooth" });
      await read();
    } catch (error) {
      setSaid(
        error instanceof Refused
          ? error.message
          : "Your server can’t be reached. No token was made.",
      );
    }
  };
  const stop = async (token: ApiToken) => {
    const isSure = await app.ask({
      question: `Stop “${token.name}”?`,
      about: "Whatever uses it is shut out at once.",
      verb: "Stop it",
    });
    if (!isSure) return;
    try {
      await wait(token.id, async () => {
        await backend.call("DELETE", `/tokens/${token.id}`);
        // One that was stopped is of no use to anybody.
        if (made && token.hint && made.token.startsWith(token.hint)) setMade(undefined);
        await read();
      });
    } catch (error) {
      return setSaid(
        error instanceof Refused ? error.message : "Your server can’t be reached. It goes on.",
      );
    }
    setSaid("");
  };
  return (
    <SetPage layer="tokens" title="API tokens">
      <p className="say">
        For your iPhone app, a Shortcut or a script. Whoever has one can read and change everything
        here.
      </p>
      {made && (
        <div className="panel-box" role="group" aria-label="The new token">
          <strong>For {made.name === APP ? `the ${APP}` : made.name}</strong>
          <p>
            {made.name === APP ? "Type both into the app once. " : ""}The token is shown only now.
          </p>
          <Copies name="Address">{location.origin}</Copies>
          <Copies name="Token">{made.token}</Copies>
        </div>
      )}
      <ServerList what="tokens" label="API tokens" lines={lines}>
        {(token) => (
          <Row
            name={token.name}
            about={`${token.hint}…, ${token.last_used_at ? `used ${dayInWords(token.last_used_at)}` : "never used"}`}
          >
            <WaitKey
              className="small-key"
              waits={waits === token.id}
              doing="Stopping"
              aria-label={`Stop it: ${token.name}`}
              onClick={() => void stop(token)}
            >
              Stop it
            </WaitKey>
          </Row>
        )}
      </ServerList>
      <form
        style={{ marginTop: 14 }}
        onSubmit={(event) => {
          event.preventDefault();
          void make();
        }}
      >
        <label className="entry">
          What is the new one for?
          <span>
            <input
              value={name}
              maxLength={80}
              placeholder={APP}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </span>
        </label>
        <WaitKey type="submit" className="key main" waits={waits === "make"} doing="Making it">
          Make a token
        </WaitKey>
      </form>
      <Said>{said || (away ? AWAY : "")}</Said>
    </SetPage>
  );
}

// ── in and out ─────────────────────────────────────────────────────────────
function download(name: string, text: string, type: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
const FilePick = ({
  accept,
  take,
  busy,
  name,
}: {
  accept: string;
  take: (text: string) => void;
  busy: boolean;
  name: string;
}) => (
  <label className="small-key file" data-waits={busy || undefined}>
    {busy ? "Working" : "Choose"}
    <input
      type="file"
      accept={accept}
      disabled={busy}
      aria-label={name}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void file.text().then(take);
      }}
    />
  </label>
);
export function Files() {
  const app = useApp();
  const { call } = app.backend;
  const [busy, wait] = useWaits();
  const run = async (name: string, act: () => Promise<string | null>) => {
    try {
      const said = await wait(name, act);
      void app.sync.kick();
      if (said) app.say(said);
    } catch (error) {
      app.say((error as Error).message);
    }
  };
  const Save = ({ name, act }: { name: string; act: () => Promise<string | null> }) => (
    <WaitKey
      className="small-key"
      aria-label={name}
      waits={busy === name}
      doing="Working"
      disabled={busy !== null && busy !== name}
      onClick={() => void run(name, act)}
    >
      Save
    </WaitKey>
  );
  return (
    <SetPage layer="files" title="Bring in and take out">
      <p className="say">Your feeds as OPML, and everything you did as one file.</p>
      <h2>Take out</h2>
      <Row name="Your feeds" about="As OPML, for any reader">
        <Save
          name="Take out your feeds"
          act={async () => {
            download(
              "cascade-feeds.opml",
              await call<string>("GET", "/sources/opml"),
              "text/x-opml",
            );
            return null;
          }}
        />
      </Row>
      <Row name="Everything" about="Stories, episodes, places and settings">
        <Save
          name="Take out everything"
          act={async () => {
            const all = await call<Export>("GET", "/export");
            download(
              `cascade-${all.exported_at.slice(0, 10)}.json`,
              JSON.stringify(all),
              "application/json",
            );
            return null;
          }}
        />
      </Row>
      <h2>Bring in</h2>
      <Row name="Feeds" about="An OPML file from another reader">
        <FilePick
          name="Bring in feeds"
          accept=".opml,.xml,text/xml"
          busy={busy === "opml"}
          take={(opml) =>
            void run("opml", async () => {
              const r = await call<OpmlResponse>("POST", "/sources/opml", { opml });
              return `${r.added} added${r.already ? `, ${r.already} were here` : ""}${r.failed.length ? `, ${r.failed.length} not found` : ""}.`;
            })
          }
        />
      </Row>
      <Row name="Everything" about="A file you took out of here">
        <FilePick
          name="Bring everything back"
          accept=".json,application/json"
          busy={busy === "import"}
          take={(text) =>
            void run("import", async () => {
              let all: unknown;
              try {
                all = JSON.parse(text);
              } catch {
                throw new Error("That is not a file from here.");
              }
              const r = await call<{ items: number; listens: number; sources: number }>(
                "POST",
                "/import",
                all,
              );
              return `${r.items} stories, ${r.listens} episodes and ${r.sources} feeds brought back.`;
            })
          }
        />
      </Row>
      <p className="note">What is here stays: the later of the two is kept.</p>
    </SetPage>
  );
}

// ── about ──────────────────────────────────────────────────────────────────
const SOURCE = "https://github.com/prabhask5/cascade";
export function About() {
  const [server, setServer] = useState<string>();
  useEffect(() => {
    ask<Instance>("GET", "/instance").then(
      (now) => setServer(now.version),
      () => {},
    );
  }, []);
  return (
    <SetPage layer="about" title="About">
      <p className="say">Good things to read and hear, all here before you go underground.</p>
      <dl className="facts" style={{ marginBottom: 14 }}>
        <div>
          <dt>Version</dt>
          <dd>{VERSION}</dd>
        </div>
        {/* An app that is open stays the one it was, when the server has a new one. */}
        {server !== undefined && server !== VERSION && (
          <div>
            <dt>On your server</dt>
            <dd>{server}</dd>
          </div>
        )}
      </dl>
      <a className="row" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
        <span>
          <strong>The API</strong>
          <small>What a program can ask of Cascade, described for programs</small>
        </span>
        <Icon name="next" size={22} width={2} />
      </a>
      <a className="row" href={SOURCE} target="_blank" rel="noreferrer">
        <span>
          <strong>The source</strong>
          <small>{SOURCE.replace("https://", "")}, under the MIT licence</small>
        </span>
        <Icon name="next" size={22} width={2} />
      </a>
      <p className="note">
        Wikipedia texts are CC BY-SA 4.0, SCP texts CC BY-SA 3.0; each names its author. Episodes
        are for your own listening.
      </p>
    </SetPage>
  );
}

// ── what was not taken ─────────────────────────────────────────────────────
/** What the server refused, with its reason: kept here until it is tried again, or let go. */
export function NotTaken() {
  const app = useApp();
  const { refused, items, episodes } = useStore((s) => s);
  const words = ({ note }: Kept): string => {
    const title =
      "item" in note
        ? (items.get(note.item)?.title ?? "A story")
        : "number" in note
          ? (episodes.get(note.number)?.title ?? `Episode ${note.number}`)
          : "";
    switch (note.kind) {
      case "done":
        return `${title}: finished`;
      case "remove":
        return `${title}: removed`;
      case "keep":
        return `${title}: ${note.kept ? "saved" : "out of Saved"}`;
      case "heard":
        return `${title}: ${note.heard ? "heard" : "not heard"}`;
      case "list":
        return `${title}: ${note.on ? "on" : "off"} My list`;
      case "settings":
        return "A setting";
      default:
        return title;
    }
  };
  return (
    <SetPage layer="refused" title="Not taken">
      <p className="say">
        {refused.length
          ? "Your server refused these. They are kept here until you decide."
          : "There is nothing here any more."}
      </p>
      <ul className="set-list">
        {refused.map((each) => (
          <li key={each.note.id}>
            <Row name={words(each)} about={`${each.why} ${dayInWords(each.at)}`}>
              <button
                type="button"
                className="small-key"
                onClick={() => {
                  void decide(app.store, each, true);
                  void app.sync.kick();
                }}
              >
                Try again
              </button>
              <button
                type="button"
                className="small-key"
                aria-label={`Let it go: ${words(each)}`}
                onClick={() => void decide(app.store, each, false)}
              >
                <Icon name="x" size={16} width={2.4} />
              </button>
            </Row>
          </li>
        ))}
      </ul>
    </SetPage>
  );
}
