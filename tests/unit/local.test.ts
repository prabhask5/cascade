// The device's half: what the owner does is on the device at once and is never lost, whatever
// the network does in the middle of it.
import { listen } from "@cascade/local/realtime";
import { IDBFactory } from "fake-indexeddb";
import {
  backoff,
  type NewNote,
  type Refused,
  Store,
  Sync,
  type Transport,
  TransportError,
} from "@cascade/local";
import { decide, type Elsewhere, elsewhere } from "@cascade/local/elsewhere";
import type { Changes, Item, Note, NoteResult } from "@cascade/shared/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { item } from "../support/items.ts";

/** A server in memory, applying notes by id once, as Postgres does. */
class Server {
  seq = 1;
  items = new Map<string, Item & { seq: number }>();
  got: Note[] = [];
  applied = new Set<string>();
  down = false;
  /** The answer is lost after the work was done. */
  loseAnswer = false;
  /** It cannot take what is sent, and can still tell what changed. */
  stuck = false;
  put(...items: Item[]) {
    for (const i of items) this.items.set(i.id, { ...i, seq: ++this.seq });
  }
  transport: Transport = {
    notes: async (notes) => {
      if (this.down || this.stuck) throw new TransportError("network", "down");
      const results: NoteResult[] = notes.map((n) => {
        if (this.applied.has(n.id)) return { id: n.id, status: "replayed" };
        if ("item" in n && !this.items.has(n.item))
          return { id: n.id, status: "refused", message: "There is no such item" };
        this.applied.add(n.id);
        this.got.push(n);
        if ("item" in n && n.kind === "done")
          this.put({
            ...(this.items.get(n.item) as Item),
            state: "finished",
            at: n.at,
            finished_at: n.at,
          });
        return { id: n.id, status: "applied" };
      });
      if (this.loseAnswer) {
        this.loseAnswer = false;
        throw new TransportError("network", "lost");
      }
      return results;
    },
    changes: async (after): Promise<Changes> => {
      if (this.down) throw new TransportError("network", "down");
      return {
        seq: this.seq,
        more: false,
        items: [...this.items.values()].filter((i) => i.seq > after).map(({ seq: _, ...i }) => i),
      };
    },
    bodies: async (ids) => ({
      bodies: ids.map((id) => ({ id, html: `<p>${id}</p>`, words: 1 })),
      missing: [],
    }),
    body: async (id) => ({ id, html: "", words: 0 }),
    titles: async () => ({ version: "1", titles: [["scp:scp-055", "SCP-055", "qntm", "Keter"]] }),
  };
}

