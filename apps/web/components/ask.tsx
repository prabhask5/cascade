// Asking first: what cannot be undone is asked in a window, which slides up from the bottom of a phone
// and stands in the middle of a computer's page. What can be undone does not ask.
import { useLayoutEffect, useRef } from "react";
import type { Asked } from "@/lib/client/app";
import { useApp, useView } from "@/lib/client/go";
import { EASE, move, over } from "@/lib/motion";
import "./settings/set.css";
import "./ask.css";
import { isWide } from "./table";

export function Ask() {
  const asked = useView((v) => v.asked);
  return asked && <Window key={asked.question} {...asked} />;
}

function Window({ question, about, verb, answer }: Asked) {
  const app = useApp();
  const box = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  useLayoutEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    move(shade.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    move(
      box.current,
      isWide()
        ? [
            { opacity: 0, transform: "translateY(4%)" },
            { opacity: 1, transform: "none" },
          ]
        : [{ transform: "translateY(110%)" }, { transform: "none" }],
      { duration: isWide() ? 260 : 420, easing: isWide() ? EASE.out : EASE.lively },
    );
    return () => was?.focus({ preventScroll: true });
  }, []);
  const leave = async (is: boolean) => {
    if (leaving.current) return;
    leaving.current = true;
    const away = { duration: 220, fill: "forwards" as const, easing: "ease-in" };
    await Promise.all([
      over(move(shade.current, [{ opacity: 1 }, { opacity: 0 }], away)),
      over(
        move(
          box.current,
          isWide()
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [{ transform: "none" }, { transform: "translateY(110%)" }],
          { ...away, calm: [{ opacity: 1 }, { opacity: 0 }] },
        ),
      ),
    ]);
    app.view.set({ asked: null });
    answer(is);
  };
  return (
    <div className="asking" data-dims>
      <div className="asking-shade" ref={shade} onClick={() => void leave(false)}>
        {/* What is under the page is as dark. */}
        <i className="foot" aria-hidden />
      </div>
      <div
        className="asking-box"
        role="alertdialog"
        aria-modal="true"
        aria-label={question}
        aria-describedby="asking-about"
        tabIndex={-1}
        ref={box}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") void leave(false);
        }}
      >
        <h2>{question}</h2>
        <p id="asking-about">{about}</p>
        <div className="two">
          <button type="button" className="key danger" onClick={() => void leave(true)}>
            {verb}
          </button>
          <button type="button" className="key" onClick={() => void leave(false)}>
            Stay
          </button>
        </div>
      </div>
    </div>
  );
}
