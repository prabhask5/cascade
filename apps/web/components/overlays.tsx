// What rises from the bottom for a moment: the toast with its Undo, and the strip that says
// there is no signal, or that it is back.
import { useEffect, useLayoutEffect, useRef } from "react";
import { hop } from "@/lib/client/hop";
import { home } from "@/lib/client/device";
import { close, open, useApp, useStore, useView } from "@/lib/client/go";
import { move, ms } from "@/lib/motion";
import { Block } from "./browse";
import { Boat, Icon, Water } from "./paper";

export { Mini } from "./mini";

export function Toast() {
  const toast = useView((v) => v.toast);
  const box = useRef<HTMLDivElement>(null);
  const n = toast?.n ?? 0;
  useLayoutEffect(() => {
    if (n)
      move(
        box.current,
        [
          { transform: "translateY(90px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: ms("settle") },
      );
  }, [n]);
  const last = useRef(toast);
  if (toast) last.current = toast;
  const shown = toast ?? last.current;
  return (
    <div className="toast-place" data-on={toast ? "" : undefined}>
      <div className="toast" ref={box} role="status" aria-live="polite" inert={!toast}>
        <span>
          {toast?.text ?? ""}
          {!toast && <i aria-hidden>{shown?.text}</i>}
        </span>
        {shown?.undo && (
          <button type="button" onClick={() => toast?.undo?.()}>
            {shown.act ?? "Undo"}
          </button>
        )}
      </div>
    </div>
  );
}

export function SignalStrip() {
  const strip = useView((v) => v.strip);
  const items = useStore((s) => s.items);
  const texts = useStore((s) => s.texts);
  const app = useApp();
  const last = useRef(strip);
  if (strip) last.current = strip;
  const shown = strip ?? last.current;
  const box = useRef<HTMLDivElement>(null);
  const kind = strip?.kind;
  useEffect(() => {
    if (kind)
      move(box.current, [{ transform: "translateY(130px)" }, { transform: "none" }], {
        duration: ms("signal"),
        calm: [{ opacity: 0 }, { opacity: 1 }],
      });
  }, [kind]);
  if (!shown) return null;
  const stories = [...items.values()].filter(
    (i) => texts.has(i.id) && i.state !== "finished" && i.state !== "removed",
  ).length;
  const episodes = [...app.shelf.live.value.all.values()].filter((d) => d.step === "here").length;
  return (
    <div className="strip-place" data-on={strip ? "" : undefined}>
      <div
        className="strip"
        data-kind={shown.kind}
        ref={box}
        role="status"
        inert={!strip}
        onClick={() => app.show(null)}
      >
        {shown.kind !== "on" ? (
          <>
            <div className="strip-sea" aria-hidden>
              <Water
                period={65}
                amplitude={3}
                height={40}
                width={100}
                seconds={16}
                top={54}
                fill="color-mix(in srgb, var(--deep) 60%, #8FA8E6)"
              />
            </div>
            <Boat scale={0.85} />
            <svg
              className="anchor"
              width="60"
              height="60"
              viewBox="0 0 60 60"
              fill="none"
              aria-hidden
            >
              <path d="M40 12 V34" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
              <path
                d="M33 32 a7 7 0 0 0 14 0"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
            <div>
              <strong>{shown.kind === "off" ? "No signal" : "The server has trouble"}</strong>
              <span>
                {shown.kind === "trouble"
                  ? shown.text
                  : `${[
                      stories || !episodes ? count(stories, "story", "stories") : "",
                      episodes ? count(episodes, "episode", "episodes") : "",
                    ]
                      .filter(Boolean)
                      .join(" and ")} ${stories + episodes === 1 ? "is" : "are"} here.`}
              </span>
            </div>
          </>
        ) : (
          <>
            <span className="strip-wifi">
              <Icon name="wifi" size={38} />
            </span>
            <div className="fleet" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} style={{ animationDelay: `${0.3 + i * 0.22}s` }}>
                  <Boat scale={0.42} />
                </span>
              ))}
            </div>
            <div>
              <strong>Back online</strong>
              <span>{online(shown.sent, shown.fresh)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const online = (sent: number, fresh: number) =>
  sent && fresh
    ? `${sent} finished ${sent === 1 ? "thing" : "things"} sent, ${fresh} new ${fresh === 1 ? "one" : "ones"} here.`
    : sent
      ? `Sent ${count(sent, "thing", "things")} you did.`
      : fresh
        ? `${fresh} new ${fresh === 1 ? "one" : "ones"} here.`
        : "Everything is up to date.";

/** Nothing is switched on. */
export function NoSources() {
  return (
    <div className="no-sources">
      <Block
        colour="aqua"
        title="What do you like?"
        text="Nothing is switched on yet, so there is nothing to put on the table."
        act="Choose"
        onAct={() => hop(home("setup"))}
      >
        <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
      </Block>
    </div>
  );
}

/** The session is over. What is on the device can still be read. */
export function SignedOut() {
  const app = useApp();
  return (
    <div className="signed-out" role="alertdialog" aria-label="Signed out">
      <span>
        This device was signed out. What you did here is kept, and is sent when you are back in.
      </span>
      <button type="button" className="act" onClick={() => hop(home("signin"))}>
        Sign in
      </button>
      <button type="button" className="act" onClick={() => app.view.set({ signedOut: false })}>
        Later
      </button>
    </div>
  );
}

/** What the keys do, wherever one is. */
export function Keys() {
  const app = useApp();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element | null)?.closest?.("input, textarea, [role=slider]");
      const { layers, menu } = app.view.value;
      if (document.documentElement.dataset.lock) return;
      if (e.key === "Escape" && !menu && layers.length && !e.defaultPrevented) return close();
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/" && !layers.includes("search")) {
        e.preventDefault();
        open(app, "search");
      } else if (
        e.key === " " &&
        app.player.live.value.episode &&
        !(e.target as Element | null)?.closest?.("button, a, summary")
      ) {
        if (layers.at(-1) === "reader") return;
        e.preventDefault();
        app.player.toggle();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [app]);
  return null;
}
