// Choosing a passcode, on the keys it is then asked for with: a new one, and that one once more; and
// before them, where there is one already, the one it is now.
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { tooMany } from "@/lib/client/words";
import { EASE, move, over } from "@/lib/motion";
import "./code.css";
import { Dots, FULL_MS, Keys, keysTyped, shake, wait } from "./pad";

export type Ask = "now" | "fresh" | "again";
/** What is not right, and what is asked again because of it. */
export interface Refusal {
  said: string;
  ask: Ask;
}
/** The one there is now was wrong; or there were too many of those, and none is taken until then. */
export type NotNow = { said: string } | { until: number };

const LEAST = 6;
const MOST = 12;
const LONGER = "Longer";

export function Choosing({
  first,
  now = LEAST,
  words,
  onNow,
  onChosen,
  children,
}: {
  first: "now" | "fresh";
  /** How many digits the passcode there is now has. */
  now?: number;
  /** For each thing asked: its title, and a line under it. */
  words: Record<Ask, readonly [title: string, line: string]>;
  /** Says what is wrong with the passcode now, or nothing. */
  onNow?: (now: string) => Promise<NotNow | undefined>;
  onChosen: (chosen: string, now: string) => Promise<Refusal | undefined>;
  /** Under the keys. */
  children?: ReactNode;
}) {
  const [ask, setAsk] = useState<Ask>(first);
  const [length, setLength] = useState(first === "now" ? now : LEAST);
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState("");
  const [isClosed, setIsClosed] = useState(false);
  const words_ = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  /** What the next key has to know at once: two can come before the dots are drawn again. */
  const it = useRef({
    typed: "",
    now: "",
    fresh: "",
    length,
    ask,
    busy: false,
    /** Pressed while something was still being looked at: they have their turn after it. */
    early: [] as string[],
  });
  const [checked, setChecked] = useState(false);
  const set = (next: string) => {
    it.current.typed = next;
    setTyped(next);
  };
  /** What was asked leaves to the left, and the next thing comes from the right. */
  const turnTo = async (next: Ask, why = "") => {
    const long = next === "now" ? now : next === "fresh" ? LEAST : it.current.length;
    const away = move(
      words_.current,
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translateX(-24px)" },
      ],
      { duration: 130, easing: "ease-in", fill: "forwards" },
    );
    await over(away);
    Object.assign(it.current, { ask: next, length: long, typed: "" });
    setAsk(next);
    setLength(long);
    setTyped("");
    setSaid(why);
    away?.cancel();
    void move(
      words_.current,
      [
        { opacity: 0, transform: "translateX(24px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing: EASE.out },
    );
  };
  const wrong = async (text: string) => {
    setSaid(text);
    it.current.early = [];
    await shake(dots.current);
    set("");
  };
  /** Too many wrong ones: it says how long, and counts down. */
  const closed = async (until: number) => {
    setIsClosed(true);
    await wrong(tooMany(until - Date.now()));
    while (dots.current && until > Date.now()) {
      setSaid(tooMany(until - Date.now()));
      await wait((until - Date.now()) % 1000 || 1000);
    }
    setIsClosed(false);
    setSaid("");
  };
  const answer = async (given: string) => {
    const state = it.current;
    state.busy = true;
    /** For as long as somebody else has to be asked. */
    const asking = async <T,>(asked: Promise<T> | undefined): Promise<T | undefined> => {
      setChecked(true);
      try {
        return await asked;
      } finally {
        setChecked(false);
      }
    };
    try {
      if (state.ask === "now") {
        const not = await asking(onNow?.(given));
        if (not && "until" in not) return await closed(not.until);
        if (not) return await wrong(not.said);
        state.now = given;
        return await turnTo("fresh");
      }
      if (state.ask === "fresh") {
        state.fresh = given;
        return await turnTo("again");
      }
      if (given !== state.fresh) {
        const another = "That was another one. From the start.";
        await wrong(another);
        return await turnTo("fresh", another);
      }
      const refused = await asking(onChosen(given, state.now));
      if (!refused) return;
      await wrong(refused.said);
      await turnTo(refused.ask, refused.said);
    } finally {
      state.busy = false;
      while (state.early.length > 0 && !state.busy) latest.current(state.early.shift() as string);
    }
  };
  const press = (key: string) => {
    const state = it.current;
    if (state.busy) return void state.early.push(key);
    if (key === LONGER) return longer();
    const next = key === "Delete" ? state.typed.slice(0, -1) : state.typed + key;
    set(next);
    if (next) setSaid("");
    if (next.length < state.length) return;
    state.busy = true;
    // The last dot is seen full for a moment.
    void wait(FULL_MS).then(() => answer(next));
  };
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  });
  useLayoutEffect(() => {
    setReady(true);
    return keysTyped((key) => latest.current(key));
  }, []);
  const longer = () => {
    const state = it.current;
    if (state.ask !== "fresh" || state.length >= MOST) return;
    state.length++;
    setLength(state.length);
  };

  return (
    <div className="choosing" data-ask={ask} data-ready={ready || undefined}>
      <div ref={words_}>
        <h1>{words[ask][0]}</h1>
        <p className="say">{words[ask][1]}</p>
        <Dots
          typed={typed.length}
          length={length}
          label={words[ask][0]}
          checked={checked}
          ref={dots}
        />
        <p className="code-said" role="alert">
          {said}
        </p>
      </div>
      <Keys
        onKey={press}
        closed={isClosed}
        spare={
          <button
            type="button"
            data-word
            style={ask === "fresh" ? undefined : { visibility: "hidden" }}
            disabled={length >= MOST}
            aria-label="Longer: one more digit"
            onClick={() => press(LONGER)}
          >
            {LONGER}
          </button>
        }
      />
      {children}
    </div>
  );
}
