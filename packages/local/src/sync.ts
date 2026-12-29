// The sync engine. It sends the notes in order, pulls what changed, and brings the texts of
// what is on the table, whenever it is told there may be something to do. One run at a time.
import type { Bodies, Body, Changes, NoteResult, Note, Titles } from "@cascade/shared/api";
import type { Store } from "./store.ts";

/** `network`: not reached, or unwell; again later. `auth`: nobody is signed in. `refused`: about what was sent. */
export class TransportError extends Error {
  readonly kind: "network" | "auth" | "refused";
  constructor(kind: TransportError["kind"], message: string) {
    super(message);
    this.name = "TransportError";
    this.kind = kind;
  }
}

export interface Transport {
  notes: (notes: Note[]) => Promise<NoteResult[]>;
  changes: (after: number) => Promise<Changes>;
  bodies: (ids: string[]) => Promise<Bodies>;
  body: (id: string) => Promise<Body>;
  titles: (have: string | null) => Promise<Titles>;
}

/** A second, doubling to half a minute. */
export const backoff = (failures: number): number =>
  Math.min(1000 * 2 ** Math.max(0, failures - 1), 30_000);

export interface SyncOptions {
  later?: (run: () => void, ms: number) => unknown;
  /** Called with each text as it arrives, to bring its pictures. */
  onTexts?: (bodies: Body[]) => void;
  onDropped?: (ids: string[]) => void;
  onAuth?: () => void;
  /** How a run ended: what was sent and what came, or why it did not go through. */
  onRun?: (result: { ok: boolean; sent: number; fresh: number; error?: unknown }) => void;
}

export class Sync {
  private running: Promise<boolean> | null = null;
  private again = false;
  private failures = 0;
  private stopped = false;
  private retry: unknown;
  private titlesAt = 0;
  private store: Store;
  private transport: Transport;
  private options: SyncOptions;

  constructor(store: Store, transport: Transport, options: SyncOptions = {}) {
    this.store = store;
    this.transport = transport;
    this.options = options;
  }

  stop(): void {
    this.stopped = true;
  }

  /** There may be something to do. Resolves with whether the server was reached. */
  kick(): Promise<boolean> {
    if (this.stopped) return Promise.resolve(false);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.kick();
      }
    });
    return this.running;
  }

  private async run(): Promise<boolean> {
    const before = this.store.snapshot.items.size;
    let sent = 0;
    try {
      // What cannot be sent does not hold up what comes. It is kept, and sent again.
      let held: unknown = null;
      try {
        sent += await this.send();
      } catch (error) {
        if (error instanceof TransportError && error.kind === "auth") throw error;
        held = error;
      }
      await this.pull(held);
      if (held) {
        await this.bring();
        throw held;
      }
      sent += await this.send();
      this.failures = 0;
      this.options.onRun?.({ ok: true, sent, fresh: this.store.snapshot.items.size - before });
      // Beside the answer: what is on the table shows at once, and its texts follow.
      await this.bring(true);
      return true;
    } catch (error) {
      if (error instanceof TransportError && error.kind === "auth") {
        this.options.onAuth?.();
        return false;
      }
      this.failures++;
      this.options.onRun?.({ ok: false, sent, fresh: 0, error });
      // One waits, however many asked meanwhile.
      clearTimeout(this.retry as number | undefined);
      this.retry = (this.options.later ?? ((run, ms) => setTimeout(run, ms)))(
        () => void this.kick(),
        backoff(this.failures),
      );
      return false;
    }
  }

  private async send(): Promise<number> {
    let sent = 0;
    for (;;) {
      const batch = this.store.pending();
      if (!batch.length || this.stopped) return sent;
      await this.sendBatch(batch);
      sent += batch.length;
    }
  }
  private async sendBatch(batch: { n: number; note: Note }[]): Promise<void> {
    try {
      await this.store.settle(batch, await this.transport.notes(batch.map((b) => b.note)));
    } catch (error) {
      if (!(error instanceof TransportError) || error.kind !== "refused") {
        await this.store.settle(batch, null);
        throw error;
      }
      // The call itself was not accepted: one of the notes is to blame. One at a time finds it.
      if (batch.length > 1) {
        for (const one of batch) await this.sendBatch([one]);
        return;
      }
      await this.store.settle(
        batch,
        batch.map((b) => ({ id: b.note.id, status: "refused", message: error.message })),
      );
    }
  }

  /** The texts of what is here, and now and then the library's titles (bring.ts). */
  private async bring(titles = false): Promise<void> {
    const { bringTexts, bringTitles } = await import("./bring.ts");
    await bringTexts(this.store, this.transport, this.options, () => this.stopped);
    if (!titles || Date.now() - this.titlesAt < 864e5) return;
    await bringTitles(this.store, this.transport);
    this.titlesAt = Date.now();
  }

  private async pull(held: unknown): Promise<void> {
    for (let more = true; more && !this.stopped;) {
      const after = this.store.after();
      const page = await this.transport.changes(after);
      // The server's numbers never go down. If they have, it is another database: take a fresh
      // copy. What this device still has to send has been sent first.
      if (page.seq < after) {
        if (held) throw held;
        await this.store.startOver();
        continue;
      }
      more = page.more;
      if (page.seq === after && this.store.snapshot.filled) break;
      await this.store.ingest(page);
    }
  }
}
