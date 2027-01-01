// The reader. The card grows into the page and shrinks back into it; the text writes itself in
// if it had to be fetched; the place is kept to the line; "Done with it" is always in reach.
import type { CatalogueEntry, Item, Series } from "@cascade/shared/api";
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { artUrl } from "@/lib/client/art";
import { keepsPlace, onSide } from "@/lib/client/side";
import { close, closeThen, onLeave, useApp, useStore, useView } from "@/lib/client/go";
import { COLOUR, cut } from "@/lib/client/masonry";
import { EASE, move, ms, over, still } from "@/lib/motion";
import { effects } from "@/lib/client/effects-later";
import { cardOf, isSaved, soon } from "./card";
import { Edge, Icon, MiniRiver, Round, Water } from "./paper";
import { openEntry, takeOrigin } from "./reader-open";
import { isWide, under } from "./table";

/** Each kind's own page: how high its picture and its sheet are, its cut, its tint, its name's size. */
const LOOKS = {
  wiki: { picture: 260, sheet: 206, seed: 6, tint: 26, size: 44 },
  feed: { picture: 260, sheet: 206, seed: 6, tint: 26, size: 40 },
  scp: { picture: 250, sheet: 196, seed: 4, tint: 42, size: 50 },
  tale: { picture: 330, sheet: 276, seed: 7, tint: 34, size: 38 },
  group: { picture: 330, sheet: 276, seed: 7, tint: 34, size: 38 },
} as const;
const CLASS_COLOUR: Record<string, string> = {
  Safe: "pis",
  Euclid: "but",
  Keter: "apr",
  Thaumiel: "aqua",
  Neutralized: "sheet",
  Explained: "aqua",
  Pending: "lil",
  Apollyon: "apr",
  Archon: "lil",
  Decommissioned: "sheet",
  Esoteric: "lil",
};
/** Read this far, or this long, a story is begun: it moves to Carry on. */
const BEGUN = 0.04;
const BEGUN_MS = 25_000;

