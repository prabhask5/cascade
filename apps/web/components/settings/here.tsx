// What this device holds, for where there is no signal; and what the server does.
import { megabytes, plural } from "@cascade/shared";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { installed } from "@/lib/client/device";
import { useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { Soon, useWaits, WaitKey } from "../waits";
import { SetPage } from "./parts";

export function useHeld() {
  const app = useApp();
  const items = useStore((s) => s.items);
  const texts = useStore((s) => s.texts);
  const { all, lasting } = useLive(app.shelf.live, (s) => s);
  const [bytes, setBytes] = useState<number | null>(null);
  const audio = app.shelf.bytes();
  const stories = [...items.values()].filter((i) => texts.has(i.id)).length;
  const episodes = [...all.values()].filter((d) => d.step === "here");
  useEffect(() => {
    void app.backend.used().then(
      (used) => used !== null && setBytes(Math.max(0, used - audio)),
      () => {},
    );
  }, [app, audio, stories]);
  return { stories, episodes, audio, bytes, lasting };
}
export const heldInWords = ({ stories, episodes, audio, bytes }: ReturnType<typeof useHeld>) =>
  [
    `${plural(stories, "story", "stories")} and ${plural(episodes.length, "episode")}`,
    bytes === null ? null : megabytes(bytes + audio),
  ]
    .filter(Boolean)
    .join(", ");

export function Here() {
  const app = useApp();
  const listens = useStore((s) => s.listens);
  const held = useHeld();
  const { stories, episodes, audio, bytes, lasting } = held;
  const heard = episodes.filter((d) => listens.get(d.number)?.heard);
  const whole = (bytes ?? 0) + audio;
  const [waits, wait] = useWaits();
  return (
    <SetPage layer="here" title={`On this ${place()}`}>
      <section className="holds">
        <div>
          <strong>For when there is no signal</strong>
          <strong>{bytes === null ? "" : megabytes(whole)}</strong>
        </div>
        <div className="holds-bar" aria-hidden>
          <span style={{ flex: Math.max(1, bytes ?? 1), background: "var(--peri)" }} />
          <span style={{ flex: Math.max(whole * 0.01, audio), background: "var(--but)" }} />
        </div>
        <div>
          <span>{plural(stories, "story", "stories")}</span>
          <span>{plural(episodes.length, "episode")}</span>
        </div>
      </section>
      <WaitKey
        className="key main"
        waits={waits !== null}
        doing="Fetching"
        onClick={() => {
          app.shelf.carryOn();
          void wait("ride", () => app.sync.kick()).then((ok) => {
            app.keepArt();
            app.say(
              ok
                ? `${app.store.snapshot.texts.size} stories are here for the ride.`
                : "No signal. What is here is here.",
            );
          });
        }}
      >
        Fetch now for a ride
      </WaitKey>
      {heard.length > 0 && (
        <button
          type="button"
          className="key"
          style={{ marginTop: 8 }}
          onClick={() => {
            for (const d of heard) app.shelf.drop(d.number);
            app.say(`${plural(heard.length, "episode")} cleared.`, () => {
              for (const d of heard) app.shelf.get(d.number);
            });
          }}
        >
          Clear {heard.length} heard
        </button>
      )}
      <p className="note">
        {lasting === false
          ? `This browser may clear what is kept here when it runs out of room. ${installed() ? "" : "On the Home Screen, Cascade is asked to keep it."}`
          : "An episode goes a day after you have heard it, unless you keep it."}
      </p>
      <Server />
    </SetPage>
  );
}

interface Held {
  episodes: { number: number; bytes: number }[];
  pictures_bytes: number;
  library_bytes: number;
}
function Server() {
  const app = useApp();
  const { backend } = app;
  const [held, setHeld] = useState<Held | null>(null);
  const look = useCallback(
    () => void backend.call<Held>("GET", "/storage").then(setHeld, () => {}),
    [backend],
  );
  // Not reached, it is asked again once there is a signal.
  const signal = useView((view) => view.signal);
  useEffect(() => void (signal && look()), [look, signal]);
  const [waits, wait] = useWaits();
  const bytes = held?.episodes.reduce((sum, e) => sum + e.bytes, 0) ?? 0;
  const fact = (value: string): ReactNode => (held ? value : <Soon />);
  return (
    <>
      <h2>On your server</h2>
      <dl className="facts">
        <div>
          <dt>Episodes</dt>
          <dd>{fact(bytes ? `${held?.episodes.length}, ${megabytes(bytes)}` : "None")}</dd>
        </div>
        <div>
          <dt>Pictures</dt>
          <dd>{fact(megabytes(held?.pictures_bytes ?? 0))}</dd>
        </div>
        <div>
          <dt>The SCP library</dt>
          <dd>{fact(megabytes(held?.library_bytes ?? 0))}</dd>
        </div>
      </dl>
      {bytes > 0 && (
        <WaitKey
          className="key"
          style={{ marginTop: 14 }}
          waits={waits !== null}
          doing="Clearing them"
          onClick={async () => {
            const isSure = await app.ask({
              question: "Clear its episodes?",
              about: "Your server fetches one again when you play it. What is here stays.",
              verb: "Clear them",
            });
            if (!isSure) return;
            await wait("clear", () => backend.call("DELETE", "/storage")).then(
              () => app.say("Your server’s episodes are cleared."),
              (error: Error) => app.say(error.message),
            );
            look();
          }}
        >
          Clear its episodes
        </WaitKey>
      )}
      <p className="note">An episode goes two weeks after your server fetched it.</p>
    </>
  );
}
