// The player: the paper drifts while it plays and settles when it stops; the river shows the
// parts of the episode and how far it is heard.
import { cutOut } from "@cascade/paper/cut";
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clock, megabytes } from "@cascade/shared";
import type { Episode } from "@cascade/shared/api";
import type { Download } from "@/lib/client/downloads";
import { close, onLeave, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { partsOf } from "@/lib/client/player";
import { ease, move, ms, over } from "@/lib/motion";
import { Choices, listed, Sheet } from "./menu";
import { Edge, Icon, Pause, Play, Round, Water } from "./paper";
import { ACT_COLOURS, LargeRiver, Skip } from "./river";
import { isWide } from "./table";
import { fold, type Folding, settled } from "./unfold";
import "./waits-late.css";

const SPEEDS = [1, 1.2, 1.5, 1.7, 2, 0.8];
const WAVES = [
  ["#F6D98B", 52, 390, 26],
  ["#F3B68C", 118, 195, 21],
  ["#E58C86", 181, 390, 18],
  ["#A9DBDA", 240, 195, 15],
] as const;

export function PlayerSheet() {
  const app = useApp();
  const { player, shelf } = app;
  const state = useLive(player.live, (p) => p);
  const speed = useStore((s) => s.settings.speed);
  const all = useLive(shelf.live, (s) => s.all);
  const signal = useView((v) => v.signal);
  const { episode, playing, waiting, wished, second, duration, sleep, ask, trouble } = state;
  const page = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const [sleeping, setSleeping] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);

  // ── unfolding, folding up, and going down under a finger ─────────────────
  const folding = useRef<Folding | null>(null);
  const at = useRef(0);
  useLayoutEffect(() => {
    if (!page.current) return;
    const mine = fold(page.current, false);
    folding.current = mine;
    void settled(mine).then(() => {
      if (mine.back) return;
      mine.done();
      folding.current = null;
    });
    page.current.focus({ preventScroll: true });
    return () => {
      mine.done();
      for (const a of mine.playing) a.cancel();
    };
  }, []);
  useEffect(
    () =>
      onLeave("player", async () => {
        const now = folding.current;
        if (now) {
          // Changed one's mind: the same movement, back from where it is.
          now.back = true;
          for (const a of now.playing) a.reverse();
          return void (await settled(now));
        }
        if (!page.current) return;
        if (!document.querySelector(".reader"))
          for (const el of document.querySelectorAll(".panel, main, .scrim"))
            for (const a of el.getAnimations()) a.cancel();
        const going = fold(page.current, true, at.current);
        page.current.style.transform = "";
        await over(going.playing[0] ?? null);
      }),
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
  const wide = isWide();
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
      <div className="player-shade" aria-hidden />
      <div className="player-frame">
        <div className="player-rise">
          <div className="player-art art" ref={art} aria-hidden>
            {WAVES.map(([fill, top, period, seconds]) => (
              <div className="swell" key={top}>
                <Water
                  fill={fill}
                  top={wide ? Math.round(top * 0.81) : top}
                  period={period}
                  amplitude={17}
                  height={330}
                  width={wide ? 2000 : 480}
                  seconds={seconds}
                  className="cut"
                />
              </div>
            ))}
          </div>
          <div className="player-pull" {...pull} />
          <div className="player-top">
            <Round label="Fold it down" size={wide ? 48 : 44} onClick={close}>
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
                size={wide ? 48 : 44}
                aria-pressed={sleep !== null}
                onClick={() => setSleeping(true)}
              >
                <Icon name="moon" />
              </Round>
            </div>
          </div>
          <div
            className="player-sheet"
            style={
              {
                "--cut": `${wide ? 54 : 34}px`,
                "--wave": wide ? CUT.wide : CUT.tall,
              } as CSSProperties
            }
          >
            <Edge seed={9} parts={wide ? 3 : 2} height={wide ? 54 : 34} fill="var(--ground)" />
            <div>
              <h1>{episode.title}</h1>
              {/* What is wrong takes its place, so that nothing under it moves. */}
              <p className="from" aria-live="polite">
                {trouble ||
                  `This American Life, episode ${episode.number}${wide && episode.aired ? `. ${aired(episode.aired)}` : ""}`}
              </p>
              <LargeRiver
                {...(wide ? WIDE : TALL)}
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
              {!wide && (
                <div className="times">
                  <span>{clock(now)}</span>
                  <span>-{clock(Math.max(0, duration - now))}</span>
                </div>
              )}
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
              {parts.length > 0 && (
                <div className="acts" data-many={parts.length > 5 || undefined}>
                  {parts.map((part, i) => {
                    const on = i === current;
                    const f = Math.max(0, Math.min(1, (now - part.from) / (part.to - part.from)));
                    const minutes = Math.round(part.minutes);
                    const where = on ? `${clock(now - part.from)} of ${minutes}` : `${minutes} min`;
                    const [, act, name] = /^([^:]{1,24}): (.+)$/.exec(part.title) ?? [];
                    return (
                      <button
                        key={i}
                        type="button"
                        data-on={on || undefined}
                        data-past={f === 1 || undefined}
                        aria-current={on || undefined}
                        data-long={part.title.length > 40 || undefined}
                        style={{ background: `var(--${colour(i)})`, flexGrow: part.minutes }}
                        onClick={() => {
                          player.seek(part.from + 0.5);
                          if (!playing) void player.play();
                        }}
                      >
                        {f > 0 && (
                          <span className="act-heard" style={{ transform: `scaleX(${f})` }} />
                        )}
                        {wide ? (
                          <>
                            <span>{act ? `${act}, ${where}` : where}</span>
                            <strong>{name ?? part.title}</strong>
                          </>
                        ) : (
                          <>
                            <span>{part.title}</span>
                            <span>{where}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <AboutIt episode={episode} download={download} signal={signal} />
            </div>
          </div>
        </div>
        <div className="player-foot">
          <Edge seed={8} parts={wide ? 4 : 3} height={wide ? 22 : 24} fill="var(--deep)" />
          <div>
            {wide && <span className="time">{clock(now)}</span>}
            <div className="controls">
              <Round label="Back 15 seconds" size={52} onClick={() => player.by(-15)}>
                <Skip seconds={15} />
              </Round>
              <button
                type="button"
                className="play"
                aria-label={playing || waiting ? "Pause" : "Play"}
                data-playing={playing || waiting || undefined}
                data-waits={(waiting && !trouble) || wished === episode.number || undefined}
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
            {wide && <span className="time">-{clock(Math.max(0, duration - now))}</span>}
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

const CUT = { wide: cutOut(9, 54, 3), tall: cutOut(9, 34, 2) };
const WIDE = { width: 956, height: 124, line: 26, heard: 7, knob: 15, swing: 0.33, inset: 14 };
const TALL = { width: 350, height: 84, line: 20, heard: 5, knob: 12, swing: 0.27, inset: 14 };
const aired = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

/** What it is about, whether it is on this device, and whether it is on My list. */
function AboutIt({
  episode: { number, summary },
  download,
  signal,
}: {
  episode: Episode;
  download: Download | undefined;
  signal: boolean;
}) {
  const app = useApp();
  const listens = useStore((s) => s.listens);
  const list = useMemo(
    () =>
      [...listens.values()]
        .filter((l) => l.on_list)
        .sort((a, b) => (a.list_order ?? 1e9) - (b.list_order ?? 1e9) || a.number - b.number),
    [listens],
  );
  const nth = list.findIndex((l) => l.number === number) + 1;
  const { step, part = 0, size = 0, message } = download ?? {};
  const here = place();
  const get = () => app.shelf.get(number);
  const drop = () => {
    app.shelf.drop(number);
    if (step === "here") app.say(`Removed from this ${here}. Your place is kept.`, get);
  };
  const [title, says, act, label] =
    step === "here"
      ? [`On this ${here}`, `${megabytes(size)}, plays with no signal`, drop, "Remove"]
      : step === "coming"
        ? [`Coming to this ${here}`, `${Math.round(part * 100)}%. It plays meanwhile`, drop, "Stop"]
        : step
          ? [
              `Coming to this ${here}`,
              step === "server"
                ? "The server is getting it. A minute or two"
                : (message ?? (signal ? "Asking your server" : "Waiting for signal")),
              drop,
              "Stop",
            ]
          : [`Not on this ${here}`, "Plays while there is signal", signal ? get : null, "Download"];
  return (
    <div className="about-it">
      {summary && (
        <div>
          <h2>About it</h2>
          <p className="summary">{summary}</p>
        </div>
      )}
      <ul>
        <li>
          <Icon name="dl" />
          <span role="status">
            {title}
            <small>{says}</small>
          </span>
          {act && (
            <button type="button" onClick={act}>
              {label}
            </button>
          )}
        </li>
        <li>
          <Icon name="list" />
          <span>
            {nth ? "On My list" : "Not on My list"}
            <small>{nth ? `Number ${nth} of ${list.length}` : `${list.length} are`}</small>
          </span>
          <button type="button" onClick={() => listed(app, number, !nth)}>
            {nth ? "Take off" : "Put on"}
          </button>
        </li>
      </ul>
    </div>
  );
}

/** On a wide window what is playing stays in reach along the bottom. */
export function DeskPlayer({ openPlayer }: { openPlayer: () => void }) {
  const app = useApp();
  const { episode, playing, waiting, wished, second, duration } = useLive(
    app.player.live,
    (p) => p,
  );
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
        data-waits={waiting || wished === episode.number || undefined}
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