export function Reader() {
  const app = useApp();
  const reading = useView((v) => v.reading);
  const id = reading?.id ?? null;
  const stored = useStore(useCallback((s) => (id ? s.items.get(id) : undefined), [id]));
  const item = stored ?? reading?.item ?? null;
  const entry = reading?.entry ?? null;
  const kind = item?.kind ?? entry?.kind ?? "wiki";
  const look = LOOKS[kind];
  const colour = COLOUR[kind];

  const page = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const prose = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  /** The text was not there at once: blank lines stood for it, and it is written in. */
  const [slow, setSlow] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [place, setPlace] = useState(item?.place ?? 0);
  const [sizing, setSizing] = useState(false);
  const signal = useView((v) => v.signal);
  const series = useSeries(item);

  // ── its text ─────────────────────────────────────────────────────────────
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setHtml(null);
    setTrouble(null);
    setSlow(false);
    const waiting = setTimeout(() => live && setSlow(true), ms("wait"));
    (async () => {
      if (id) return app.textOf(id);
      if (!entry) throw new Error("Nothing is open.");
      const got = await app.fetchEntry(entry.key);
      if (live) app.view.set({ reading: { id: got.item.id, item: got.item, entry: null } });
      return got.body;
    })().then(
      (body) => {
        clearTimeout(waiting);
        if (live) setHtml(body.html);
      },
      (error: Error) => {
        clearTimeout(waiting);
        if (live) setTrouble(error.message);
      },
    );
    return () => {
      live = false;
      clearTimeout(waiting);
    };
    // The entry becomes an item while its text arrives: that is not another text to fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, tries]);

  /** Keeps the place; true when its card went elsewhere with that. */
  const keep = useRef<() => boolean>(() => false);

  // ── growing from the card, and shrinking back ────────────────────────────
  const growing = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const el = page.current;
    const origin = takeOrigin();
    if (!el) return;
    growing.current = grow(el, origin?.box ?? null, origin?.copy ?? null, false);
    const [first] = growing.current;
    void over(first ?? null).then(() => {
      if (first?.playState !== "finished") return;
      el.querySelector(".reader-copy")?.remove();
      // It stands as it would by itself now: nothing is left cut to a shape, or on a layer of its own.
      for (const a of growing.current)
        if (el.contains((a.effect as KeyframeEffect).target)) a.cancel();
    });
    scroller.current?.focus({ preventScroll: true });
    return () => {
      for (const a of growing.current) a.cancel();
      el.querySelector(".reader-copy")?.remove();
    };
  }, []);
  useEffect(
    () =>
      onLeave("reader", async () => {
        const el = page.current;
        if (!el) return;
        const [first] = growing.current;
        if (first?.playState === "running") {
          // Changed one's mind: the same movement, back from where it is.
          for (const a of growing.current) a.reverse();
          await over(first);
          return;
        }
        // Where it is read to decides where its card is: in Carry on, once it is begun.
        if (keep.current()) await new Promise(requestAnimationFrame);
        // Measured as it stands, not as it was held back behind the page.
        for (const held of document.querySelectorAll(".stage, .panel, main"))
          for (const a of held.getAnimations()) a.cancel();
        const now = app.view.value.reading?.id;
        const card = now ? cardOf(now) : null;
        const box = card?.getBoundingClientRect() ?? null;
        const seen = box && box.bottom > 0 && box.top < innerHeight ? box : null;
        const back = grow(
          el,
          seen,
          seen && card ? (card.cloneNode(true) as HTMLElement) : null,
          true,
        );
        if (card && seen) card.style.visibility = "hidden";
        await over(back[0] ?? null);
        if (card) card.style.visibility = "";
      }),
    [app],
  );

  // ── the place ────────────────────────────────────────────────────────────
  const begun = useRef(false);
  const begin = useCallback(() => {
    const now = app.view.value.reading?.id;
    if (begun.current || !now || app.item(now)?.state !== "table") return;
    begun.current = true;
    app.act({ kind: "open", item: now });
  }, [app]);
  useEffect(() => {
    const timer = setTimeout(begin, BEGUN_MS);
    return () => clearTimeout(timer);
  }, [begin]);
  const restored = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!html || !el || restored.current) return;
    restored.current = true;
    const at = item?.state === "finished" ? 0 : (item?.place ?? 0);
    if (at > BEGUN) el.scrollTop = at * (el.scrollHeight - el.clientHeight);
  }, [html, item]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !html) return;
    let frame = 0;
    let saved = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // One that fits the window has no place in it: a look is not a beginning.
    const read = () =>
      el.scrollHeight <= el.clientHeight + 40
        ? 0
        : Math.min(1, el.scrollTop / (el.scrollHeight - el.clientHeight));
    const save = () => {
      const now = app.view.value.reading?.id;
      const at = read();
      if (onSide()) return false; // (laid out otherwise, it is another place)
      if (!now || at <= BEGUN || at <= saved) return false;
      saved = at;
      const moves = app.item(now)?.state === "table";
      begin();
      app.act({ kind: "place", item: now, place: Math.round(at * 1000) / 1000 }, 5000);
      return moves;
    };
    keep.current = save;
    const moved = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const at = Math.round(read() * 100) / 100;
        setPlace(at);
      });
      clearTimeout(timer);
      timer = setTimeout(save, 600);
    };
    el.addEventListener("scroll", moved, { passive: true });
    addEventListener("pagehide", save);
    const forgets = keepsPlace(el);
    return () => {
      forgets();
      el.removeEventListener("scroll", moved);
      removeEventListener("pagehide", save);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      save();
      keep.current = () => false;
    };
  }, [app, html, begin]);

  // The text writes itself in, line after line, when it was waited for.
  useLayoutEffect(() => {
    if (!html || !slow || still()) return;
    const blocks = [...(prose.current?.children ?? [])].slice(0, 9);
    blocks.forEach((block, i) =>
      move(block, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 -5% 0 0)" }], {
        duration: 560,
        delay: i * 90,
        easing: EASE.out,
      }),
    );
    // Only when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html]);

  if (!reading) return null;
  const title = item?.title ?? entry?.title ?? "";
  const minutes = item?.minutes ?? entry?.minutes ?? null;
  const over_ = item?.state === "finished";
  const saved = item !== null && isSaved(item);
  const wide = isWide();
  const left =
    minutes === null
      ? ""
      : over_ || place <= 0.02
        ? `${minutes} min`
        : `${Math.max(1, Math.ceil(minutes * (1 - place)))} min left`;

  const finish = async () => {
    if (!item) return;
    const now = item.id;
    close();
    await new Promise((resolve) => setTimeout(resolve, still() ? 200 : ms("open") + 40));
    if (!saved) void effects()?.foldAway(cardOf(now));
    app.done(now, () => soon(() => void effects()?.unfold(cardOf(now))));
  };

  return (
    <div
      className="reader"
      ref={page}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={
        {
          "--tint": `color-mix(in srgb, var(--${colour}) ${look.tint}%, var(--ground))`,
          "--picture": `${look.picture}px`,
          "--sheet-top": `${look.sheet}px`,
          "--colour": `var(--${colour})`,
        } as CSSProperties
      }
    >
      <div className="reader-scroll" ref={scroller} tabIndex={-1}>
        <div className="reader-picture">
          {item ? (
            <img
              className="art"
              src={artUrl(item.art, "wide")}
              alt=""
              // The card's own picture stands in until this one is here: it is the same paper.
              style={{
                objectPosition: cut(item).position,
                backgroundImage: `url("${artUrl(item.art, "card")}")`,
              }}
            />
          ) : (
            <>
              <Water
                period={195}
                amplitude={15}
                height={240}
                width={900}
                seconds={11}
                top={70}
                fill={`var(--${colour})`}
              />
              <Water
                period={390}
                amplitude={15}
                height={240}
                width={900}
                seconds={8}
                top={130}
                fill={`color-mix(in srgb, var(--${colour}) 70%, #8FA8E6)`}
              />
              <Water
                period={195}
                amplitude={15}
                height={240}
                width={900}
                seconds={6}
                top={186}
                fill="#8FA8E6"
              />
            </>
          )}
          <Ribbon on={saved} />
        </div>
        <div className="reader-sheet">
          <Edge seed={look.seed} parts={wide ? 3 : 2} height={wide ? 56 : 34} fill="var(--tint)" />
          <article className="reader-page">
            {kind !== "scp" && (
              <p className="from">
                {[
                  item?.label.replace(/ by .+$/, "") ??
                    {
                      tale: "SCP tale",
                      group: "SCP group piece",
                      wiki: "Wikipedia",
                      scp: "",
                      feed: "",
                    }[kind],
                  minutes && `${minutes} min`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
            <h1 style={{ "--name": `${size(title, look.size)}px` } as CSSProperties}>{title}</h1>
            <Tags item={item} series={series.series} />
            {trouble ? (
              <Trouble
                message={trouble}
                signal={signal}
                save={item && !isSaved(item) ? () => app.save(item.id) : null}
                again={() => setTries((n) => n + 1)}
              />
            ) : html ? (
              <>
                <Prose html={html} at={prose} />
                <NextPart next={series.next} />
                <Credit item={item} />
              </>
            ) : slow ? (
              <div className="bones-text" role="status" aria-label="Fetching its text">
                {[96, 92, 98, 52, 0, 90, 94, 91, 99, 74].map((w, i) => (
                  <span
                    key={i}
                    style={{
                      width: `${w}%`,
                      background: `color-mix(in srgb, var(--${colour}) 80%, var(--sheet))`,
                    }}
                  />
                ))}
              </div>
            ) : null}
          </article>
        </div>
      </div>
      <div className="reader-top">
        <Round label="Back" size={wide ? 48 : 44} onClick={close}>
          <Icon name="back" />
        </Round>
        <div>
          <Round
            label="Text size"
            size={wide ? 48 : 44}
            aria-expanded={sizing}
            onClick={() => setSizing((s) => !s)}
            className="aa"
          >
            <span>Aa</span>
          </Round>
          {item && (
            <Round
              label={saved ? "Take it out of Saved" : "Save it"}
              size={wide ? 48 : 44}
              className="bookmark"
              aria-pressed={saved}
              onClick={() => app.save(item.id, !saved)}
            >
              <Icon name="save" />
            </Round>
          )}
        </div>
        {sizing && <Sizes done={() => setSizing(false)} />}
      </div>
      <div className="reader-foot">
        <Edge seed={8} height={wide ? 22 : 24} parts={wide ? 4 : 3} fill="var(--foot)" />
        <div>
          <div className="reader-left">
            <MiniRiver
              width={wide ? 120 : 84}
              done={over_ ? 1 : place}
              label={`${Math.round(place * 100)} percent read`}
            />
            <span>{left}</span>
          </div>
          {over_ ? (
            <button
              type="button"
              className="big"
              onClick={() => {
                app.putBack(item.id);
                close();
              }}
            >
              Put it back
            </button>
          ) : (
            <button type="button" className="big" disabled={!item} onClick={() => void finish()}>
              Done with it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const size = (title: string, most: number) =>
  title.length > 46
    ? Math.min(most, 30)
    : title.length > 24
      ? Math.min(most, 38)
      : title.length > 12 && most > 44
        ? 44
        : most;

/** Hangs over the picture while it is saved; the paper of the text goes over it. */
const Ribbon = ({ on }: { on: boolean }) => (
  <div className="ribbon" data-on={on || undefined} aria-hidden>
    <svg width="24" height="96" viewBox="0 0 24 96">
      <path d="M2 0H22V88L12 78L2 88Z" />
    </svg>
  </div>
);

const Prose = memo(function Prose({
  html,
  at,
}: {
  html: string;
  at: React.RefObject<HTMLDivElement | null>;
}) {
  // Cleaned on the server to a short list of plain elements (lib/server/clean.ts), and the
  // page's policy runs no script that is not this app's.
  return <div className="prose" ref={at} dangerouslySetInnerHTML={{ __html: html }} />;
});

function Tags({ item, series }: { item: Item | null; series: string | null }) {
  if (!item || (item.kind !== "scp" && item.kind !== "tale" && item.kind !== "group")) return null;
  return (
    <div className="tags">
      {item.class && (
        <span style={{ background: `var(--${CLASS_COLOUR[item.class] ?? "sheet"})` }}>
          {item.class}
        </span>
      )}
      {item.kind === "scp" && <span style={{ background: "var(--rose)" }}>SCP page</span>}
      {item.author && <span style={{ background: "var(--sheet)" }}>by {item.author}</span>}
      {series && <span style={{ background: "var(--lil)" }}>{series}</span>}
    </div>
  );
}

function Credit({ item }: { item: Item | null }) {
  if (!item) return null;
  return (
    <p className="credit">
      {item.credit}.{" "}
      <a className="alone" href={item.url} target="_blank" rel="noopener noreferrer">
        Open the original
      </a>
    </p>
  );
}

/** The series a tale belongs to, and its next part: known only with signal. */
function useSeries(item: Item | null): Series {
  const app = useApp();
  const [found, setFound] = useState<Series>(NO_SERIES);
  const id = item?.kind === "tale" ? item.id : null;
  useEffect(() => {
    if (!id || !app.view.value.signal) return;
    let live = true;
    app.backend.call<Series>("GET", `/items/${id}/next`).then(
      (s) => live && setFound(s),
      () => {},
    );
    return () => void (live = false);
  }, [app, id]);
  return found;
}
const NO_SERIES: Series = { series: null, next: null };

function NextPart({ next }: { next: CatalogueEntry | null }) {
  const app = useApp();
  if (!next) return null;
  return (
    <button type="button" className="another" onClick={() => closeThen(() => openEntry(app, next))}>
      <span>Next in this series</span>
      <strong>{next.title}</strong>
    </button>
  );
}

function Trouble({
  message,
  signal,
  save,
  again,
}: {
  message: string;
  signal: boolean;
  save: (() => void) | null;
  again: () => void;
}) {
  return (
    <div className="trouble" role="status">
      <h2>{signal ? "Its text did not come" : "Not on this device yet"}</h2>
      <p>{signal ? message : "It was picked on another device. It opens when there is signal."}</p>
      {signal ? (
        <button type="button" className="act" onClick={again}>
          Try again
        </button>
      ) : (
        save && (
          <button type="button" className="act" onClick={save}>
            Save it
          </button>
        )
      )}
    </div>
  );
}

function Sizes({ done }: { done: () => void }) {
  const app = useApp();
  const now = useStore((s) => s.settings.text_size);
  const set = (n: number) => app.settings({ text_size: Math.max(15, Math.min(27, n)) });
  return (
    <div
      className="sizes"
      role="group"
      aria-label="Text size"
      onKeyDown={(e) => e.key === "Escape" && done()}
    >
      <Round label="Smaller" disabled={now <= 15} onClick={() => set(now - 2)}>
        <Icon name="minus" />
      </Round>
      <span aria-live="polite">{now}</span>
      <Round label="Larger" disabled={now >= 27} onClick={() => set(now + 2)}>
        <Icon name="plus" />
      </Round>
    </div>
  );
}

/** The page grows out of `box`, wearing the card at first; or shrinks into it. */
function grow(
  el: HTMLElement,
  box: DOMRect | null,
  copy: HTMLElement | null,
  back: boolean,
): Animation[] {
  const list: (Animation | null)[] = [];
  const opts = {
    duration: ms("open"),
    easing: "cubic-bezier(0.3, 1.08, 0.3, 1)",
    fill: "both" as FillMode,
    calm: [{ opacity: 0 }, { opacity: 1 }],
  };
  const order = (frames: Keyframe[]) =>
    back
      ? [...frames]
          .reverse()
          .map(({ offset, ...f }) =>
            typeof offset === "number" ? { ...f, offset: 1 - offset } : f,
          )
      : frames;
  const calm = back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }];
  const whole = el.getBoundingClientRect();
  const wide = isWide();
  // Beside a menu only the table steps back; on a phone everything does.
  const behind = wide ? under() : document.querySelector(".stage");
  if (!box || still()) {
    list.push(
      move(el, order([{ transform: `translateY(${whole.height}px)` }, { transform: "none" }]), {
        ...opts,
        easing: EASE.out,
        calm,
      }),
    );
  } else {
    const s = box.width / whole.width;
    // Only as much of the card as was in sight: the rest was under the bar, or the head.
    const low = Math.min(
      box.bottom,
      (document.querySelector(".bar")?.getBoundingClientRect().top || innerHeight) + 14,
    );
    const high = Math.max(
      box.top,
      document.querySelector(".tab[data-on] .stick")?.getBoundingClientRect().bottom ?? 0,
    );
    const cutAt = Math.max(0, whole.height - (low - box.top) / s);
    const cutTop = Math.max(0, (high - box.top) / s);
    const r = 20 / s;
    const radius = wide ? "28px" : "0px";
    list.push(
      move(
        el,
        order([
          {
            transform: `translate(${box.left - whole.left}px, ${box.top - whole.top}px) scale(${s})`,
            clipPath: `inset(${cutTop}px 0px ${cutAt}px 0px round ${r}px)`,
          },
          { transform: "none", clipPath: `inset(0px 0px 0px 0px round ${radius})` },
        ]),
        { ...opts, calm },
      ),
      move(
        el.querySelector(".reader-sheet"),
        order([
          { transform: `translateY(${whole.height}px)` },
          { transform: `translateY(${whole.height}px)`, offset: 0.1 },
          { transform: "none" },
        ]),
        { ...opts, easing: EASE.out, calm: [{}, {}] },
      ),
    );
    for (const part of [el.querySelector(".reader-top"), el.querySelector(".reader-foot")])
      list.push(
        move(
          part,
          back
            ? [{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }]
            : [
                { opacity: 0 },
                { opacity: 0, offset: 0.25 },
                { opacity: 1, offset: 0.7 },
                { opacity: 1 },
              ],
          { ...opts, easing: "linear", calm: [{}, {}] },
        ),
      );
    const picture = wide ? el.querySelector<HTMLElement>(".reader-picture") : null;
    const art = picture?.querySelector<HTMLImageElement>(":scope > .art");
    const drawn = copy?.querySelector<HTMLImageElement>(".art");
    if (art && drawn) {
      const onCard = asOnCard(art, drawn, box.width, s);
      list.push(
        move(art, order([{ transform: onCard }, { transform: "none" }]), {
          ...opts,
          calm: [{}, {}],
        }),
      );
      drawn.style.visibility = "hidden";
    }
    // Read on, the picture is out of sight above: it comes back behind the text that leaves.
    const read = back && picture ? (el.querySelector(".reader-scroll")?.scrollTop ?? 0) : 0;
    if (picture && read)
      list.push(
        move(
          picture,
          [
            { transform: `translateY(${read > picture.offsetHeight ? read : 0}px)` },
            { transform: `translateY(${read}px)` },
          ],
          { ...opts, calm: [{}, {}] },
        ),
      );
    if (copy) {
      if (!copy.classList.contains("carry-card")) copy.classList.add("card");
      copy.classList.add("reader-copy");
      if (picture && drawn) copy.classList.add("pictured");
      copy.removeAttribute("data-item");
      copy.inert = true;
      Object.assign(copy.style, {
        position: "absolute",
        left: "0",
        top: "0",
        width: `${box.width}px`,
        height: `${box.height}px`,
        transformOrigin: "0 0",
        transform: `scale(${1 / s})`,
        visibility: "visible",
        translate: "",
        rotate: "",
      });
      // Between the picture and the sheet, which rises over it.
      el.querySelector(".reader-picture")?.append(copy);
      const fading = { ...opts, easing: "linear", calm: [{}, {}] };
      const [words, whole_] = [copy.querySelector(".card-text, .card-open > span"), copy];
      // It is small again long before it is still: the card is back by then.
      list.push(
        move(
          words,
          back
            ? [
                { opacity: 0 },
                { opacity: 0, offset: 0.3 },
                { opacity: 1, offset: 0.65 },
                { opacity: 1 },
              ]
            : [{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }],
          fading,
        ),
        move(
          whole_,
          back
            ? [
                { opacity: 0 },
                { opacity: 0, offset: 0.1 },
                { opacity: 1, offset: 0.4 },
                { opacity: 1 },
              ]
            : [
                { opacity: 1 },
                { opacity: 1, offset: 0.15 },
                { opacity: 0, offset: 0.5 },
                { opacity: 0 },
              ],
          fading,
        ),
      );
    }
  }
  const below = { ...opts, calm: [{}, {}], fill: (back ? "backwards" : "forwards") as FillMode };
  list.push(
    move(
      behind,
      order([{ transform: "none" }, { transform: `scale(${wide ? 0.965 : 0.94})` }]),
      below,
    ),
  );
  list.push(
    move(document.querySelector(".scrim"), order([{ opacity: 0 }, { opacity: 1 }]), {
      ...below,
      calm,
    }),
  );
  const playing = list.filter((a): a is Animation => a !== null);
  if (back) {
    // What held the page behind back is over: it stands where it always did.
    for (const target of [behind, document.querySelector(".scrim")])
      for (const a of target?.getAnimations() ?? []) if (!playing.includes(a)) a.cancel();
  }
  return playing;
}

/** Puts the page's picture where the card's is: both are the same paper, cut differently. */
function asOnCard(
  art: HTMLImageElement,
  drawn: HTMLImageElement,
  width: number,
  scale: number,
): string {
  const [across, down] = [art.naturalWidth || 900, art.naturalHeight || 700];
  const height = Number.parseFloat(drawn.style.height) || (width * down) / across;
  const [px = 50, py = 50] = drawn.style.objectPosition.split(" ").map(Number.parseFloat);
  const card = Math.max(width / across, height / down);
  const page = Math.max(art.offsetWidth / across, art.offsetHeight / down);
  const f = card / (page * scale);
  const x = ((width - card * across) * px) / 100 / scale;
  const y = ((height - card * down) * py) / 100 / scale;
  const [ox, oy] = [(art.offsetWidth - page * across) / 2, (art.offsetHeight - page * down) / 2];
  return `translate(${x - f * ox}px, ${y - art.offsetTop - f * oy}px) scale(${f})`;
}
