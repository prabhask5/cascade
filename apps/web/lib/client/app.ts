// The app, apart from how it looks: what is on the device, what is on the screen, and
// everything that can be done. The screens call this and draw what it says.
import type {
  Body,
  CatalogueEntry,
  Changes,
  DealResponse,
  Episode,
  Item,
  ItemKind,
  Settings,
} from "@cascade/shared/api";
import { type Elsewhere, type NewNote, Store, Sync, type Transport } from "@cascade/local";
import { plural } from "@cascade/shared";
import { again } from "./again";
import { call, currentSession, type Method, reach, Refused } from "./api";
import { open } from "./go";
import { deviceName, home, isDemo, note, PICTURES, recall } from "./device";
import { DownloadShelf, fileAddress } from "./downloads";
import { hop } from "./hop";
import { Live } from "./live";
import { Player } from "./player";
import { queued, type Slip, SLIPS } from "./messages";
import { applyTheme } from "./theme";
import { log, watch } from "./watch";

export type Tab = "browse" | "listen" | "saved";
/** Settings, and the pages behind it. */
export type SetLayer =
  | "settings"
  | "sources"
  | "here"
  | "looks"
  | "passcode"
  | "new-passcode"
  | "devices"
  | "tokens"
  | "connection"
  | "files"
  | "about"
  | "refused";
export type Layer = "reader" | "search" | "player" | SetLayer;
/** What cannot be undone, asked first. */
export interface Question {
  question: string;
  /** What happens, in a line. */
  about: string;
  /** What the button says that does it: the verb itself. */
  verb: string;
}
export type Asked = Question & { answer: (is: boolean) => void };
export type Filter = "all" | "wiki" | "scp" | "tale" | "feed";
export type Shelf = "saved" | "finished";
export type Undo = () => void;

export interface View {
  tab: Tab;
  /** What lies over the tabs, the top one last. Back takes the top one away. */
  layers: readonly Layer[];
  filter: Filter;
  part: "scp" | "tale" | "group";
  cls: string | null;
  shelf: Shelf;
  reading: { id: string | null; item: Item | null; entry: CatalogueEntry | null } | null;
  menu: { item: string } | { episode: number } | null;
  asked: Asked | null;
  /** The address is of nothing: that is said in the place of a tab. */
  lost: boolean;
  /** What was last done on another device. */
  news: Elsewhere | null;
  /** What there is to say, the first of it on the page. */
  slips: readonly Slip[];
  /** Whether the server can be reached. */
  signal: boolean;
  dealing: boolean;
  /** Ids just put on the table by this device's asking: they are dealt in, not just there. */
  /** The first copy is still being fetched: 0 opening, 1 fetching, 2 ready. */
  first: 0 | 1 | 2 | null;
}

/** What the app is given: the real server, or the demo's own. */
export interface Backend {
  demo: boolean;
  call: <T>(method: Method, path: string, body?: unknown) => Promise<T>;
  transport: Transport;
}

const real: Backend = {
  demo: false,
  call,
  transport: {
    notes: async (notes) =>
      (
        await call<{ results: Awaited<ReturnType<Transport["notes"]>> }>("POST", "/notes", {
          notes,
        })
      ).results,
    changes: (after) => call<Changes>("GET", `/sync?after=${after}`),
    bodies: (ids) => call("POST", "/items/bodies", { ids }),
    body: async (id) => (await call<{ body: Body }>("GET", `/items/${id}`)).body,
    titles: () => call("GET", "/catalogue/titles"),
  },
};

const pictures = () => again(() => import("./pictures"));
/** Realtime may miss one: the open app asks besides. */
const ASK_EVERY = 30_000;
/** Out of sight for this long, it lets go of the stream. */
const LET_GO = 30_000;
/** So many seconds further on another device is worth a word. */
const FURTHER = 15;
/** New things are dealt when the app is opened, this long after the last time. */
const DEAL_AFTER = 4 * 36e5;

