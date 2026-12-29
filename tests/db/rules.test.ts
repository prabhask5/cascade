// The rules, in Postgres, where every device's word ends up; and the same rules on the device,
// held together by running both over the same notes.
import { randomUUID } from "node:crypto";
import { applyToItem, applyToListen, DEFAULTS, unheard } from "@cascade/local";
import { random } from "@cascade/paper";
import type { Changes, Item, Listen, Note, NoteResult } from "@cascade/shared/api";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  asUser,
  available,
  createUser,
  dropUser,
  insertItem,
  open,
  type Q,
} from "./support/helpers.ts";

let db: pg.Client;
let owner: string;
let other: string;
const admin: Q = async (sql, params) => (await db.query(sql, params as never[])).rows as never;
type Loose = { [K in "kind"]: Note["kind"] } & Record<string, unknown>;
const note = (n: Loose): Note =>
  ({ id: randomUUID(), at: new Date().toISOString(), ...n }) as unknown as Note;
const apply = (user: string, ...notes: Note[]) =>
  asUser(
    db,
    user,
    async (q) =>
      (
        await q<{ r: NoteResult[] }>("select public.cr_apply_notes($1) as r", [
          JSON.stringify(notes),
        ])
      )[0]!.r,
  );
const pull = (user: string, after = 0) =>
  asUser(
    db,
    user,
    async (q) => (await q<{ r: Changes }>("select public.cr_pull($1, 1000) as r", [after]))[0]!.r,
  );
const stateOf = async (id: string) =>
  (
    await admin<{ state: string; kept: boolean; place: number }>(
      "select state, kept, place from public.cr_states where item_id = $1",
      [id],
    )
  )[0];

