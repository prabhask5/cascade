// Episodes on this device: asking the server to get one, bringing it here in pieces, and
// letting go of it. What was asked for is remembered, so a download carries on after the app
// was closed, and one asked for with no signal begins when there is some.
import type { AudioState, Listen } from "@cascade/shared/api";
import type { FromWorker, Kept, ToWorker } from "../../workers/episodes.worker";
import type { Method } from "./api";
import { note, recall } from "./device";
import { Live } from "./live";

/** wanted: not begun. server: the server is getting it. coming: on its way here. */
type DownloadStep = "wanted" | "server" | "coming" | "here" | "failed";
export interface Download {
  number: number;
  step: DownloadStep;
  /** 0 to 1: of the server's part, then of this device's. */
  part: number;
  size: number;
  message: string | null;
}
export interface Downloads {
  /** False until the device has been asked what it holds. */
  known: boolean;
  all: ReadonlyMap<number, Download>;
  /** Whether the browser promised not to clear this app's storage. Null when it was not asked. */
  lasting: boolean | null;
}

const DAY = 864e5;
const NOTHING_KEPT = "This browser keeps nothing here. Use Safari or Chrome, not a private window.";

export class DownloadShelf {
  live = new Live<Downloads>({ known: false, all: new Map(), lasting: null });
  private worker: Pick<Worker, "postMessage" | "onmessage"> | null = null;
  private wants = new Set<number>(recall<number[]>("wants", []));
  private pinned = new Set<number>(recall<number[]>("pinned", []));
  private polls = new Map<number, ReturnType<typeof setTimeout>>();
  private call: <T>(method: Method, path: string, body?: unknown) => Promise<T>;
  private online: () => boolean;
  /** One has come whole: the server has read its page for it, and knows its parts now. */
  onHere: () => void = () => {};

  constructor(call: DownloadShelf["call"], online: () => boolean) {
    this.call = call;
    this.online = online;
  }

  /** `instead`: the demo's, which keeps no files. */
  start(instead?: Pick<Worker, "postMessage" | "onmessage">): void {
    if (!instead && (typeof Worker === "undefined" || !navigator.storage?.getDirectory)) {
      this.live.set({ known: true });
      return;
    }
    this.worker = instead ?? new Worker("/demo/workers/episodes.js");
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.hear(data);
    this.send({ do: "list" });
    if (instead) return this.live.set({ lasting: true });
    void navigator.storage.persisted?.().then((lasting) => this.live.set({ lasting }));
  }
  private send = (message: ToWorker) => this.worker?.postMessage(message);
  private put(number: number, change: Partial<Download> | null): void {
    const all = new Map(this.live.value.all);
    if (change === null) all.delete(number);
    else
      all.set(number, {
        number,
        step: "wanted",
        part: 0,
        size: 0,
        message: null,
        ...all.get(number),
        ...change,
      });
    this.live.set({ all });
  }
  private want(number: number, on: boolean): void {
    if (on) this.wants.add(number);
    else this.wants.delete(number);
    note("wants", [...this.wants]);
  }

  private hear(said: FromWorker): void {
    if (said.is === "list") {
      const all = new Map(this.live.value.all);
      for (const k of said.kept) all.set(k.number, this.row(k));
      // Begun before, and not finished: it carries on.
      for (const k of said.kept) if (!k.done) this.wants.add(k.number);
      for (const number of this.wants)
        if (!all.has(number))
          all.set(number, { number, step: "wanted", part: 0, size: 0, message: null });
      this.live.set({ known: true, all });
      this.carryOn();
      return;
    }
    if (said.is === "at") {
      if (!this.wants.has(said.kept.number)) return;
      if (said.kept.done) {
        this.want(said.kept.number, false);
        this.onHere();
      }
      this.put(said.kept.number, this.row(said.kept));
      return;
    }
    if (said.why === "gone") void this.fromServer(said.number);
    else if (said.why === "full") {
      this.want(said.number, false);
      this.put(said.number, { step: "failed", message: "This device has no room for it." });
    } else if (said.why === "closed") {
      this.want(said.number, false);
      this.put(said.number, { step: "failed", message: NOTHING_KEPT });
    } else if (said.why === "away") this.put(said.number, { step: "wanted", message: null });
  }
  private row = (k: Kept): Download => ({
    number: k.number,
    step: k.done ? "here" : "coming",
    part: k.size ? k.have / k.size : 0,
    size: k.size,
    message: null,
  });

