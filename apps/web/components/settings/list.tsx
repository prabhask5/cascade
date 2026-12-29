// Settings: one list, and a page of its own for what needs more than a switch.
import type { ApiToken, Device, Source } from "@cascade/shared/api";
import { useEffect, useState } from "react";
import type { App } from "@/lib/client/app";
import { enterDemo } from "@/lib/client/demo-switch";
import { useApp, useStore } from "@/lib/client/go";
import { place } from "@/lib/client/place";
import { isNight } from "@/lib/client/theme";
import { VERSION } from "@/lib/version";
import { heldInWords, useHeld } from "./here";
import { setLock } from "./lock-setting";
import { Row, SetPage, SwitchRow, useServerList } from "./parts";

const AFTER: Record<number, string> = {
  0: "at once",
  60: "after a minute away",
  300: "after five minutes away",
  3600: "after an hour away",
};

/** "Wikipedia, SCP, tales and 2 feeds": what is switched on. */
export function sourcesInWords(sources: readonly Source[]): string {
  const on = sources.filter((s) => s.enabled && !s.removed);
  const feeds = on.filter((s) => s.kind === "feed").length;
  const all = [
    on.some((s) => s.kind.startsWith("wiki")) && "Wikipedia",
    on.some((s) => s.kind === "scp-page") && "SCP",
    on.some((s) => s.kind.startsWith("scp") && s.kind !== "scp-page") && "tales",
    feeds && `${feeds} ${feeds === 1 ? "feed" : "feeds"}`,
  ].filter((name): name is string => Boolean(name));
  if (!all.length) return "Nothing is switched on";
  const words = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
  return (words as string).replace(/^./, (c) => c.toUpperCase());
}
/** "This one and 2 others". */
export function devicesInWords(devices: readonly Device[]): string {
  const others = devices.filter((device) => !device.current).length;
  return others
    ? `This one and ${others === 1 ? "one other" : `${others} others`}`
    : "Only this one";
}

/** What the phone does by itself: a choice that is the same is no choice of its own. */
export function flipNight(app: App): void {
  const system = matchMedia("(prefers-color-scheme: dark)").matches;
  const night = !isNight(app.store.snapshot.settings.theme);
  app.settings({ theme: night === system ? "system" : night ? "night" : "day" });
}

export function Settings() {
  const app = useApp();
  const { backend } = app;
  const { theme, lock_after_s: after = null } = useStore((s) => s.settings);
  const sources = useStore((s) => s.sources);
  const held = useHeld();
  const devices = useServerList<Device>("devices", async () =>
    backend.call<{ devices: Device[] }>("GET", "/devices").then((r) => r.devices),
  ).lines;
  const tokens = useServerList<ApiToken>("tokens", async () =>
    backend.call<{ tokens: ApiToken[] }>("GET", "/tokens").then((r) => r.tokens),
  ).lines;
  // The device may change to its own night while this is open.
  const [, again] = useState(0);
  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const turned = () => again((n) => n + 1);
    dark.addEventListener("change", turned);
    return () => dark.removeEventListener("change", turned);
  }, []);
  return (
    <SetPage layer="settings" title="Settings">
      <SwitchRow
        name="Night"
        about={`Follows your ${place()} unless you change it.`}
        on={isNight(theme)}
        flip={() => flipNight(app)}
      />
      <Row name="Sources" about={sourcesInWords(sources)} to="sources" />
      <Row name={`On this ${place()}`} about={heldInWords(held)} to="here" />
      <Row name="Looks" about="The size of the text" to="looks" />
      <SwitchRow
        name="Lock"
        about={`Asks for your passcode ${AFTER[after ?? 300] ?? AFTER[300]}.`}
        on={after !== null}
        flip={() => void setLock(app, after === null ? 300 : null)}
      />
      <Row name="Passcode" about="Change it, passkeys, and how soon it asks" to="passcode" />
      <Row
        name="Devices"
        about={devices?.length ? devicesInWords(devices) : "Where you are signed in"}
        to="devices"
      />
      <Row
        name="API tokens"
        about={
          tokens?.length
            ? `${tokens.length} in use`
            : tokens
              ? "None yet"
              : "For your iPhone app or a script"
        }
        to="tokens"
      />
      <Row name="Connection" about="Your Supabase, and what goes over the wire" to="connection" />
      <Row
        name="Bring in and take out"
        about="Feeds as OPML, and everything as one file"
        to="files"
      />
      {!backend.demo && (
        <Row name="Demo mode" about="Invented things, to show somebody.">
          <button
            type="button"
            className="small-key"
            aria-label="Open the demo"
            onClick={() => void enterDemo()}
          >
            Open
          </button>
        </Row>
      )}
      <Row name="About" about={`Version ${VERSION}, API`} to="about" />
    </SetPage>
  );
}
