// The sheet that rises when a card or an episode is held, with what can be done with it.
import { type ReactNode, useCallback, useLayoutEffect, useRef } from "react";
import { effects } from "@/lib/client/effects-later";
import { close as back, useApp, useStore, useView } from "@/lib/client/go";
import { EASE, move, ms, over } from "@/lib/motion";
import { cardOf, soon, useFinish } from "./card";
import { Edge, Icon, type IconName } from "./paper";

interface Choice {
  icon: IconName;
  label: string;
  says: string;
  colour: string;
  act: () => void;
}

/** A paper sheet in reach of the thumb. */
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const go = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    void over(
      move(sheet.current, [{ transform: "none" }, { transform: "translateY(110%)" }], {
        duration: 260,
        easing: EASE.inOut,
        fill: "forwards",
        calm: [{ opacity: 1 }, { opacity: 0 }],
      }),
    ).then(close);
  }, [close]);
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    move(sheet.current, [{ transform: "translateY(100%)" }, { transform: "none" }], {
      duration: ms("settle"),
    });
    sheet.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <div
      className="over"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          go();
        }
        if (e.key !== "Tab") return;
        const all = [
          ...(sheet.current?.querySelectorAll<HTMLElement>("button, input, select") ?? []),
        ];
        const [first, last] = [all[0], all.at(-1)];
        if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <div className="over-away" onPointerDown={go} aria-hidden />
      <div
        className="sheet"
        ref={sheet}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <Edge seed={7} height={30} />
        <div>
          <h2>{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Choices({ list, close }: { list: readonly Choice[]; close: () => void }) {
  return (
    <div className="choices">
      {list.map(({ icon, label, says, colour, act }) => (
        <button
          key={label}
          type="button"
          style={{ background: `var(--${colour})` }}
          onClick={() => {
            close();
            act();
          }}
        >
          <Icon name={icon} size={24} width={2} />
          <span>
            <strong>{label}</strong>
            <small>{says}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

export function Menu() {
  const app = useApp();
  const finish = useFinish();
  const menu = useView((v) => v.menu);
  const inReader = useView((v) => v.layers.at(-1) === "reader");
  const close = useCallback(() => app.view.set({ menu: null }), [app]);
  const id = menu && "item" in menu ? menu.item : null;
  const item =
    useStore(useCallback((s) => (id ? s.items.get(id) : undefined), [id])) ??
    (id ? app.item(id) : undefined);
  if (!menu) return null;
  if ("episode" in menu) return <EpisodeMenu number={menu.episode} close={close} />;
  if (!item) return null;
  const { state, kept } = item;
  const list: Choice[] = [];
  if (inReader)
    list.push({
      icon: "save",
      label: kept ? "No longer keep it" : "Keep it",
      says: kept ? "Goes from Saved, Kept" : "Stays in Saved, Kept, also when it is done",
      colour: "but",
      act: () => app.keepIt(item.id, !kept),
    });
  if (state === "finished" || state === "removed")
    list.push({
      icon: "undo",
      label: "Put it back",
      says: "On the table again, on top",
      colour: "peri",
      act: () => app.putBack(item.id),
    });
  else {
    if (state !== "later")
      list.push({
        icon: "save",
        label: "Keep for later",
        says: "Moves to Saved",
        colour: "peri",
        act: () => app.later(item.id),
      });
    else
      list.push({
        icon: "undo",
        label: "Back on the table",
        says: "Moves to Browse",
        colour: "peri",
        act: () => app.putBack(item.id),
      });
    if (!inReader)
      list.push({
        icon: "check",
        label: "Done with it",
        says: "Never comes back",
        colour: "pis",
        act: () => finish(item.id),
      });
    list.push({
      icon: "x",
      label: "Remove from Browse",
      says: "Only search finds it after this",
      colour: "apr",
      act: () => {
        if (inReader) back();
        setTimeout(
          () => {
            void effects()?.flyOff(cardOf(item.id), 1);
            app.remove(item.id, () => soon(() => effects()?.slideBack(cardOf(item.id), 1)));
          },
          inReader ? ms("open") + 60 : 0,
        );
      },
    });
  }
  return (
    <Sheet title={item.title} close={close}>
      <Choices list={list} close={close} />
    </Sheet>
  );
}

function EpisodeMenu({ number, close }: { number: number; close: () => void }) {
  const app = useApp();
  const episode = useStore(useCallback((s) => s.episodes.get(number), [number]));
  const listen = useStore(useCallback((s) => s.listens.get(number), [number]));
  const step = app.shelf.live.value.all.get(number)?.step;
  if (!episode) return null;
  const list: Choice[] = [];
  if (step === "here") {
    const pinned = app.shelf.isPinned(number);
    list.push({
      icon: "pin",
      label: pinned ? "Let it go when heard" : "Keep on this device",
      says: pinned ? "A day after it is heard" : "Also after it is heard",
      colour: "but",
      act: () => {
        app.shelf.pin(number, !pinned);
        app.say(pinned ? "Goes a day after it is heard" : "Kept on this device");
      },
    });
    list.push({
      icon: "x",
      label: "Remove from this device",
      says: "Your place is kept",
      colour: "apr",
      act: () => {
        app.shelf.drop(number);
        app.say("Removed from this device");
      },
    });
  } else if (step)
    list.push({
      icon: "x",
      label: "Stop the download",
      says: "What came of it is let go",
      colour: "apr",
      act: () => app.shelf.drop(number),
    });
  else
    list.push({
      icon: "dl",
      label: "Download",
      says: "For listening with no signal",
      colour: "peri",
      act: () => app.shelf.get(number),
    });
  const heard = listen?.heard ?? false;
  list.push({
    icon: heard ? "undo" : "check",
    label: heard ? "Not heard after all" : "Heard it",
    says: heard ? "Starts again from the beginning" : "Marks it, on every device",
    colour: "pis",
    act: () => app.act({ kind: "heard", number, heard: !heard }),
  });
  const mine = listen?.on_list ?? false;
  list.push({
    icon: "list",
    label: mine ? "Take off My list" : "Put on My list",
    says: mine ? "It stays in the archive" : "At the end of it",
    colour: "lil",
    act: () => {
      const last = Math.max(
        0,
        ...[...app.store.snapshot.listens.values()].map((l) => l.list_order ?? 0),
      );
      app.act(
        mine
          ? { kind: "list", number, on: false }
          : { kind: "list", number, on: true, order: last + 1 },
      );
    },
  });
  return (
    <Sheet title={episode.title} close={close}>
      <Choices list={list} close={close} />
    </Sheet>
  );
}
