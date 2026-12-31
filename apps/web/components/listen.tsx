// Listen: the whole archive of This American Life, as strips. A strip fills with water while
// its episode comes, and with a shade as far as it is heard.
import { folded } from "@cascade/shared";
import type { Episode, Listen as Heard } from "@cascade/shared/api";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Download } from "@/lib/client/downloads";
import { open, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { place } from "@/lib/client/place";
import { EASE, move, ms, over, still } from "@/lib/motion";
import { Block } from "./block";
import { Boat, Chips, Edge, Icon, Pause, Play, Round } from "./paper";

type Which = "mine" | "here" | "unheard" | "year";
const ROW = 78;
const YEAR_ROW = 52;
const PAPER = ["apr", "rose", "lil"] as const;

type Row =
  | { key: string; y: number; episode: Episode; n: number }
  | { key: string; y: number; year: string };

export function Listen() {
  const app = useApp();
  const scroller = useRef<HTMLDivElement>(null);
  const [which, setWhich] = useState<Which | null>(null);
  const [q, setQ] = useState("");
  const episodes = useStore((s) => s.episodes);
  const listens = useStore((s) => s.listens);
  const loaded = useStore((s) => s.loaded && (s.filled || s.episodes.size > 0));
  const shelf = useLive(app.shelf.live, (d) => d.all);
  const mine = useMemo(() => [...listens.values()].filter((l) => l.on_list).length, [listens]);
  const here = useMemo(() => [...shelf.values()].filter((d) => d.step === "here").length, [shelf]);
  const view: Which = which ?? (mine || !episodes.size ? "mine" : "unheard");

  const rows = useMemo<Row[]>(() => {
    const words = folded(q.trim());
    let list = [...episodes.values()];
    if (words) {
      const number = /^\d+$/.test(words) ? Number(words) : null;
      list = list
        .filter((e) =>
          number
            ? String(e.number).startsWith(words)
            : folded(`${e.title} ${e.summary}`).includes(words),
        )
        .sort(
          (a, b) =>
            Number(folded(b.title).includes(words)) - Number(folded(a.title).includes(words)) ||
            b.number - a.number,
        );
      if (number)
        list.sort(
          (a, b) =>
            Number(b.number === number) - Number(a.number === number) || a.number - b.number,
        );
    } else if (view === "mine")
      list = list
        .filter((e) => listens.get(e.number)?.on_list)
        .sort(
          (a, b) =>
            (listens.get(a.number)?.list_order ?? 1e9) -
              (listens.get(b.number)?.list_order ?? 1e9) || a.number - b.number,
        );
    else if (view === "here")
      list = list.filter((e) => shelf.has(e.number)).sort((a, b) => b.number - a.number);
    else if (view === "unheard")
      list = list.filter((e) => !listens.get(e.number)?.heard).sort((a, b) => b.number - a.number);
    else list.sort((a, b) => (b.aired ?? "").localeCompare(a.aired ?? "") || b.number - a.number);
    const out: Row[] = [];
    let y = 0;
    let year = "";
    let n = 0;
    for (const episode of list) {
      const of = episode.aired?.slice(0, 4) ?? "No date";
      if (view === "year" && !words && of !== year) {
        out.push({ key: `y${of}`, y, year: (year = of) });
        y += YEAR_ROW;
      }
      out.push({ key: String(episode.number), y, episode, n: n++ });
      y += ROW;
    }
    return out;
  }, [episodes, listens, shelf, view, q]);
  const last = rows.at(-1);
  const height = last ? last.y + ROW : 0;

  const [span, setSpan] = useState<readonly [number, number]>([0, 1500]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const see = () => {
      frame = 0;
      el.toggleAttribute("data-down", el.scrollTop > 60);
      const top = Math.floor((el.scrollTop - 800) / 400) * 400;
      setSpan((was) => (was[0] === top ? was : [top, top + el.clientHeight + 2000]));
    };
    const moved = () => (frame ||= requestAnimationFrame(see));
    see();
    el.addEventListener("scroll", moved, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", moved);
    };
  }, []);

  // The first ones slide in from the side, one after another.
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef("");
  useEffect(() => {
    const now = `${view}|${loaded}`;
    if (!loaded || shown.current === now || app.view.value.tab !== "listen") return;
    shown.current = now;
    [...(list.current?.children ?? [])].slice(0, 10).forEach((row, i) =>
      move(
        row.firstElementChild,
        [
          { opacity: 0, transform: "translateX(-26px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: ms("deal"), delay: i * 40 },
      ),
    );
  });

  const [late, setLate] = useState(false);
  useEffect(() => {
    if (loaded) return setLate(false);
    const id = setTimeout(() => setLate(true), 120);
    return () => clearTimeout(id);
  }, [loaded]);

  return (
    <div className="page listen" ref={scroller}>
      <div className="listen-art">
        <img className="art" src="/demo/board/b-tal.webp" alt="" />
      </div>
      <h1 className="listen-name">This American Life</h1>
      <div className="listen-sheet">
        <Edge seed={5} parts={2} fill="var(--ground)" />
        <div>
          <label className="field">
            <Icon name="search" size={20} />
            <input
              type="search"
              aria-label="Find an episode"
              placeholder="Number, title or topic"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              enterKeyHint="search"
              autoComplete="off"
            />
          </label>
          <div className="stick low">
            <Chips<Which>
              label="Which episodes"
              items={[
                ["mine", `My list ${mine}`],
                ["here", `On this ${place()} ${here}`],
                ["unheard", "Not heard"],
                ["year", "By year"],
              ]}
              on={view}
              pick={(id) => {
                setWhich(id);
                setQ("");
                if (scroller.current && scroller.current.scrollTop > 128)
                  scroller.current.scrollTo({ top: 128 });
              }}
            />
          </div>
          {late ? (
            <ul className="strips" aria-hidden>
              {(
                [
                  ["peri", 52],
                  ["but", 38],
                  ["pis", 78],
                  ["aqua", 48],
                  ["rose", 80],
                  ["lil", 24],
                  ["apr", 68],
                ] as const
              ).map(([colour, w], i) => (
                <li key={colour} style={{ transform: `translateY(${i * ROW}px)` }}>
                  <div
                    className="strip-bone"
                    style={
                      {
                        background: `color-mix(in srgb, var(--${colour}) 60%, var(--sheet))`,
                        animationDelay: `${i * 0.07}s`,
                        "--bone": `color-mix(in srgb, var(--${colour}) 60%, var(--ink) 14%)`,
                      } as React.CSSProperties
                    }
                  >
                    <i />
                    <b style={{ width: `${w}%` }} />
                    <s />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="strips" ref={list} style={{ height }}>
              {rows.map(
                (row) =>
                  row.y + ROW > span[0] &&
                  row.y < span[1] && (
                    <li key={row.key} style={{ transform: `translateY(${row.y}px)` }}>
                      {"year" in row ? (
                        <h2 className="year">{row.year}</h2>
                      ) : (
                        <Strip
                          n={row.n}
                          episode={row.episode}
                          listen={listens.get(row.episode.number)}
                          download={shelf.get(row.episode.number)}
                        />
                      )}
                    </li>
                  ),
              )}
            </ul>
          )}
          {loaded && !rows.length && (
            <None
              which={view}
              q={q}
              archive={episodes.size > 0}
              show={() => setWhich(view === "unheard" ? "year" : "unheard")}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function None({
  which,
  q,
  archive,
  show,
}: {
  which: Which;
  q: string;
  archive: boolean;
  show: () => void;
}) {
  if (q) return <p className="hint">Nothing in the archive is called that, or is about it.</p>;
  if (!archive)
    return (
      <Block
        colour="but"
        title="The archive is on its way"
        text="The list of every episode is being fetched. It takes a few minutes, the first time only."
      >
        <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
      </Block>
    );
  return (
    <Block
      colour="but"
      title={which === "here" ? `Nothing is on this ${place()}` : "Your list is empty"}
      text={
        which === "here"
          ? "Download an episode, and it plays with no signal."
          : "Hold any episode to put it here."
      }
      act="See every episode"
      onAct={show}
    >
      <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
    </Block>
  );
}

const minutesLeft = (e: Episode, l: Heard): number =>
  Math.max(1, Math.round(((l.duration ?? (e.minutes ?? 60) * 60) - l.second) / 60));

const Strip = memo(function Strip({
  n,
  episode,
  listen,
  download,
}: {
  n: number;
  episode: Episode;
  listen: Heard | undefined;
  download: Download | undefined;
}) {
  const app = useApp();
  const { number, title, minutes } = episode;
  const playing = useLive(app.player.live, (p) => p.playing && p.episode?.number === number);
  const step = download?.step;
  const signal = useView((v) => v.signal);
  const heard = listen?.heard ?? false;
  const begun = !heard && (listen?.second ?? 0) > 20;
  const coming = step === "wanted" || step === "server" || step === "coming";
  const colour = coming
    ? "aqua"
    : heard
      ? "pis"
      : begun
        ? "but"
        : step === "here"
          ? "peri"
          : (PAPER[n % 3] as string);
  const part = heard
    ? 1
    : begun && listen
      ? listen.second / (listen.duration ?? (minutes ?? 60) * 60)
      : 0;
  // Asked where the button was; and then the water runs out of the strip, as it once came in.
  const [asked, setAsked] = useState(false);
  const water = useRef<HTMLSpanElement>(null);
  const [leaving, setLeaving] = useState(false);
  useLayoutEffect(() => {
    if (!leaving) return;
    let live = true;
    void over(
      move(water.current, [{ transform: "none" }, { transform: "translateX(-100%)" }], {
        duration: 900,
        easing: EASE.inOut,
        fill: "forwards",
        calm: [{ opacity: 1 }, { opacity: 0 }],
      }),
    ).then(() => {
      if (!live) return;
      setLeaving(false);
      app.shelf.drop(number);
    });
    return () => void (live = false);
  }, [leaving, app, number]);
  const says = leaving
    ? "Letting it go"
    : asked
      ? "Remove it?"
      : step === "failed"
        ? (download?.message ?? "It could not be fetched")
        : step === "wanted"
          ? signal
            ? "Asking your server"
            : "Waiting for signal"
          : step === "server"
            ? "The server is getting it"
            : step === "coming"
              ? `Downloading, ${Math.round((download?.part ?? 0) * 100)}%`
              : heard
                ? "Heard"
                : begun && listen
                  ? `${minutesLeft(episode, listen)} min left${step === "here" ? "" : `, not on this ${place()}`}`
                  : step === "here"
                    ? `${minutes ? `${minutes} min, on` : "On"} this ${place()}`
                    : `Not on this ${place()}`;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const spent = useRef(false);
  const menu = () => {
    spent.current = true;
    app.view.set({ menu: { episode: number } });
  };
  const box = useRef<HTMLDivElement>(null);
  // It has all come: the strip gives a small jump.
  const was = useRef(step);
  useEffect(() => {
    if (was.current && was.current !== "here" && step === "here")
      move(
        box.current,
        [{ transform: "none" }, { transform: "scale(1.03)" }, { transform: "none" }],
        { duration: 480, easing: EASE.out, calm: [{}, {}] },
      );
    was.current = step;
  }, [step]);
  return (
    <div
      ref={box}
      className="episode"
      data-number={number}
      data-coming={coming || leaving || undefined}
      style={{ "--colour": `var(--${colour})` } as React.CSSProperties}
      onPointerDown={() => {
        spent.current = false;
        timer.current = setTimeout(menu, 420);
      }}
      onPointerUp={() => clearTimeout(timer.current)}
      onPointerCancel={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!spent.current) menu();
      }}
    >
      {part > 0 && <span className="heard" style={{ transform: `scaleX(${part})` }} />}
      {leaving && (
        <span className="tide" ref={water}>
          <Tide />
        </span>
      )}
      {coming && (
        <Coming part={step === "coming" ? (download?.part ?? 0) : 0} boat={step === "coming"} />
      )}
      <button
        type="button"
        className="episode-open"
        onClick={() => {
          if (spent.current) return;
          void app.listenTo(number, false);
          open(app, "player");
        }}
      >
        <span className="number">{number}</span>
        <span className="episode-text">
          <strong>{title}</strong>
          <small>{says}</small>
        </span>
      </button>
      <span className="episode-act">
        {asked ? (
          <>
            <button
              type="button"
              className="yes"
              onClick={() => (setAsked(false), setLeaving(true))}
            >
              Remove
            </button>
            <button type="button" className="no" onClick={() => setAsked(false)}>
              Keep
            </button>
          </>
        ) : (
          <>
            {step === "here" && !leaving && (
              <Round
                label={`Remove the download of ${title}`}
                size={48}
                onClick={() => setAsked(true)}
              >
                <Bin />
              </Round>
            )}
            {heard ? (
              <span className="tick">
                <Icon name="check" size={22} width={2.4} />
              </span>
            ) : leaving ? null : step === "here" ? (
              <Round
                label={`${playing ? "Pause" : "Play"} ${title}`}
                size={48}
                className="pop"
                onClick={() => (playing ? app.player.pause() : void app.listenTo(number))}
              >
                {playing ? <Pause size={22} /> : <Play size={22} />}
              </Round>
            ) : coming ? (
              <Ring
                part={step === "coming" ? (download?.part ?? 0) : 0}
                stop={() => app.view.set({ menu: { episode: number } })}
              />
            ) : (
              <Round
                label={`Download ${title}`}
                bg="var(--sheet)"
                onClick={() => app.shelf.get(number)}
              >
                <Icon name="dl" />
              </Round>
            )}
          </>
        )}
      </span>
    </div>
  );
});

const Bin = () => (
  <svg
    width="21"
    height="21"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 10.5V16M13.5 10.5V16" />
  </svg>
);

/** The water in a strip, with the boat at its bow. Nothing has come yet: the boat is not here
 *  either, and does not lie over the number. */
const Tide = ({ boat = true }: { boat?: boolean }) => (
  <>
    <svg viewBox="0 0 430 92" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <path
        d="M-60 0 H392 C404 14 384 26 396 42 C408 58 398 68 420 74 C430 78 428 86 430 92 H-60Z"
        fill="var(--colour)"
      />
    </svg>
    {boat && <Boat scale={0.72} />}
  </>
);

const LONG_MS = 1e5;
/**
 * Goes on evenly from one word of how far it is to the next, which only makes it faster or slower. (A
 * transition begins anew with each word, and stands still for a frame each time: with several of them a
 * second that is a stutter.) It is one movement over the whole way, that ends as far along as was said.
 */
function useFlow(part: number, frames: Keyframe[]) {
  const el = useRef<HTMLElement & SVGGElement>(null);
  const flow = useRef<{ is: Animation; heard: number; every: number } | null>(null);
  const first = useRef({ part, frames });
  useLayoutEffect(() => {
    const { part, frames } = first.current;
    if (still() || !el.current) return;
    const endDelay = (part - 1) * LONG_MS;
    const is = el.current.animate(frames, { duration: LONG_MS, endDelay, fill: "both" });
    is.finish();
    flow.current = { is, heard: performance.now(), every: 700 };
    return () => is.cancel();
  }, []);
  useLayoutEffect(() => {
    const f = flow.current;
    if (!f) return;
    const left = part * LONG_MS - Number(f.is.currentTime);
    f.is.effect?.updateTiming({ endDelay: (part - 1) * LONG_MS });
    if (left <= 0) return f.is.finish();
    const now = performance.now();
    // It is there a little after the next word is due, so that it is still on its way when that comes.
    f.every = Math.min(1500, Math.max(300, f.every * 0.7 + (now - f.heard) * 1.4 * 0.3));
    f.heard = now;
    f.is.updatePlaybackRate(left / f.every);
    if (f.is.playState !== "running") f.is.play();
  }, [part]);
  return el;
}

const Coming = ({ part, boat }: { part: number; boat: boolean }) => (
  <span
    className="tide"
    ref={useFlow(part, [{ transform: "translateX(-100%)" }, { transform: "translateX(0%)" }])}
    style={{ transform: `translateX(${(part * 100 - 100).toFixed(2)}%)` }}
  >
    <Tide boat={boat} />
  </span>
);

/** How far round the end of the line already lies in the second half, being round itself. */
const OVER = 0.477;
/**
 * One half of the ring: half a circle that turns, seen only on its own side. Nothing but a turn moves, where
 * a line that grows would be painted anew for each frame.
 */
const Half = ({ part, second = false }: { part: number; second?: boolean }) => {
  const turn = (to: number): Keyframe => ({ transform: `rotate(${to}deg)` });
  const el = useFlow(
    part,
    second
      ? [
          { ...turn(0), opacity: 0 },
          { ...turn(360 * OVER), opacity: 0, offset: OVER },
          { ...turn(360 * OVER), opacity: 1, offset: OVER },
          { ...turn(360), opacity: 1 },
        ]
      : [turn(0), { ...turn(180), offset: 0.5 }, turn(180)],
  );
  const at = Math.max(0.01, part);
  return (
    <svg x={second ? 0 : 24} width="24" height="48" viewBox={`${second ? 0 : 24} 0 24 48`}>
      <g
        className="ring"
        ref={el}
        style={{
          transformOrigin: "24px 24px",
          transform: `rotate(${360 * (second ? at : Math.min(0.5, at))}deg)`,
          opacity: second && at < OVER ? 0 : 1,
        }}
      >
        <path d="M24 41A17 17 0 0 1 24 7" stroke="var(--ink)" strokeWidth="5" />
        <circle cx="24" cy="7" r="2.5" fill="var(--ink)" />
      </g>
    </svg>
  );
};

const Ring = ({ part, stop }: { part: number; stop: () => void }) => (
  <Round label={`${Math.round(part * 100)} percent. Stop?`} size={48} onClick={stop}>
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden>
      <circle cx="24" cy="24" r="17" stroke="var(--ink)" strokeOpacity=".16" strokeWidth="5" />
      <circle cx="24" cy="7" r="2.5" fill="var(--ink)" />
      <Half part={part} />
      <Half part={part} second />
    </svg>
  </Round>
);
