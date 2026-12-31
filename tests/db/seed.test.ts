// The invented contents of the local stack (`pnpm dev:seed`): the same each time, and as many as asked for.
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fill } from "../../dev/seed.ts";
import { available, createUser, dropUser, open } from "./support/helpers.ts";

let db: pg.Client;
let owner: string;

/** All that was put in, without what the database adds by itself. */
const held = async () => {
  const all: Record<string, unknown[]> = {};
  for (const [table, order] of [
    ["cr_items", "key"],
    ["cr_bodies", "item_id"],
    ["cr_states", "item_id"],
    ["cr_episodes", "number"],
    ["cr_listens", "number"],
  ] as const) {
    const { rows } = await db.query(
      `select to_jsonb(t) - 'seq' - 'updated_at' - 'created_at' as row from public.${table} t where user_id = $1 order by ${order}`,
      [owner],
    );
    all[table] = rows.map(({ row }) => row as unknown);
  }
  return all;
};

describe.skipIf(!available)("invented contents", () => {
  beforeAll(async () => {
    db = await open();
    owner = await createUser(db);
  });
  afterAll(async () => {
    await dropUser(db, owner);
    await db.end();
  });

  it("are the same each time", async () => {
    await fill(db, owner, 60, "test ");
    const first = await held();
    await fill(db, owner, 60, "test ");
    expect(await held()).toEqual(first);
    expect(first.cr_items).toHaveLength(60);
    expect(new Set(first.cr_states?.map((row) => (row as { state: string }).state))).toEqual(
      new Set(["table", "open", "later", "finished"]),
    );
  });

  it("are few or many", async () => {
    for (const many of [0, 3, 400]) {
      expect(await fill(db, owner, many, "test ")).toMatchObject({ stories: many });
      expect((await held()).cr_bodies).toHaveLength(many);
    }
  });
});