describe.skipIf(!available)("in Postgres", () => {
  beforeAll(async () => void (db = await open()));
  afterAll(async () => void (await db?.end()));
  beforeEach(async () => {
    owner = await createUser(db);
    other = await createUser(db);
    return async () => {
      await dropUser(db, owner);
      await dropUser(db, other);
    };
  });
  const dealt = async (n = 1, over: Record<string, unknown> = {}) => {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) ids.push(await insertItem(admin, owner, over));
    await admin("select public.cr_deal($1, $2)", [owner, ids]);
    // The database's clock counts finer than a note does.
    await new Promise((r) => setTimeout(r, 2));
    return ids;
  };

  it("finished is finished, whatever comes after, until it is undone", async () => {
    const [id] = (await dealt()) as [string];
    await apply(owner, note({ kind: "done", item: id }));
    for (const kind of ["open", "later", "remove"] as const)
      await apply(owner, note({ kind, item: id }));
    expect((await stateOf(id))?.state).toBe("finished");
    // Not even somebody at the tables themselves takes it back by accident.
    await db
      .query("update public.cr_states set state = 'table' where item_id = $1", [id])
      .catch(() => {});
    expect((await stateOf(id))?.state).toBe("finished");
    await apply(owner, note({ kind: "undo", item: id, state: "later" }));
    expect((await stateOf(id))?.state).toBe("later");
  });

  it("the same note twice is once, and a bad one is refused by itself", async () => {
    const [id] = (await dealt()) as [string];
    const place = note({ kind: "place", item: id, place: 0.4 });
    expect(
      (
        await apply(
          owner,
          place,
          note({ kind: "done", item: randomUUID() }),
          note({ kind: "keep", item: id, kept: true }),
        )
      ).map((r) => r.status),
    ).toEqual(["applied", "refused", "applied"]);
    expect((await apply(owner, place))[0]?.status).toBe("replayed");
    expect(await stateOf(id)).toMatchObject({ kept: true, state: "later" });
  });

  it("saving takes a story out of Browse, and it stays saved when it is read", async () => {
    const [id] = (await dealt()) as [string];
    const saved = { kind: "keep", item: id, kept: true } as const;
    await apply(owner, note({ kind: "place", item: id, place: 0.4 }), note(saved));
    expect(await stateOf(id)).toMatchObject({ kept: true, state: "later" });
    // Taken out, it is where it was: begun.
    await apply(owner, note({ ...saved, kept: false }));
    expect(await stateOf(id)).toMatchObject({ kept: false, state: "open" });
    await apply(owner, note(saved), note({ kind: "done", item: id }));
    expect(await stateOf(id)).toMatchObject({ kept: true, state: "finished" });
    await apply(owner, note({ ...saved, kept: false }));
    expect(await stateOf(id)).toMatchObject({ kept: false, state: "finished" });
    // As older devices still say it.
    const [other] = (await dealt()) as [string];
    await apply(owner, note({ kind: "later", item: other }));
    expect(await stateOf(other)).toMatchObject({ kept: true, state: "later" });
    await apply(owner, note({ kind: "remove", item: other }));
    expect(await stateOf(other)).toMatchObject({ kept: false, state: "removed" });
  });

  it("a clock that is years ahead does not win for ever", async () => {
    const [id] = (await dealt()) as [string];
    await apply(owner, note({ kind: "later", item: id, at: "2039-01-01T00:00:00Z" }));
    await new Promise((r) => setTimeout(r, 20));
    await apply(owner, note({ kind: "remove", item: id, at: "2040-01-01T00:00:00Z" }));
    expect((await stateOf(id))?.state).toBe("removed");
  });

  it("knows the newest number a pull would give, and not what waits in the reserve", async () => {
    const newest = async () =>
      Number((await admin<{ n: string }>("select public.cr_newest($1) as n", [owner]))[0]?.n);
    const pulled = async () => (await pull(owner)).seq;
    await dealt(2);
    expect(await newest()).toBe(await pulled());
    const was = await newest();
    await insertItem(admin, owner);
    expect(await newest()).toBe(was);
    await admin(
      "insert into public.cr_episodes (user_id, number, title, url) values ($1, 7, 'x', 'x') on conflict (user_id, number) do update set title = 'y'",
      [owner],
    );
    expect(await newest()).toBeGreaterThan(was);
    expect(await newest()).toBe(await pulled());
  });

  it("nothing is dealt twice; new things land on top, and under it when asked", async () => {
    const [a] = (await dealt()) as [string];
    await admin("select public.cr_deal($1, $2)", [owner, [a]]);
    const [b] = (await dealt()) as [string];
    const c = await insertItem(admin, owner);
    await admin("select public.cr_deal($1, $2, true)", [owner, [c]]);
    const order = await admin<{ item_id: string }>(
      "select item_id from public.cr_states where user_id = $1 order by dealt desc",
      [owner],
    );
    expect(order.map((r) => r.item_id)).toEqual([b, a, c]);
    const ready = await insertItem(admin, owner);
    expect(
      (await admin<{ id: string }>("select id from public.cr_ready($1)", [owner])).map((r) => r.id),
    ).toEqual([ready]);
  });

  it("a device asks from where it was, and gets only what changed", async () => {
    const [a, b] = (await dealt(2)) as [string, string];
    const first = await pull(owner);
    expect(first.items?.map((i) => i.id).sort()).toEqual([a, b].sort());
    expect((await pull(owner, first.seq)).items ?? []).toEqual([]);
    await apply(
      owner,
      note({ kind: "done", item: a }),
      note({ kind: "settings", changes: { theme: "night" } }),
    );
    const next = await pull(owner, first.seq);
    expect(next.items).toHaveLength(1);
    expect(next.items?.[0]).toMatchObject({ id: a, state: "finished", place: 1 });
    expect(next.settings).toMatchObject({ theme: "night" });
    expect(next.seq).toBeGreaterThan(first.seq);
  });

  it("is seen by its owner and by nobody else", async () => {
    const [id] = (await dealt()) as [string];
    expect((await pull(other)).items ?? []).toEqual([]);
    expect((await apply(other, note({ kind: "done", item: id })))[0]?.status).toBe("refused");
    await expect(asUser(db, null, (q) => q("select * from public.cr_items"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asUser(db, owner, (q) => q("select * from public.cr_catalogue"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      asUser(db, owner, (q) => q("select public.cr_deal($1, $2)", [owner, [id]])),
    ).rejects.toThrow(/permission denied/);
    expect(await asUser(db, other, (q) => q("select * from public.cr_states"))).toEqual([]);
  });

  it("knows what comes next in a series, and skips what is done with", async () => {
    const key = (n: number) => `scp:test-${owner}-${n}`;
    for (const n of [1, 2, 3])
      await admin(
        "insert into public.cr_catalogue (key, kind, list, title, url, written_at) values ($1, 'tale', $2, $3, 'https://example.com/', $4)",
        [key(n), `Series ${owner}`, `Part ${n}`, `2020-01-0${n}`],
      );
    const next = async (n: number) =>
      (
        await admin<{ r: { series: string; next: { title: string } | null } }>(
          "select public.cr_next($1, $2) as r",
          [owner, key(n)],
        )
      )[0]?.r;
    expect((await next(1))?.next?.title).toBe("Part 2");
    const id = await insertItem(admin, owner, { key: key(2), kind: "tale" });
    await admin("select public.cr_deal($1, $2)", [owner, [id]]);
    await apply(owner, note({ kind: "done", item: id }));
    expect((await next(1))?.next?.title).toBe("Part 3");
    expect(await next(3)).toMatchObject({ next: null });
    await admin("delete from public.cr_catalogue where key like $1", [`scp:test-${owner}-%`]);
  });

  it("agrees with the device about any run of notes", async () => {
    const next = random(20261224);
    const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] as T;
    const [id] = (await dealt()) as [string];
    for (let round = 0; round < 25; round++) {
      await admin("select set_config('cr.undo', 'yes', false)");
      await admin(
        "update public.cr_states set state = 'table', kept = false, place = 0, at = '-infinity', finished_at = null where item_id = $1",
        [id],
      );
      await admin("select set_config('cr.undo', '', false)");
      await admin("delete from public.cr_listens where user_id = $1", [owner]);
      let mine: Item = (await pull(owner)).items!.find((i) => i.id === id)!;
      let heard: Listen = unheard(904);
      const notes: Note[] = [];
      while (notes.length < 14) {
        // Some arrive late: said before others that were sent earlier.
        const at = new Date(Date.UTC(2026, 11, 1) + Math.floor(next() * 40) * 60_000).toISOString();
        const kind = pick([
          "open",
          "later",
          "remove",
          "done",
          "keep",
          "place",
          "undo",
          "listen",
          "listen",
          "heard",
          "list",
        ] as const);
        const second = Math.floor(next() * 3000);
        const said = note({
          kind,
          at,
          ...(["listen", "heard", "list"].includes(kind) ? { number: 904 } : { item: id }),
          ...(kind === "place" ? { place: Math.round(next() * 100) / 100 } : {}),
          ...(kind === "keep" ? { kept: next() < 0.5 } : {}),
          ...(kind === "undo" ? { state: pick(["table", "later", "open"]) } : {}),
          // Two devices: one of them knows, now and then, what the other has said.
          ...(kind === "listen"
            ? {
                second,
                duration: 3180,
                device: pick(["x", "y"]),
                ...(next() < 0.5 ? { base: heard.at } : {}),
              }
            : {}),
          ...(kind === "heard" ? { heard: next() < 0.6 } : {}),
          ...(kind === "list" ? { on: next() < 0.5, order: 3 } : {}),
        });
        notes.push(said);
        if ("item" in said) mine = applyToItem(mine, said);
        else if ("number" in said) heard = applyToListen(heard, said);
      }
      await admin(
        "insert into public.cr_episodes (user_id, number, title, url) values ($1, 904, 'x', 'https://example.com/') on conflict do nothing",
        [owner],
      );
      await apply(owner, ...notes);
      const said = await pull(owner);
      const theirs = said.items!.find((i) => i.id === id)!;
      const story = ({ state, kept, place, finished_at }: Item) => ({
        state,
        kept,
        place: Math.round(place * 100) / 100,
        finished: finished_at !== null,
      });
      expect(story(theirs), JSON.stringify(notes, null, 1)).toEqual(story(mine));
      const listen = said.listens?.find((l) => l.number === 904);
      if (listen)
        expect(
          {
            second: listen.second,
            furthest: listen.furthest,
            heard: listen.heard,
            on: listen.on_list,
          },
          JSON.stringify(notes, null, 1),
        ).toEqual({
          second: heard.second,
          furthest: heard.furthest,
          heard: heard.heard,
          on: heard.on_list,
        });
    }
  });

  it("of two places in an episode the furthest stays, and whoever knew of it may go back", async () => {
    await admin(
      "insert into public.cr_episodes (user_id, number, title, url) values ($1, 904, 'x', 'https://example.com/') on conflict do nothing",
      [owner],
    );
    const say = (device: string, second: number, minute: number, base?: string) =>
      apply(
        owner,
        note({
          kind: "listen",
          number: 904,
          second,
          device,
          at: new Date(Date.UTC(2026, 11, 1, 8, minute)).toISOString(),
          ...(base ? { base } : {}),
        }),
      );
    const place = async () => (await pull(owner)).listens?.find((l) => l.number === 904) as Listen;
    await say("iPad", 1800, 10);
    // The phone was underground, and knew nothing of it: it is told of later, and is not as far.
    await say("iPhone", 900, 30);
    expect(await place()).toMatchObject({ second: 1800, device: "iPad" });
    // Further, though it was said before: it is right all the same.
    await say("iPhone", 2400, 5);
    expect(await place()).toMatchObject({ second: 2400, device: "iPhone" });
    // Whoever has seen where it is may go back, and so may the device the place is from.
    await say("iPad", 60, 40, (await place()).at);
    expect(await place()).toMatchObject({ second: 60, furthest: 2400, device: "iPad" });
    await say("iPad", 30, 41);
    expect(await place()).toMatchObject({ second: 30, device: "iPad" });
  });

  it("the lock is off until it is switched on, and can be switched off again", async () => {
    const after = async () => (await pull(owner)).settings?.lock_after_s;
    await apply(owner, note({ kind: "settings", changes: { theme: "day" } }));
    expect(await after()).toBeNull();
    await apply(owner, note({ kind: "settings", changes: { lock_after_s: 300 } }));
    expect(await after()).toBe(300);
    await apply(owner, note({ kind: "settings", changes: { theme: "night" } }));
    expect(await after()).toBe(300);
    await apply(owner, note({ kind: "settings", changes: { lock_after_s: null } }));
    expect(await after()).toBeNull();
    expect(
      (await apply(owner, note({ kind: "settings", changes: { lock_after_s: 7 } })))[0]?.status,
    ).toBe("refused");
  });

  it("every change in a function names its rows: Supabase refuses one that does not", async () => {
    const functions = await admin<{ name: string; body: string }>(
      "select proname as name, prosrc as body from pg_proc where proname like 'cr\\_%'",
      [],
    );
    expect(functions.length).toBeGreaterThan(5);
    const bare = functions.flatMap(({ name, body }) =>
      [
        ...body
          .replace(/--[^\n]*/g, "")
          .matchAll(/(?<!do )\b(update\s+[\w.]+(\s+\w+)?\s+set|delete\s+from)\b[^;]*;/gi),
      ]
        .filter(([statement]) => !/\bwhere\b/i.test(statement))
        .map(([statement]) => `${name}: ${statement.trim().slice(0, 80)}`),
    );
    expect(bare).toEqual([]);
  });

  it("begins with the same settings as the device", async () => {
    const { settings } = await pull(owner);
    if (settings) expect(settings).toEqual(DEFAULTS);
  });
});