  /** Takes up everything that was asked for and is not here. */
  carryOn(): void {
    if (!this.online() || !this.live.value.known) return;
    for (const number of this.wants) {
      const step = this.live.value.all.get(number)?.step;
      if (step !== "here" && step !== "server" && !this.polls.has(number))
        void this.fromServer(number);
    }
  }

  get(number: number): void {
    if (!this.worker)
      return this.put(number, {
        step: "failed",
        message: NOTHING_KEPT,
      });
    this.want(number, true);
    this.put(number, { step: "wanted", part: 0, message: null });
    if (this.live.value.lasting !== true)
      void navigator.storage.persist?.().then((lasting) => this.live.set({ lasting }));
    if (this.online()) void this.fromServer(number);
  }

  /** Has the server get it, looks how far that is, and then brings it here. */
  private async fromServer(number: number): Promise<void> {
    clearTimeout(this.polls.get(number));
    this.polls.delete(number);
    if (!this.wants.has(number)) return;
    let state: AudioState;
    try {
      state = await this.call<AudioState>("GET", `/episodes/${number}/fetch`);
      if (state.state === "none" || state.state === "failed")
        state = await this.call<AudioState>("POST", `/episodes/${number}/fetch`);
    } catch {
      return this.put(number, { step: "wanted" });
    }
    if (!this.wants.has(number)) return;
    if (state.state === "ready") {
      if (this.live.value.all.get(number)?.step !== "coming")
        this.put(number, { step: "coming", part: 0, size: state.size ?? 0 });
      this.send({ do: "get", number });
    } else if (state.state === "failed") {
      this.want(number, false);
      this.put(number, {
        step: "failed",
        message: state.message ?? "The show’s site did not give it.",
      });
    } else {
      this.put(number, {
        step: "server",
        part: state.size ? state.have / state.size : 0,
        size: state.size ?? 0,
      });
      this.polls.set(
        number,
        setTimeout(() => {
          this.polls.delete(number);
          void this.askAgain(number);
        }, 1200),
      );
    }
  }
  private async askAgain(number: number): Promise<void> {
    if (!this.wants.has(number)) return;
    try {
      const state = await this.call<AudioState>("GET", `/episodes/${number}/fetch`);
      if (state.state === "failed") {
        this.want(number, false);
        return this.put(number, {
          step: "failed",
          message: state.message ?? "The show’s site did not give it.",
        });
      }
    } catch {
      return this.put(number, { step: "wanted" });
    }
    return this.fromServer(number);
  }

  drop(number: number): void {
    this.want(number, false);
    this.pin(number, false);
    clearTimeout(this.polls.get(number));
    this.polls.delete(number);
    this.send({ do: "drop", number });
    this.put(number, null);
  }
  isPinned = (number: number): boolean => this.pinned.has(number);
  pin(number: number, on: boolean): void {
    if (on) this.pinned.add(number);
    else this.pinned.delete(number);
    note("pinned", [...this.pinned]);
  }
  /** Lets go of what was heard more than a day ago, unless it was kept, or is playing. */
  tidy(listens: ReadonlyMap<number, Listen>, playing: number | null): void {
    for (const { number, step } of this.live.value.all.values()) {
      const at = listens.get(number)?.heard_at;
      if (
        step === "here" &&
        at &&
        number !== playing &&
        !this.pinned.has(number) &&
        Date.now() - Date.parse(at) > DAY
      )
        this.drop(number);
    }
  }
  bytes = (): number =>
    [...this.live.value.all.values()].reduce(
      (sum, d) => sum + (d.step === "here" ? d.size : d.step === "coming" ? d.size * d.part : 0),
      0,
    );
}

/** The file of an episode that is here, as an address a player can use. Let go of it afterwards. */
export async function fileAddress(number: number): Promise<string | null> {
  try {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("episodes");
    const said = JSON.parse(
      await (await (await dir.getFileHandle(`${number}.json`)).getFile()).text(),
    ) as { size: number; type: string };
    const file = await (await dir.getFileHandle(`${number}.audio`)).getFile();
    return file.size >= said.size
      ? URL.createObjectURL(new File([file], file.name, { type: said.type }))
      : null;
  } catch {
    return null;
  }
}
