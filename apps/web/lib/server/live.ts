// The live stream (`GET /live`): tells every phone that listens that something changed. Never
// what: the phone pulls. However many listen, there is one subscription to Supabase, from the
// first to the last of them. Realtime is a hint and not a promise, so the newest number is also
// read every few seconds; and what is changed through this server is known at once.
import { listen } from "@cascade/local/realtime";
import type { NextRequest } from "next/server";
import { authenticateFile, serverSession } from "./auth";
import { requireConfig } from "./config";
import { ApiError } from "./http";
import { adminClient } from "./supabase";

export const MOST = 20;
const READ_EVERY = 3000;
/** A connection that says nothing is cut by a proxy in front, after a minute or two. */
const BEAT_EVERY = 20_000;
/** Changes that come this close together are told as one. */
const JOIN = 50;
/** How long the first one waits for Supabase's own word before it relies on reading alone. */
const PATIENCE = 4000;
/** A phone that takes nothing any more, though its connection still stands. */
const STUCK = -100;

interface Source {
  /** The newest number a pull would give. */
  newest: () => Promise<number>;
  /** Subscribes, and gives back how to end it. */
  subscribe: (changed: () => void, connected: (on: boolean) => void) => () => void;
}
interface Listener {
  ready: boolean;
  write: (text: string) => void;
  end: () => void;
  /** False once whoever listens may not any more. */
  allowed: () => Promise<boolean>;
}

export class Hub {
  readonly listeners = new Set<Listener>();
  private readonly source: Source;
  private stops: (() => void)[] = [];
  /** The number that was told last. */
  private told = -1;
  private connected = false;
  private waiting: (() => void)[] = [];
  private joining: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private again = false;

  constructor(source: Source) {
    this.source = source;
  }

  /** A stream for one phone. */
  async join(allowed: Listener["allowed"], gone: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    if (this.listeners.size >= MOST)
      throw new ApiError("rate_limited", "Too many devices are listening. Pull instead.", 30);
    const encoder = new TextEncoder();
    let mine: Listener | undefined;
    const leave = () => mine?.end();
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const end = () => {
          if (!mine || !this.listeners.delete(mine)) return;
          gone.removeEventListener("abort", leave);
          try {
            controller.close();
          } catch {
            // The phone had left already.
          }
          if (!this.listeners.size) this.close();
        };
        mine = {
          ready: false,
          allowed,
          end,
          write: (text) => {
            if ((controller.desiredSize ?? 0) < STUCK) return end();
            try {
              controller.enqueue(encoder.encode(text));
            } catch {
              end();
            }
          },
        };
        this.listeners.add(mine);
        if (this.listeners.size === 1) this.open();
        gone.addEventListener("abort", leave);
        if (gone.aborted) return leave();
        // The headers go out with the first bytes.
        mine.write(": here\n\n");
        void this.greet(mine);
      },
      cancel: leave,
    });
    return stream;
  }

  /** Something may have changed: look, once the others that come with it are in. */
  changed = (): void => {
    if (!this.listeners.size) return;
    this.joining ??= setTimeout(() => {
      this.joining = undefined;
      void this.look();
    }, JOIN);
  };
  end(): void {
    for (const listener of [...this.listeners]) listener.end();
  }

  private async greet(listener: Listener): Promise<void> {
    if (!this.connected)
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, PATIENCE);
        this.waiting.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    // Read after the subscription stands: nothing falls between the two.
    for (;;) {
      if (!this.listeners.has(listener)) return;
      try {
        const newest = await this.source.newest();
        this.told = Math.max(this.told, newest);
        break;
      } catch (error) {
        console.warn("[live]", error instanceof Error ? error.message : error);
        await new Promise((resolve) => setTimeout(resolve, READ_EVERY));
      }
    }
    listener.ready = true;
    listener.write(event("ready", this.told));
  }

  private async look(): Promise<void> {
    if (this.reading) return void (this.again = true);
    this.reading = true;
    try {
      do {
        this.again = false;
        const newest = await this.source.newest();
        if (newest <= this.told) continue;
        this.told = newest;
        for (const listener of [...this.listeners])
          if (listener.ready) listener.write(event("change", newest));
      } while (this.again);
    } catch {
      // It is read again in a moment.
    } finally {
      this.reading = false;
    }
  }

  private open(): void {
    const read = setInterval(() => void this.look(), READ_EVERY);
    const beat = setInterval(() => {
      for (const listener of [...this.listeners]) {
        listener.write(": beat\n\n");
        void listener.allowed().then((yes) => yes || listener.end());
      }
    }, BEAT_EVERY);
    const unsubscribe = this.source.subscribe(this.changed, (on) => {
      this.connected = on;
      if (!on) return;
      for (const go of this.waiting.splice(0)) go();
      // While it was away something may have gone by.
      this.changed();
    });
    this.stops = [() => clearInterval(read), () => clearInterval(beat), unsubscribe];
  }
  private close(): void {
    for (const stop of this.stops.splice(0)) stop();
    for (const go of this.waiting.splice(0)) go();
    clearTimeout(this.joining);
    this.joining = undefined;
    this.connected = false;
    this.told = -1;
  }
}
const event = (name: "ready" | "change", seq: number) =>
  `event: ${name}\ndata: ${JSON.stringify({ seq })}\n\n`;

async function newest(): Promise<number> {
  const { data, error } = await adminClient().rpc("cr_newest", {
    owner: requireConfig().ownerUserId as string,
  });
  if (error) throw new ApiError("upstream_error", `Could not read what is new: ${error.message}`);
  return Number(data);
}
function hub(): Hub {
  if (globalThis.__cascadeLive) return globalThis.__cascadeLive;
  const made = new Hub({
    newest,
    subscribe: (changed, on) =>
      listen(
        async () => {
          const config = requireConfig();
          const { accessToken, expiresAt } = await serverSession(config);
          return {
            url: config.supabaseUrl,
            anonKey: config.supabaseAnonKey,
            token: accessToken,
            expiresAt,
          };
        },
        changed,
        { on },
      ),
  });
  // Or the server would wait for its streams to end before it stops.
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => made.end());
  return (globalThis.__cascadeLive = made);
}

/** Opens the stream for whoever sent this request, who has been let in already. */
export async function joinLive(req: NextRequest): Promise<ReadableStream<Uint8Array>> {
  // Where it cannot be told what is new (tables that are behind, for one), say so now: a phone
  // that is refused pulls instead, and one that is let in would wait for a word that never comes.
  await newest();
  return hub().join(async () => {
    try {
      await authenticateFile(req);
      return true;
    } catch (error) {
      // Only a plain no ends it: a Supabase that is away has said nothing about the token.
      return !(error instanceof ApiError) || error.code === "upstream_error";
    }
  }, req.signal);
}
