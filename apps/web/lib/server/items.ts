// Keeping what was fetched, and giving it back: items, their texts, the table.
import { hash } from "@cascade/paper";
import { deal as dealHand, type Kind, type Widths } from "@cascade/shared";
import type { Body, CatalogueEntry, Item, ItemKind } from "@cascade/shared/api";
import { requireConfig } from "./config";
import type { Picture } from "./clean";
import { artAhead } from "./art";
import { ApiError } from "./http";
import { RemoteError } from "./net";
import { adminClient } from "./supabase";

/** An item as a source makes it, with its text. */
export interface Made {
  key: string;
  kind: ItemKind;
  source_id?: string | null;
  title: string;
  label: string;
  author: string | null;
  class: string | null;
  blurb: string;
  minutes: number;
  url: string;
  credit: string;
  art: string;
  published_at: string | null;
  html: string;
  pictures: Picture[];
}

/** The path its cut paper is made from: always the same for the same thing. */
export const artOf = (kind: ItemKind | "episode", name: string): string =>
  `${kind}/${hash(name).toString(36)}`;

/** A failure of the database, said once for all. */
export function check<T>(
  answer: { data: T; error: { message: string } | null },
  doing: string,
): NonNullable<T> {
  if (answer.error)
    throw new ApiError("upstream_error", `Could not ${doing}: ${answer.error.message}`);
  return answer.data as NonNullable<T>;
}

const owner = () => requireConfig().ownerUserId;

/** Keeps an item and its text. One that is here already gets only its text again. */
export async function keep(made: Made): Promise<string> {
  const { html, pictures, ...item } = made;
  const db = adminClient();
  const user_id = owner();
  const inserted = await db
    .from("cr_items")
    .upsert({ ...item, user_id }, { onConflict: "user_id,key", ignoreDuplicates: true })
    .select("id");
  let id = check(inserted, "keep an item")[0]?.id as string | undefined;
  if (id) artAhead(made.art);
  else {
    const found = await db
      .from("cr_items")
      .select("id")
      .eq("user_id", user_id)
      .eq("key", made.key)
      .single();
    id = check(found, "find an item").id as string;
  }
  check(
    await db
      .from("cr_bodies")
      .upsert({ item_id: id, user_id, html, pictures }, { onConflict: "item_id" })
      .select("item_id"),
    "keep a text",
  );
  return id;
}

/** Which of these keys are here already. */
export async function known(keys: string[]): Promise<Set<string>> {
  const have = new Set<string>();
  for (let i = 0; i < keys.length; i += 40) {
    const { data, error } = await adminClient()
      .from("cr_items")
      .select("key")
      .eq("user_id", owner())
      .in("key", keys.slice(i, i + 40));
    if (error) throw new Error(error.message);
    for (const row of data) have.add(row.key as string);
  }
  return have;
}

const COLUMNS =
  "id, key, source_id, kind, title, label, author, class, blurb, minutes, url, credit, art, published_at, cr_states(state, kept, place, dealt, at, finished_at)";
type Row = Record<string, unknown> & {
  key: string;
  cr_states: Record<string, unknown> | Record<string, unknown>[] | null;
};

function toItem(row: Row): Item & { key: string } {
  const { cr_states, ...item } = row;
  const state = Array.isArray(cr_states) ? cr_states[0] : cr_states;
  return {
    ...(item as unknown as Item),
    key: row.key,
    ...((state ?? {
      state: "removed",
      kept: false,
      place: 0,
      dealt: 0,
      at: new Date(0).toISOString(),
      finished_at: null,
    }) as object),
  } as Item & { key: string };
}

export async function itemById(id: string): Promise<(Item & { key: string }) | null> {
  const { data, error } = await adminClient()
    .from("cr_items")
    .select(COLUMNS)
    .eq("user_id", owner())
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ApiError("upstream_error", `Could not read the item: ${error.message}`);
  return data ? toItem(data as unknown as Row) : null;
}

const wordsOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;

export async function bodies(ids: string[]): Promise<Body[]> {
  const rows = check(
    await adminClient()
      .from("cr_bodies")
      .select("item_id, html")
      .eq("user_id", owner())
      .in("item_id", ids),
    "read the texts",
  );
  return rows.map((row) => ({
    id: row.item_id as string,
    html: row.html as string,
    words: wordsOf(row.html as string),
  }));
}