export class App {
  store = new Store({
    onElsewhere: (news) => this.elsewhere(news),
    onRefused: () => this.tell(SLIPS.refused(() => open(this, "refused"))),
  });
  view = new Live<View>({
    tab: "browse",
    layers: [],
    filter: "all",
    part: "scp",
    cls: null,
    shelf: "saved",
    reading: null,
    menu: null,
    asked: null,
    news: null,
    lost: false,
    slips: [],
    signal: true,
    dealing: false,
    first: null,
  });
  sync!: Sync;
  player: Player;
  shelf: DownloadShelf;
  backend: Backend;
  private stops: (() => void)[] = [];
  private kickTimer: ReturnType<typeof setTimeout> | undefined;
  private reached: boolean | null = null;
  /** How often in a row the server was there and it did not go through. */
  private misses = 0;
  private sentAway = 0;

  constructor(backend: Backend = real) {
    this.backend = backend;
    this.shelf = new DownloadShelf(this.backend.call, () => this.view.value.signal);
    this.player = new Player({
      device: this.device,
      file: (number) => (backend.demo ? Promise.resolve(null) : fileAddress(number)),
      away: (number) =>
        this.view.value.signal && !backend.demo ? `/api/v1/episodes/${number}/audio` : null,
      listen: (number) => this.store.snapshot.listens.get(number),
      place: (number, second, duration) =>
        this.act(
          {
            kind: "listen",
            number,
            second,
            ...(duration > 0 ? { duration } : {}),
            device: this.device(),
          },
          20_000,
        ),
      heard: (number) => this.act({ kind: "heard", number, heard: true }),
    });
  }
  private named: string | null = null;
  device = (): string =>
    (this.named ??=
      typeof window === "undefined" ? "" : `${deviceName()} ${recall("device", "")}`.trim());
  private online = (): boolean => typeof window === "undefined" || navigator.onLine;

