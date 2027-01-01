// Everything the owner did, as one plain file, and back again.
import type { Export, Listen, Settings } from "@cascade/shared/api";
import { addFeed } from "./feeds";
import { check } from "./items";
import { pool } from "./net";
import { adminClient } from "./supabase";

const ITEM =
  "key, kind, title, label, author, class, blurb, minutes, url, credit, art, published_at";
const STATE = "state, kept, place, dealt, at, finished_at";
const LISTEN =
  "number, second, furthest, duration, heard, heard_at, on_list, list_order, at, device";
const iso = (at: unknown) => (at ? new Date(at as string).toISOString() : null);

export async function exportAll(user_id: string): Promise<Export> {
  const db = adminClient();
  const items: Export["items"] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(
      await db
        .from("cr_states")
        .select(`${STATE}, cr_items!inner(${ITEM})`)
        .eq("user_id", user_id)
        .order("item_id")
        .range(from, from + 999),
      "read the items",
    );
    for (const { cr_items, ...state } of rows as unknown as (Record<string, unknown> & {
      cr_items: Record<string, unknown>;
    })[])
      items.push({
        ...cr_items,
        ...state,
        published_at: iso(cr_items.published_at),
        finished_at: iso(state.finished_at),
      } as unknown as Export["items"][number]);
    if (rows.length < 1000) break;
  }
  const listens = check(
    await db.from("cr_listens").select(LISTEN).eq("user_id", user_id).limit(5000),
    "read what was heard",
  ) as unknown as Listen[];
  const sources = check(
    await db
      .from("cr_sources")
      .select("title, address, enabled")
      .eq("user_id", user_id)
      .eq("kind", "feed")
      .eq("removed", false),
    "read the feeds",
  );
  const settings = check(
    await db
      .from("cr_settings")
      .select("theme, text_size, speed, widths, lock_after_s")
      .eq("user_id", user_id)
      .maybeSingle(),
    "read the settings",
  );
  return {
    app: "Cascade",
    version: 1,
    exported_at: new Date().toISOString(),
    items,
    listens: listens.map((l) => ({ ...l, heard_at: iso(l.heard_at) })),
    sources: sources as unknown as Export["sources"],
    settings: settings as Settings | null,
  };
}

/** Brings an export in beside what is here. What is here already is left as it is, except that finished stays finished. */
export async function importAll(
  user_id: string,
  file: Export,
): Promise<{ items: number; listens: number; sources: number }> {
  const db = adminClient();
  let items = 0;
  for (let i = 0; i < file.items.length; i += 200) {
    const page = file.items.slice(i, i + 200);
    const made = page.map(
      ({ state: _s, kept: _k, place: _p, dealt: _d, at: _a, finished_at: _f, ...item }) => ({
        ...item,
        user_id,
      }),
    );
    check(
      await db
        .from("cr_items")
        .upsert(made, { onConflict: "user_id,key", ignoreDuplicates: true })
        .select("id"),
      "bring the items in",
    );
    const ids = new Map<string, string>();
    for (let j = 0; j < page.length; j += 40)
      for (const row of check(
        await db
          .from("cr_items")
          .select("id, key")
          .eq("user_id", user_id)
          .in(
            "key",
            page.slice(j, j + 40).map((p) => p.key),
          ),
        "find the items",
      ))
        ids.set(row.key as string, row.id as string);
    const states = page.map((p) => ({
      item_id: ids.get(p.key) as string,
      user_id,
      // From before saving was one thing: for later, and kept.
      state: p.kept && (p.state === "table" || p.state === "open") ? "later" : p.state,
      kept: p.kept || p.state === "later",
      place: p.place,
      dealt: p.dealt,
      at: p.at,
      finished_at: p.finished_at,
    }));
    items += check(
      await db
        .from("cr_states")
        .upsert(states, { onConflict: "item_id", ignoreDuplicates: true })
        .select("item_id"),
      "bring their states in",
    ).length;
    const finished = states.filter((s) => s.state === "finished").map((s) => s.item_id);
    if (finished.length)
      check(
        await db
          .from("cr_states")
          .update({ state: "finished", place: 1 })
          .in("item_id", finished)
          .neq("state", "finished")
          .select("item_id"),
        "finish what was finished",
      );
  }
  const known = new Set(
    check(
      await db.from("cr_episodes").select("number").eq("user_id", user_id).limit(5000),
      "read the archive",
    ).map((e) => e.number as number),
  );
  const listens = file.listens.filter((l) => known.has(l.number)).map((l) => ({ ...l, user_id }));
  if (listens.length)
    check(
      await db
        .from("cr_listens")
        .upsert(listens, { onConflict: "user_id,number" })
        .select("number"),
      "bring what was heard in",
    );
  let sources = 0;
  await pool(file.sources, 4, async (s) => {
    try {
      if (!(await addFeed(s.address, s.title)).already) sources++;
    } catch (error) {
      console.warn(`[import] ${s.address}:`, error instanceof Error ? error.message : error);
    }
  });
  if (file.settings)
    check(
      await db
        .from("cr_settings")
        .upsert({ ...file.settings, user_id }, { onConflict: "user_id" })
        .select("user_id"),
      "bring the settings in",
    );
  return { items, listens: listens.length, sources };
}
