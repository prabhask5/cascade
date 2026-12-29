// What a note does, on the device. The same rules are in Postgres (0002_sync.sql,
// cr_apply_note); a parity test runs both over the same notes and holds them together.
import type { Item, Listen, Note, Settings } from "@cascade/shared/api";

const BEFORE = "-infinity";
const when = (at: string) => (at === BEFORE ? -Infinity : Date.parse(at));

/** The item after a note about it. The same object when nothing changes. */
export function applyToItem(item: Item, note: Note): Item {
  switch (note.kind) {
    case "place": {
      const place = Math.max(item.place, Math.min(1, Math.max(0, note.place)));
      return place === item.place ? item : { ...item, place };
    }
    case "undo":
      if (when(item.at) > when(note.at)) return item;
      return {
        ...item,
        state: note.state,
        kept: note.kept ?? item.kept,
        at: note.at,
        finished_at: note.state === "finished" ? (item.finished_at ?? note.at) : null,
      };
    case "done":
      return item.state === "finished"
        ? item
        : { ...item, state: "finished", place: 1, at: note.at, finished_at: note.at };
    // Saved: out of Browse, and here until it is taken out, also when it is finished.
    case "keep": {
      // That it is read says nothing about whether it is saved; anything else later than this does.
      if (item.state !== "finished" && when(item.at) > when(note.at)) return item;
      const begun = item.place > 0 ? "open" : "table";
      const state =
        item.state === "finished"
          ? "finished"
          : note.kept
            ? "later"
            : item.state === "later"
              ? begun
              : item.state;
      if (state === item.state)
        return item.kept === note.kept ? item : { ...item, kept: note.kept };
      return { ...item, kept: note.kept, state, at: note.at, finished_at: null };
    }
    case "open":
    case "later":
    case "remove":
      if (item.state === "finished" || when(item.at) > when(note.at)) return item;
      if (note.kind === "open" && item.state !== "table") return item;
      return {
        ...item,
        state: note.kind === "remove" ? "removed" : note.kind,
        kept: note.kind === "open" ? item.kept : note.kind === "later",
        at: note.at,
        finished_at: null,
      };
    default:
      return item;
  }
}

export const unheard = (number: number): Listen => ({
  number,
  second: 0,
  furthest: 0,
  duration: null,
  heard: false,
  heard_at: null,
  on_list: false,
  list_order: null,
  at: "-infinity",
  device: null,
});

export function applyToListen(listen: Listen, note: Note): Listen {
  switch (note.kind) {
    case "listen": {
      // It goes on from what is here: by the same device, or by one that had seen this.
      const follows =
        when(listen.at) <= when(note.at) &&
        (listen.device === (note.device ?? null) || when(listen.at) === when(note.base ?? BEFORE));
      // Two devices, and neither knew of the other: the furthest stays.
      if (!follows && note.second <= listen.second) return listen;
      return {
        ...listen,
        second: note.second,
        furthest: Math.max(listen.furthest, note.second),
        duration: note.duration ?? listen.duration,
        device: note.device ?? null,
        at: when(listen.at) > when(note.at) ? listen.at : note.at,
      };
    }
    case "heard":
      return note.heard
        ? {
            ...listen,
            heard: true,
            heard_at: note.at,
            at: when(listen.at) > when(note.at) ? listen.at : note.at,
          }
        : {
            ...listen,
            heard: false,
            heard_at: null,
            second: 0,
            furthest: 0,
            at: when(listen.at) > when(note.at) ? listen.at : note.at,
          };
    case "list":
      return { ...listen, on_list: note.on, list_order: note.order ?? listen.list_order };
    default:
      return listen;
  }
}

export const DEFAULTS: Settings = {
  theme: "system",
  text_size: 19,
  speed: 1,
  widths: { wiki: 34, scp: 22, tale: 20, feed: 24 },
  lock_after_s: null,
};
export const applyToSettings = (settings: Settings, note: Note): Settings =>
  note.kind === "settings" ? { ...settings, ...note.changes } : settings;