let factory: IDBFactory;
let server: Server;
const opened = async () => {
  const store = new Store({ factory });
  await store.open();
  return store;
};
const sync = (store: Store) => new Sync(store, server.transport, { later: () => {} });
beforeEach(() => {
  factory = new IDBFactory();
  server = new Server();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("on the device", () => {
  it("everything on the table is here for the next time, with its text", async () => {
    const [a, b] = [item(), item({ state: "finished" })];
    server.put(a, b);
    const store = await opened();
    expect(store.snapshot).toMatchObject({ loaded: true, filled: false });
    expect(await sync(store).kick()).toBe(true);
    await store.settled();
    store.close();

    server.down = true;
    const again = await opened();
    expect(again.snapshot.filled).toBe(true);
    expect(again.snapshot.items.get(a.id)?.title).toBe("Blood Falls");
    expect([...again.snapshot.texts]).toEqual([a.id]);
    expect((await again.text(a.id))?.html).toContain(a.id);
    expect((await again.titles())?.titles).toHaveLength(1);
  });

  it("closed half way through the first fill, it goes on with it, and does not pass for full", async () => {
    const a = item();
    const store = await opened();
    await store.ingest({ seq: 5, more: true, items: [a] } as never);
    await store.settled();
    store.close();

    const again = await opened();
    expect(again.snapshot.items.size).toBe(1);
    expect(again.snapshot.filled).toBe(false);
    expect(again.after()).toBe(5);
    await again.ingest({ seq: 6, more: false, items: [item()] } as never);
    expect(again.snapshot.filled).toBe(true);
    await again.settled();
    again.close();
    expect((await opened()).snapshot.filled).toBe(true);
  });

  it("two tabs keep what each did with no signal in one queue, and neither loses anything", async () => {
    const [a, b] = [item(), item()];
    server.put(a, b);
    const first = await opened();
    await sync(first).kick();
    await first.settled();
    const second = await opened();
    void first.act({ kind: "done", item: a.id });
    void second.act({ kind: "done", item: b.id });
    await Promise.all([first.settled(), second.settled()]);
    // The first gets its own through, and that takes nothing of the other's away.
    await sync(first).kick();
    await first.settled();
    first.close();
    second.close();

    const again = await opened();
    await sync(again).kick();
    expect(again.snapshot.waiting).toBe(0);
    expect(server.got.map((note) => "item" in note && note.item).sort()).toEqual(
      [a.id, b.id].sort(),
    );
  });

  it("what is done with no signal shows at once, survives a restart, and is sent once", async () => {
    const a = item();
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    server.down = true;
    void store.act({ kind: "done", item: a.id });
    expect(store.snapshot.items.get(a.id)?.state).toBe("finished");
    expect(await sync(store).kick()).toBe(false);
    await store.settled();
    store.close();

    const again = await opened();
    expect(again.snapshot.items.get(a.id)?.state).toBe("finished");
    expect(again.snapshot.waiting).toBe(1);
    server.down = false;
    // The answer to the first try is lost on the way back.
    server.loseAnswer = true;
    expect(await sync(again).kick()).toBe(false);
    expect(await sync(again).kick()).toBe(true);
    expect(again.snapshot.waiting).toBe(0);
    expect(server.got.map((n) => n.kind)).toEqual(["done"]);
  });

  it("what is done while other things are still being written is not left waiting for them", async () => {
    const a = item();
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    void store.keepTexts([{ id: "b", html: "x".repeat(1e6), words: 1 }]);
    void store.act({ kind: "done", item: a.id });
    // Closed in the same moment: what the browser was not given by now is lost.
    store.close();
    expect((await opened()).snapshot.items.get(a.id)?.state).toBe("finished");
  });

  it("what cannot be sent holds up nothing that comes, and is sent later", async () => {
    const a = item();
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    server.stuck = true;
    void store.act({ kind: "done", item: a.id });
    const b = item();
    server.put(b);
    expect(await sync(store).kick()).toBe(false);
    expect(store.snapshot.items.has(b.id)).toBe(true);
    expect(store.snapshot.texts.has(b.id)).toBe(true);
    expect(store.snapshot.waiting).toBe(1);
    expect(store.snapshot.items.get(a.id)?.state).toBe("finished");
    server.stuck = false;
    expect(await sync(store).kick()).toBe(true);
    expect(store.snapshot.waiting).toBe(0);
  });

  it("a pull never undoes what the server has not heard of yet", async () => {
    const a = item();
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    void store.act({ kind: "remove", item: a.id });
    await store.ingest({ seq: 99, more: false, items: [{ ...a, title: "Renamed" }] });
    expect(store.snapshot.items.get(a.id)).toMatchObject({ state: "removed", title: "Renamed" });
  });

  it("where one is in an episode is kept once, however often it is said", async () => {
    const store = await opened();
    for (let s = 5; s <= 500; s += 5) void store.act({ kind: "listen", number: 904, second: s });
    void store.act({ kind: "heard", number: 904, heard: true });
    expect(store.snapshot.waiting).toBe(2);
    expect(store.snapshot.listens.get(904)).toMatchObject({
      second: 500,
      furthest: 500,
      heard: true,
    });
    await sync(store).kick();
    expect(server.got).toHaveLength(2);
  });

  it("one note that is refused does not hold up the others", async () => {
    const a = item();
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    void store.act({ kind: "later", item: crypto.randomUUID() } satisfies NewNote);
    void store.act({ kind: "done", item: a.id });
    await sync(store).kick();
    expect(store.snapshot.waiting).toBe(0);
    expect(server.items.get(a.id)?.state).toBe("finished");
  });

  it("what was refused is kept with the reason, until it is tried again or let go", async () => {
    const [a, b] = [item(), item()];
    const onRefused = vi.fn();
    const store = new Store({ factory, onRefused });
    await store.open();
    void store.act({ kind: "done", item: a.id });
    void store.act({ kind: "remove", item: b.id });
    // Where one is in a text is said again by itself: nobody has to decide about it.
    void store.act({ kind: "place", item: b.id, place: 0.5 });
    await sync(store).kick();
    expect(onRefused).toHaveBeenCalledOnce();
    expect(store.snapshot.refused.map((r) => [r.note.kind, r.why])).toEqual([
      ["done", "There is no such item"],
      ["remove", "There is no such item"],
    ]);
    await store.settled();
    const later = await opened();
    expect(later.snapshot.refused).toHaveLength(2);
    server.put(a);
    await sync(later).kick();
    const [first, second] = later.snapshot.refused as [Refused, Refused];
    await decide(later, first, true);
    await decide(later, second, false);
    await sync(later).kick();
    expect(server.items.get(a.id)?.state).toBe("finished");
    expect((await opened()).snapshot).toMatchObject({ refused: [], waiting: 0 });
  });

  it("tells what was done on another device from what was done here", async () => {
    const [a, b, c] = [item(), item(), item()];
    server.put(a, b);
    const news: (Elsewhere | null)[] = [];
    const store = new Store({ factory, onPage: (...all) => void news.push(elsewhere(...all)) });
    await store.open();
    await sync(store).kick();
    // The first copy is no news at all.
    expect(news).toEqual([]);
    void store.act({ kind: "done", item: a.id });
    await sync(store).kick();
    server.put({ ...b, state: "later", kept: true }, c);
    await sync(store).kick();
    expect(news.filter(Boolean)).toEqual([
      { items: [b.id], come: [c.id], listens: [], sources: [] },
    ]);
  });

  it("another database behind the same address is taken afresh, after what is waiting was sent", async () => {
    const [a, b] = [item(), item({ title: "New one" })];
    server.put(a);
    const store = await opened();
    await sync(store).kick();
    server.seq = 0;
    server.items.clear();
    server.put(b);
    await sync(store).kick();
    expect([...store.snapshot.items.values()].map((i) => i.title)).toEqual(["New one"]);
  });

  it("texts of what is finished go after a day, and not before", async () => {
    const old = item({ state: "finished", at: "2026-12-01T00:00:00Z" });
    const store = await opened();
    await store.ingest({
      seq: 5,
      more: false,
      items: [
        old,
        item({ id: crypto.randomUUID(), state: "finished", at: new Date().toISOString() }),
      ],
    });
    await store.keepTexts(
      [...store.snapshot.items.keys()].map((id) => ({ id, html: "x", words: 1 })),
    );
    expect(store.unneeded()).toEqual([old.id]);
  });
});

it("tries again later, and later still", () =>
  expect([1, 2, 3, 5, 6, 30].map(backoff)).toEqual([1000, 2000, 4000, 16_000, 30_000, 30_000]));

it("a session that is over is said, not tried again for ever", async () => {
  const store = await opened();
  const onAuth = vi.fn();
  const later = vi.fn();
  const engine = new Sync(
    store,
    { ...server.transport, changes: () => Promise.reject(new TransportError("auth", "over")) },
    { onAuth, later },
  );
  expect(await engine.kick()).toBe(false);
  expect(onAuth).toHaveBeenCalledOnce();
  expect(later).not.toHaveBeenCalled();
});

describe("changes that are told live", () => {
  it("waits longer each time while the subscription fails, though each join is let in", async () => {
    vi.useFakeTimers();
    try {
      let opened = 0;
      class Refusing {
        readyState = 1;
        onopen: (() => void) | null = null;
        onmessage: ((m: { data: string }) => void) | null = null;
        onclose: (() => void) | null = null;
        constructor() {
          opened++;
          const says = (event: string, status: string) =>
            this.onmessage?.({ data: JSON.stringify({ event, payload: { status } }) });
          setTimeout(() => {
            this.onopen?.();
            says("phx_reply", "ok");
            says("system", "error");
          }, 10);
        }
        send() {}
        close() {
          this.onclose?.();
        }
      }
      const access = {
        url: "http://x",
        anonKey: "a",
        token: "t",
        expiresAt: Date.now() / 1000 + 3600,
      };
      const stop = listen(
        () => Promise.resolve(access),
        () => {},
        {},
        Refusing as unknown as typeof WebSocket,
      );
      await vi.advanceTimersByTimeAsync(60_000);
      stop();
      expect(opened).toBeLessThan(8);
    } finally {
      vi.useRealTimers();
    }
  });
  it("says when it is connected, what is told, and when it is not any more", async () => {
    const sockets: FakeSocket[] = [];
    class FakeSocket {
      static readonly OPEN = 1;
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: ((m: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      sent: { event: string }[] = [];
      constructor() {
        sockets.push(this);
      }
      send(text: string) {
        this.sent.push(JSON.parse(text) as { event: string });
      }
      close() {
        this.onclose?.();
      }
      says(event: string, payload: object) {
        this.onmessage?.({ data: JSON.stringify({ event, payload }) });
      }
    }
    const said: unknown[] = [];
    const access = {
      url: "http://x",
      anonKey: "a",
      token: "t",
      expiresAt: Date.now() / 1000 + 3600,
    };
    const stop = listen(
      () => Promise.resolve(access),
      () => said.push("asked"),
      { on: (on) => said.push(on), heard: (table, row) => said.push([table, row.state]) },
      FakeSocket as unknown as typeof WebSocket,
    );
    await vi.waitFor(() => expect(sockets).toHaveLength(1));
    const [socket] = sockets as [FakeSocket];
    socket.onopen?.();
    expect(socket.sent.map((m) => m.event)).toEqual(["phx_join"]);
    socket.says("system", { status: "ok" });
    socket.says("postgres_changes", {
      data: { table: "cr_states", type: "UPDATE", record: { state: "finished" } },
    });
    socket.close();
    expect(said).toEqual([true, "asked", ["cr_states", "finished"], "asked", false]);
    stop();
  });
});