  // ── beginning ────────────────────────────────────────────────────────────
  async start(): Promise<void> {
    if (!recall("device", "")) note("device", Math.random().toString(36).slice(2, 5));
    this.sync = new Sync(this.store, this.backend.transport, {
      onTexts: (bodies) => this.keepPictures(bodies.map((b) => b.html)),
      onAuth: () => this.tell(SLIPS.signedOut(() => hop(home("signin")))),
      onRun: (run) => void this.heardFrom(run),
    });
    if (this.backend.demo) {
      this.applySettings(this.store.snapshot.settings, true);
      this.stops.push(this.store.subscribe(() => this.applySettings(this.store.snapshot.settings)));
      return;
    }
    this.view.set({ first: null });
    try {
      await this.store.open();
    } catch (error) {
      // No IndexedDB (a private window, for one): it works while it is open, with signal.
      console.warn("[app] nothing can be kept on this device", error);
      this.store.begin();
    }
    this.applySettings(this.store.snapshot.settings, true);
    this.stops.push(this.store.subscribe(() => this.applySettings(this.store.snapshot.settings)));
    if (!this.store.snapshot.filled) {
      this.view.set({ first: this.online() ? 1 : 0 });
      // The scene is over when there is something to show: the texts may still be on their way.
      const done = this.store.subscribe(() => {
        if (!this.store.snapshot.filled) return;
        done();
        this.view.set({ first: 2 });
        setTimeout(() => this.view.set({ first: null }), 700);
      });
      this.stops.push(done);
    }
    this.shelf.onHere = () => {
      void this.sync.kick();
      this.keepArt();
    };
    this.shelf.start();

    const on = (target: EventTarget, name: string, act: () => void) => {
      target.addEventListener(name, act);
      this.stops.push(() => target.removeEventListener(name, act));
    };
    on(window, "online", () => void this.sync.kick());
    on(window, "offline", () => void this.missed());
    on(document, "visibilitychange", () => {
      clearTimeout(this.leaving);
      if (document.hidden) {
        // Out of sight, nobody hears it.
        this.leaving = setTimeout(() => this.deafen(), LET_GO);
        return;
      }
      this.hear();
      this.seen = false;
      void this.arrive();
    });
    this.hear();
    // A safety net: Realtime is a hint, and not a promise.
    const asking = setInterval(() => !document.hidden && void this.sync.kick(), ASK_EVERY);
    this.stops.push(() => (clearInterval(asking), this.deafen()));
    await this.arrive();
  }
  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.sync?.stop();
  }

  private unhear: (() => void) | null = null;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  /** Hears of changes as they happen, for as long as somebody looks. */
  private hear(): void {
    if (this.unhear) return;
    let gone = false;
    let stop = () => {};
    this.unhear = () => ((gone = true), stop());
    void import("@cascade/local/realtime").then(({ listen }) => {
      if (gone) return;
      const access = async () => {
        const s = await currentSession();
        return {
          url: s.supabase_url,
          anonKey: s.anon_key,
          token: s.access_token,
          expiresAt: s.expires_at,
        };
      };
      stop = listen(access, () => !document.hidden && void this.sync.kick(), {
        on: (on) => (watch.live = { ...watch.live, on }),
        heard: (table, { state, kept, device }) => {
          const at = Date.now();
          watch.live = { on: true, heard: watch.live.heard + 1, last: at };
          const path = `${table} ${kept && state === "later" ? "saved" : (state ?? "")} ${device ?? ""}`;
          log({ at, method: "LIVE", path, status: null, ms: 0 });
        },
      });
    });
  }
  private deafen(): void {
    this.unhear?.();
    this.unhear = null;
    watch.live = { ...watch.live, on: false };
  }

  /** It has caught up since it was last out of sight: what comes from now on is news. */
  private seen = false;
  /** This device has asked for new things: they are no news. */
  private mine = 0;
  /** Something that was done on another device has come. */
  private elsewhere = (news: Elsewhere): void => {
    if (!this.seen || document.hidden) return;
    const { episode, second } = this.player.live.value;
    const heard = news.listens.find((l) => l.number === episode?.number);
    // What is being listened to never moves by itself.
    if (heard && !heard.heard && heard.device !== this.device() && heard.second > second + FURTHER)
      this.tell(
        SLIPS.further((heard.device ?? "other device").replace(/,.*| \w{3}$/g, ""), () =>
          this.player.seek(heard.second),
        ),
      );
    if (!this.mine) this.view.set({ news });
  };

  /** The app was opened, or came back to the front. */
  private async arrive(): Promise<void> {
    const ok = await this.sync.kick();
    this.shelf.tidy(this.store.snapshot.listens, this.player.live.value.episode?.number ?? null);
    if (!ok) return;
    this.shelf.carryOn();
    this.keepArt();
    const table = [...this.store.snapshot.items.values()].filter((i) => i.state === "table").length;
    // A device that has just joined shows what is there: it is no reason to deal more.
    const last = recall<number | null>("dealt", null);
    if (last === null) note("dealt", Date.now());
    if (Date.now() - (last ?? Date.now()) > DEAL_AFTER || table < 6)
      await this.deal({ count: table < 6 ? 20 : 8, quiet: true });
  }

  private async heardFrom(run: {
    ok: boolean;
    sent: number;
    fresh: number;
    error?: unknown;
  }): Promise<void> {
    if (!run.ok) return this.missed(run.error);
    // An answer that was already on its way when the signal went says nothing of now.
    if (!this.online() && (await reach()) === "no") return;
    const was = this.reached;
    this.reached = true;
    this.view.set({ signal: true });
    this.sentAway += run.sent;
    this.unsay("signed out");
    if (was === false || this.misses > 1) {
      this.tell(SLIPS.back(this.sentAway));
      this.shelf.carryOn();
    }
    this.misses = 0;
    this.seen = true;
    this.sentAway = 0;
  }
  /** Something did not go through. That there is no signal is said when nothing answers at all. */
  private async missed(error?: unknown): Promise<void> {
    if (error) console.warn("[sync]", error);
    let answers = await reach();
    if (answers === "no" && this.online()) {
      // One lost request is no lost signal.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      answers = await reach();
    }
    if (answers === "no") {
      if (this.reached !== false) this.lost();
    } else if (error && ++this.misses === 2) this.tell(SLIPS.server(() => void this.sync.kick()));
  }
  private lost(): void {
    this.reached = false;
    this.sentAway = 0;
    this.view.set({ signal: false });
    this.tell(SLIPS.lost(this.here()));
  }
  /** "11 stories and 3 episodes are here." */
  private here(): string {
    const { items, texts } = this.store.snapshot;
    const stories = [...items.values()].filter(
      (i) => texts.has(i.id) && i.state !== "finished" && i.state !== "removed",
    ).length;
    const episodes = [...this.shelf.live.value.all.values()].filter((d) => d.step === "here").length;
    const all = [
      stories || !episodes ? plural(stories, "story", "stories") : "",
      episodes ? plural(episodes, "episode") : "",
    ].filter(Boolean);
    return `${all.join(" and ")} ${stories + episodes === 1 ? "is" : "are"} here.`;
  }

  // ── messages ─────────────────────────────────────────────────────────────
  /** Says something, at once or when what is being said has been. */
  tell(slip: Slip): void {
    this.view.set({ slips: queued(this.view.value.slips, slip) });
  }
  unsay(about: string): void {
    const { slips } = this.view.value;
    if (slips.some((each) => each.about === about))
      this.view.set({ slips: slips.filter((each) => each.about !== about) });
  }
  say(text: string, undo: Undo | null = null): void {
    this.tell(undo ? SLIPS.undo(text, undo) : SLIPS.said(text));
  }

  private applied: Settings | null = null;
  private applySettings(settings: Settings, first = false): void {
    if (settings === this.applied) return;
    if (this.store.snapshot.filled && settings.theme !== this.applied?.theme)
      applyTheme(settings.theme, !first && this.applied !== null);
    this.player.setSpeed(settings.speed);
    document.documentElement.style.setProperty("--reading", `${settings.text_size}px`);
    this.applied = settings;
  }

  // ── pictures ─────────────────────────────────────────────────────────────
  private keepPictures(texts: string[]): void {
    if (!this.backend.demo) void pictures().then((m) => m.keepIn(this, texts));
  }
  /** The paper of everything on the table, and none of what has gone. */
  keepArt(): void {
    if (!this.backend.demo) void pictures().then((m) => m.keepArt(this));
  }

  // ── acting ───────────────────────────────────────────────────────────────
  /** Done on the device at once; sent soon after. */
  act(what: NewNote, within = 400): void {
    void this.store.act(what);
    clearTimeout(this.kickTimer);
    if (this.sync) this.kickTimer = setTimeout(() => void this.sync.kick(), within);
  }

  /** Asks in a window of its own, and answers whether to go on. */
  ask = (question: Question): Promise<boolean> =>
    new Promise((answer) => this.view.set({ asked: { ...question, answer } }));

  item = (id: string): Item | undefined =>
    this.store.snapshot.items.get(id) ??
    (this.view.value.reading?.item?.id === id ? this.view.value.reading.item : undefined);

  /** Puts an item where it was. */
  private back(item: Item): Undo {
    return () => {
      this.act({ kind: "undo", item: item.id, state: item.state, kept: item.kept });
    };
  }
  done(id: string, then?: Undo): void {
    const item = this.item(id);
    if (!item) return;
    this.act({ kind: "done", item: id });
    const back = this.back(item);
    this.say(`Done with ${short(item.title)}`, () => {
      back();
      then?.();
    });
  }
  remove(id: string, then?: Undo): void {
    const item = this.item(id);
    if (!item) return;
    this.act({ kind: "remove", item: id });
    const back = this.back(item);
    this.say("Removed. Search still finds it.", () => {
      back();
      then?.();
    });
  }
  /** Into Saved, or out of it: back to Browse, or, when it is read, it stays in Finished. */
  save(id: string, kept = true): void {
    const item = this.item(id);
    if (!item) return;
    this.act({ kind: "keep", item: id, kept });
    this.say(
      kept
        ? "Saved. It stays until you take it out."
        : `Out of Saved, ${item.state === "finished" ? "still in Finished" : "back in Browse"}`,
      this.back(item),
    );
  }
  /** Back on the table, from Finished or from a search. */
  putBack(id: string): void {
    const item = this.item(id);
    if (!item) return;
    this.act({ kind: "undo", item: id, state: "table" });
    this.say("Back on the table", this.back(item));
  }

  private asked = 0;
  async deal({
    count = 12,
    below = false,
    quiet = false,
  }: { count?: number; below?: boolean; quiet?: boolean } = {}): Promise<void> {
    if (this.view.value.dealing) return;
    if (!this.view.value.signal && (quiet || !(await this.sync.kick()))) {
      if (!quiet) this.tell(SLIPS.lost(this.here()));
      return;
    }
    const mine = ++this.asked;
    const { filter, part } = this.view.value;
    const kind: ItemKind | undefined =
      filter === "all" ? undefined : filter === "scp" ? part : filter;
    this.mine++;
    this.view.set({ dealing: true });
    try {
      const { dealt } = await this.backend.call<DealResponse>("POST", "/table/deal", {
        count,
        below,
        ...(kind ? { kind } : {}),
      });
      note("dealt", Date.now());
      await this.sync.kick();
      // A run that was under way may have looked before the deal: it goes once more by itself.
      if (dealt) this.keepArt();
      else if (!quiet) this.say("Nothing new is ready yet. More is being fetched.");
    } catch (error) {
      if (!quiet)
        this.say(
          error instanceof Refused
            ? error.message
            : "The server was not reached. What you have is all here.",
        );
    } finally {
      this.mine--;
      if (mine === this.asked) this.view.set({ dealing: false });
    }
  }

  /** Fetches something of the catalogue: with its text, and onto the table. */
  async fetchEntry(key: string): Promise<{ item: Item; body: Body }> {
    const got = await this.backend.call<{ item: Item; body: Body }>("POST", "/catalogue/fetch", {
      key,
    });
    await this.store.keepTexts([got.body]);
    void this.sync.kick();
    return got;
  }
  async textOf(id: string): Promise<Body> {
    const here = await this.store.text(id);
    if (here) return here;
    const { body } = await this.backend.call<{ body: Body }>("GET", `/items/${id}`);
    await this.store.keepTexts([body]);
    this.keepPictures([body.html]);
    return body;
  }

  settings(changes: Partial<Settings>): void {
    this.act({ kind: "settings", changes });
  }

  // ── episodes ─────────────────────────────────────────────────────────────
  async withActs(episode: Episode): Promise<Episode> {
    const known = this.store.snapshot.episodes.get(episode.number) ?? episode;
    if (known.acts.length || !this.view.value.signal || this.backend.demo) return known;
    try {
      return await this.backend.call<Episode>("GET", `/episodes/${episode.number}`);
    } catch {
      return known;
    }
  }
  /** Puts an episode in the player and opens it, playing if its sound can be had. */
  async listenTo(number: number, play = true): Promise<void> {
    const episode = this.store.snapshot.episodes.get(number);
    if (!episode) return;
    const { step } = this.shelf.live.value.all.get(number) ?? {};
    // On its way here, the server has it whole: it plays from there meanwhile.
    if (
      play &&
      step !== "here" &&
      !(step === "coming" && this.view.value.signal) &&
      !this.backend.demo
    ) {
      this.shelf.get(number);
      play = false;
    }
    if (play) void this.player.play(episode);
    else if (this.player.live.value.episode?.number !== number || !this.player.live.value.playing)
      void this.player.load(episode);
    const full = await this.withActs(episode);
    if (this.player.live.value.episode?.number === number) this.player.live.set({ episode: full });
  }

}

/** Takes everything of the owner's off this device. */
export async function forgetDevice(): Promise<void> {
  // What is here is the owner's, and not the demo's to take.
  if (isDemo()) return;
  indexedDB.deleteDatabase("cascade");
  if (typeof caches !== "undefined") await caches.delete(PICTURES);
  for (const name of ["wants", "pinned", "dealt", "counts", "lock", "lock-seen"]) note(name, null);
  await navigator.storage
    ?.getDirectory?.()
    .then((dir) => dir.removeEntry("episodes", { recursive: true }))
    .catch(() => {});
}

const short = (title: string) => (title.length > 26 ? `${title.slice(0, 24).trimEnd()}…` : title);
