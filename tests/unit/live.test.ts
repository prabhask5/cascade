// The live stream by itself: a Supabase that can be made to speak, and phones that listen.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hub, MOST } from "../../apps/web/lib/server/live.ts";

let seq = 10;
let subscribed = 0;
let ended = 0;
let speak: { changed: () => void; connected: (on: boolean) => void };
const made = () =>
  new Hub({
    newest: () => Promise.resolve(seq),
    subscribe: (changed, connected) => {
      subscribed++;
      speak = { changed, connected };
      return () => void ended++;
    },
  });
async function phone(hub: Hub, allowed = () => Promise.resolve(true)) {
  const gone = new AbortController();
  const reader = (await hub.join(allowed, gone.signal)).getReader();
  const heard: string[] = [];
  const state = { over: false };
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return void (state.over = true);
      heard.push(...new TextDecoder().decode(value).split("\n\n").filter(Boolean));
    }
  })();
  return { heard, state, leave: () => gone.abort() };
}
const events = (heard: string[]) => heard.filter((h) => h.startsWith("event"));
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  seq = 10;
  subscribed = ended = 0;
});
afterEach(() => vi.useRealTimers());

describe("the live stream", () => {
  it("says at once that it is ready, and misses nothing until Supabase is heard", async () => {
    const one = await phone(made());
    await pass(0);
    expect(events(one.heard)).toEqual(['event: ready\ndata: {"seq":10}']);
    seq = 12;
    speak.connected(true);
    await pass(60);
    expect(events(one.heard).at(-1)).toBe('event: change\ndata: {"seq":12}');
    one.leave();
  });
  it("tells of what changes without Realtime too", async () => {
    const one = await phone(made());
    await pass(0);
    seq = 11;
    await pass(3100);
    expect(events(one.heard).at(-1)).toBe('event: change\ndata: {"seq":11}');
    one.leave();
  });
  it("tells a burst as one, and nothing when nothing changed", async () => {
    const one = await phone(made());
    speak.connected(true);
    await pass(100);
    speak.changed();
    await pass(100);
    expect(events(one.heard)).toHaveLength(1);
    for (let i = 0; i < 40; i++) {
      seq++;
      speak.changed();
    }
    await pass(60);
    expect(events(one.heard).slice(1)).toEqual(['event: change\ndata: {"seq":50}']);
    one.leave();
  });
  it("looks again when Supabase came back: something may have gone by", async () => {
    const one = await phone(made());
    speak.connected(true);
    await pass(100);
    speak.connected(false);
    seq = 20;
    speak.connected(true);
    await pass(60);
    expect(events(one.heard).at(-1)).toContain('"seq":20');
    one.leave();
  });
  it("has one subscription for all, from the first to the last", async () => {
    const hub = made();
    const [a, b, c] = [await phone(hub), await phone(hub), await phone(hub)];
    speak.connected(true);
    await pass(10);
    expect(subscribed).toBe(1);
    a.leave();
    b.leave();
    expect(ended).toBe(0);
    seq = 30;
    speak.changed();
    await pass(60);
    expect(events(c.heard).at(-1)).toContain('"seq":30');
    expect(events(a.heard)).toHaveLength(1);
    c.leave();
    expect(ended).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    // And again for the next one.
    const d = await phone(hub);
    expect(subscribed).toBe(2);
    d.leave();
  });
  it("beats every twenty seconds, and ends when the token was revoked", async () => {
    let good = true;
    const hub = made();
    const one = await phone(hub, () => Promise.resolve(good));
    await pass(20_100);
    expect(one.heard.filter((h) => h === ": beat")).toHaveLength(1);
    good = false;
    await pass(20_100);
    expect(one.state.over).toBe(true);
    expect(hub.listeners.size).toBe(0);
  });
  it("ends at once for whoever was shut out, and for nobody else", async () => {
    let good = true;
    const hub = made();
    const one = await phone(hub, () => Promise.resolve(good));
    const other = await phone(hub);
    good = false;
    hub.askAgain();
    await pass(0);
    expect([one.state.over, other.state.over]).toEqual([true, false]);
    other.leave();
  });
  it("holds only so many, and lets all go when the server stops", async () => {
    const hub = made();
    const all = [];
    for (let i = 0; i < MOST; i++) all.push(await phone(hub));
    await expect(phone(hub)).rejects.toMatchObject({ code: "rate_limited" });
    hub.end();
    await pass(1);
    expect(all.every((p) => p.state.over)).toBe(true);
    expect(ended).toBe(1);
  });
});