/** Where a picture is from, if it belongs to a text that is here. */
export async function pictureUrl(hashed: string): Promise<string | null> {
  const rows = check(
    await adminClient()
      .from("cr_bodies")
      .select("pictures")
      .eq("user_id", owner())
      .contains("pictures", JSON.stringify([{ hash: hashed }]))
      .limit(1),
    "look for the picture",
  );
  const list = (rows[0]?.pictures ?? []) as Picture[];
  return list.find((p) => p.hash === hashed)?.url ?? null;
}

// ── fetching one thing of the catalogue ────────────────────────────────────
type Entry = Pick<CatalogueEntry, "key" | "kind" | "title" | "author" | "class" | "url"> & {
  file: string | null;
};

export async function make(entry: Entry): Promise<Made> {
  if (entry.kind === "wiki") return (await import("./sources/wiki")).fetchWiki(entry);
  return (await import("./sources/scp")).fetchScp({ ...entry });
}

export async function catalogueEntry(key: string): Promise<Entry | null> {
  return check(
    await adminClient()
      .from("cr_catalogue")
      .select("key, kind, title, author, class, url, file")
      .eq("key", key)
      .maybeSingle(),
    "look in the catalogue",
  ) as Entry | null;
}

/** Says a source's trouble as an answer of this API. */
export function remote(error: unknown): never {
  if (error instanceof RemoteError)
    throw new ApiError(error.status === 404 ? "not_found" : "upstream_error", error.message);
  throw error;
}

/** An item's text, fetched again when it was put away a day after it was finished. */
export async function bodyOf(item: Item & { key: string }): Promise<Body> {
  const [here] = await bodies([item.id]);
  if (here) return here;
  try {
    const entry = item.kind === "feed" ? null : await catalogueEntry(item.key);
    if (entry) await keep(await make(entry));
    else {
      const article = await (await import("./article")).fetchArticle(item.url);
      if (!article) throw new RemoteError("The page it came from no longer gives its text.", 404);
      check(
        await adminClient()
          .from("cr_bodies")
          .upsert(
            { item_id: item.id, user_id: owner(), html: article.html, pictures: article.pictures },
            { onConflict: "item_id" },
          )
          .select("item_id"),
        "keep a text",
      );
    }
  } catch (error) {
    remote(error);
  }
  const [again] = await bodies([item.id]);
  if (!again) throw new ApiError("not_found", "Its text could not be found.");
  return again;
}

// ── dealing ────────────────────────────────────────────────────────────────
interface ReadyRow {
  id: string;
  kind: Kind;
  minutes: number;
  source_id: string | null;
}
export async function ready(): Promise<ReadyRow[]> {
  return check(
    await adminClient().rpc("cr_ready", { owner: owner() }),
    "see what is ready",
  ) as ReadyRow[];
}

async function widths(): Promise<Widths> {
  const { data } = await adminClient()
    .from("cr_settings")
    .select("widths")
    .eq("user_id", owner())
    .maybeSingle();
  return {
    wiki: 34,
    scp: 22,
    tale: 20,
    feed: 24,
    ...((data?.widths as Partial<Widths> | undefined) ?? {}),
  };
}

/** Deals go one at a time, so that two devices opening at once do not choose the same hand. */
let dealing: Promise<unknown> = Promise.resolve();
export function deal(
  count: number,
  kind?: ItemKind,
  below = false,
): Promise<{ dealt: number; ready: number }> {
  const mine = dealing.then(async () => {
    const waiting = await ready();
    const pool = kind
      ? waiting.filter((r) => r.kind === kind || (kind === "tale" && r.kind === "group"))
      : waiting;
    // Asked for one kind: its width does not matter.
    const how: Widths = kind ? { wiki: 1, scp: 1, tale: 1, feed: 1 } : await widths();
    const hand = dealHand(pool, count, how, Math.random);
    if (!hand.length) return { dealt: 0, ready: waiting.length };
    const dealt = check(
      await adminClient().rpc("cr_deal", { owner: owner(), items: hand.map((h) => h.id), below }),
      "deal",
    ) as number;
    return { dealt, ready: waiting.length - dealt };
  });
  dealing = mine.catch(() => {});
  return mine;
}
