// The player: the paper drifts while it plays and settles when it stops; the river shows the
// parts of the episode and how far it is heard.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clock } from "@cascade/shared";
import { close, onLeave, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { partsOf } from "@/lib/client/player";
import { EASE, ease, move, ms, over } from "@/lib/motion";
import { Choices, Sheet } from "./menu";
import { Edge, Icon, Pause, Play, Round, Water } from "./paper";
import { ACT_COLOURS, LargeRiver, Skip } from "./river";
import { isWide } from "./table";

const SPEEDS = [1, 1.2, 1.5, 1.7, 2, 0.8];
const WAVES = [
  ["#F6D98B", 52, 390, 26],
  ["#F3B68C", 112, 195, 21],
  ["#E58C86", 172, 390, 18],
  ["#A9DBDA", 226, 195, 15],
] as const;

export function PlayerSheet() {
  const app = useApp();
  const { player, shelf } = app;
  const state = useLive(player.live, (p) => p);
  const speed = useStore((s) => s.settings.speed);
  const all = useLive(shelf.live, (s) => s.all);
  const signal = useView((v) => v.signal);
  const { episode, playing, waiting, second, duration, sleep, ask, trouble } = state;
  const page = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const [sleeping, setSleeping] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);

  // ── coming up, and going down under a finger ─────────────────────────────
  useLayoutEffect(() => {
    move(page.current, [{ transform: "translateY(100%)" }, { transform: "none" }], {
      duration: ms("settle"),
      easing: EASE.calm,
    });
    page.current?.focus({ preventScroll: true });
  }, []);
  const at = useRef(0);
  useEffect(
    () =>
      onLeave("player", () =>
        over(
          move(
            page.current,
            [{ transform: `translateY(${at.current}px)` }, { transform: "translateY(105%)" }],
            {
              duration: 340,
              easing: EASE.inOut,
              fill: "forwards",
              calm: [{ opacity: 1 }, { opacity: 0 }],
            },
          ),
        ),
      ),
    [],
  );
  const drag = useRef<{ y: number; t: number } | null>(null);
  const pull = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (isWide() || (e.target as Element).closest("button")) return;
      drag.current = { y: e.clientY, t: e.timeStamp };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!drag.current || !page.current) return;
      at.current = Math.max(0, e.clientY - drag.current.y);
      page.current.style.transform = `translateY(${at.current}px)`;
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d || !page.current) return;
      const fast = at.current / Math.max(1, e.timeStamp - d.t) > 0.6;
      if (at.current > 140 || (fast && at.current > 30)) return close();
      move(page.current, [{ transform: `translateY(${at.current}px)` }, { transform: "none" }], {
        duration: ms("remove"),
      });
      page.current.style.transform = "";
      at.current = 0;
    },
  };

  // ── the paper drifts, and settles ────────────────────────────────────────
  const moving = playing || (waiting && !trouble);
  const wasMoving = useRef<boolean | null>(null);
  useEffect(() => {
    const animations = [...(art.current?.querySelectorAll(".water") ?? [])].flatMap((el) =>
      el.getAnimations(),
    );
    if (wasMoving.current === moving) return;
    for (const a of animations) {
      if (wasMoving.current === null) a.updatePlaybackRate(moving ? 1 : 0);
      else ease(a, moving ? 1 : 0);
    }
    wasMoving.current = moving;
  }, [moving]);

  const parts = useMemo(() => partsOf(episode, duration), [episode, duration]);
  if (!episode) return null;
  const now = scrub ?? second;
  const current = parts.findIndex((p) => now >= p.from && now < p.to);
  const download = all.get(episode.number);
  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] as number;
  const colour = (i: number) => ACT_COLOURS[i % ACT_COLOURS.length];

  return (
    <div
      className="player"
      ref={page}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${episode.title}`}
    >
      <div className="player-art art" ref={art} aria-hidden>
        {WAVES.map(([fill, top, period, seconds]) => (
          <Water
            key={top}
            fill={fill}
            top={top}
            period={period}
            amplitude={17}
            height={330}
            width={isWide() ? 1100 : 480}
            seconds={seconds}
            className="cut"
          />
        ))}
      </div>
      <div className="player-pull" {...pull} />
      <div className="player-top">
        <Round label="Close player" onClick={close}>
          <Icon name="down" />
        </Round>
        <div>
          <button
            type="button"
            className="pill"
            aria-label={`Speed ${speed}. Change to ${next}`}
            onClick={() => app.settings({ speed: next })}
          >
            {speed}×
          </button>
          <Round
            label={sleep ? "Sleep timer is on" : "Sleep timer"}
            aria-pressed={sleep !== null}
            onClick={() => setSleeping(true)}
          >
            <Icon name="moon" />
          </Round>
        </div>
      </div>
      <div className="player-sheet">
        <Edge seed={9} parts={2} fill="var(--ground)" />
        <div>
          <h1>{episode.title}</h1>
          <p className="from">This American Life, episode {episode.number}</p>
          <LargeRiver
            label="Where you are in the episode"
            lengths={parts.map((p) => p.minutes)}
            second={now}
            duration={duration}
            onSeek={(part, last) => {
              if (!duration) return;
              if (!last) return setScrub(part * duration);
              setScrub(null);
              player.seek(part * duration);
            }}
          />
          <div className="times">
            <span>{clock(now)}</span>
            <span>-{clock(Math.max(0, duration - now))}</span>
          </div>
          {ask && (
            <div className="ask" role="group" aria-label="Where to carry on">
              <span>Carry on from</span>
              <button type="button" onClick={() => player.seek(ask.here)}>
                {clock(ask.here)}
              </button>
              <span>or</span>
              <button type="button" onClick={() => player.seek(ask.there)}>
                {clock(ask.there)}
              </button>
            </div>
          )}
          {(trouble ||
            (download && download.step !== "here") ||
            (!download && !app.backend.demo)) && (
            <p className="player-says" role="status">
              {download && download.step !== "here" ? (
                <>
                  {download.step === "coming"
                    ? `Coming to this ${place()}, ${Math.round(download.part * 100)}%. It plays meanwhile.`
                    : download.step === "server"
                      ? "The server is getting it. A minute or two."
                      : (download.message ?? "Waiting for signal.")}
                </>
              ) : (
                <>
                  {trouble ?? `Not on this ${place()}.`}
                  {signal && !download && (
                    <button type="button" onClick={() => shelf.get(episode.number)}>
                      Download
                    </button>
                  )}
                </>
              )}
            </p>
          )}
          <div className="acts">
            {parts.map((part, i) => {
              const on = i === current;
              const f = Math.max(0, Math.min(1, (now - part.from) / (part.to - part.from)));
              return (
                <button
                  key={i}
                  type="button"
                  data-on={on || undefined}
                  data-past={f === 1 || undefined}
                  aria-current={on || undefined}
                  data-long={part.title.length > 40 || undefined}
                  style={{ background: `var(--${colour(i)})` }}
                  onClick={() => {
                    player.seek(part.from + 0.5);
                    if (!playing) void player.play();
                  }}
                >
                  {f > 0 && <span className="act-heard" style={{ transform: `scaleX(${f})` }} />}
                  <span>{part.title}</span>
                  <span>
                    {on
                      ? `${clock(now - part.from)} of ${Math.round(part.minutes)}`
                      : `${Math.round(part.minutes)} min`}
                  </span>
                </button>
              );
            })}
            {!parts.length && episode.summary && <p className="summary">{episode.summary}</p>}
          </div>
          <div className="controls">
            <Round label="Back 15 seconds" size={52} onClick={() => player.by(-15)}>
              <Skip seconds={15} />
            </Round>
            <button
              type="button"
              className="play"
              aria-label={playing || waiting ? "Pause" : "Play"}
              data-playing={playing || waiting || undefined}
              onClick={() =>
                playing || waiting ? player.pause() : void app.listenTo(episode.number)
              }
            >
              <span>
                <Pause size={32} />
              </span>
              <span>
                <Play size={34} />
              </span>
            </button>
            <Round label="Forward 30 seconds" size={52} onClick={() => player.by(30)}>
              <Skip seconds={30} forward />
            </Round>
          </div>
        </div>
      </div>
      {sleeping && (
        <Sheet
          title={sleep ? "Stops by itself" : "Stop by itself"}
          close={() => setSleeping(false)}
        >
          <Choices
            close={() => setSleeping(false)}
            list={[
              ...(sleep
                ? [
                    {
                      icon: "x" as const,
                      label: "Do not stop",
                      says:
                        "at" in sleep
                          ? `It would in ${Math.max(1, Math.round((sleep.at - Date.now()) / 60000))} min`
                          : "It would at the end of this part",
                      colour: "apr",
                      act: () => player.setSleep(null),
                    },
                  ]
                : []),
              ...[15, 30, 45].map((m, i) => ({
                icon: "moon" as const,
                label: `In ${m} minutes`,
                says: "Your place is kept",
                colour: ["peri", "lil", "rose"][i] as string,
                act: () => player.setSleep({ at: Date.now() + m * 60000 }),
              })),
              {
                icon: "check" as const,
                label: parts.length ? "At the end of this part" : "At the end",
                says: parts[current]?.title ?? "Of the episode",
                colour: "pis",
                act: () => player.setSleep({ end: parts[current]?.to ?? duration }),
              },
            ]}
          />
        </Sheet>
      )}
    </div>
  );
}

/** On a wide window what is playing stays in reach along the bottom. */
export function DeskPlayer({ openPlayer }: { openPlayer: () => void }) {
  const app = useApp();
  const { episode, playing, waiting, second, duration } = useLive(app.player.live, (p) => p);
  const parts = useMemo(() => partsOf(episode, duration), [episode, duration]);
  const [scrub, setScrub] = useState<number | null>(null);
  if (!episode) return null;
  const now = scrub ?? second;
  const act = parts.find((p) => now >= p.from && now < p.to);
  return (
    <section className="desk-player" aria-label="Player">
      <Round
        label={playing || waiting ? "Pause" : "Play"}
        size={54}
        bg="var(--desk-play)"
        fg="#25243F"
        onClick={() =>
          playing || waiting ? app.player.pause() : void app.listenTo(episode.number)
        }
      >
        {playing || waiting ? <Pause size={26} /> : <Play size={26} />}
      </Round>
      <button type="button" className="desk-name" onClick={openPlayer}>
        <strong>{episode.title}</strong>
        <span>{act?.title ?? `This American Life, episode ${episode.number}`}</span>
      </button>
      <LargeRiver
        width={560}
        height={60}
        label="Where you are in the episode"
        lengths={parts.map((p) => p.minutes)}
        second={now}
        duration={duration}
        onSeek={(part, last) => {
          if (!duration) return;
          if (!last) return setScrub(part * duration);
          setScrub(null);
          app.player.seek(part * duration);
        }}
      />
      <span className="desk-left">-{clock(Math.max(0, duration - now))}</span>
    </section>
  );
}
