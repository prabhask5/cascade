// The sources: the built-in ones, and the owner's feeds, checked every twenty minutes. A source
// that fails says so on its own row and never stops the others.
import type { OpmlResponse, Source } from "@cascade/shared/api";
import { requireConfig } from "./config";
import { ApiError } from "./http";
import { check, keep, known, remote } from "./items";
import { pool } from "./net";
import { type FeedSource, findFeed, parseOpml, readFeed } from "./sources/feed";
import { adminClient } from "./supabase";

const COLUMNS =
  "id, kind, title, subtitle, address, enabled, removed, last_checked_at, last_error, created_at";
const owner = () => requireConfig().ownerUserId;
const iso = (at: unknown) => (at ? new Date(at as string).toISOString() : null);
const toSource = (row: Record<string, unknown>): Source =>
  ({
    ...row,
    last_checked_at: iso(row.last_checked_at),
    created_at: iso(row.created_at),
  }) as unknown as Source;

const BUILT_IN = [
  { kind: "wiki-unusual", title: "Unusual Wikipedia", subtitle: "The strange ones" },
  { kind: "wiki-best", title: "Best of Wikipedia", subtitle: "Featured and good articles" },
  { kind: "scp-page", title: "SCP pages", subtitle: "By series and class" },
  { kind: "scp-tale", title: "SCP tales", subtitle: "Stories, by their authors" },
  { kind: "scp-group", title: "SCP groups", subtitle: "Pieces about groups of interest" },
] as const;

/** Makes the built-in sources, on or off as chosen in setup. */
export async function seedSources(on: {
  wiki: boolean;
  scp: boolean;
  tale: boolean;
}): Promise<void> {
  const chosen = (kind: string) =>
    kind.startsWith("wiki") ? on.wiki : kind === "scp-page" ? on.scp : on.tale;
  for (const s of BUILT_IN) {
    const db = adminClient();
    const { data } = await db
      .from("cr_sources")
      .select("id")
      .eq("user_id", owner())
      .eq("kind", s.kind)
      .maybeSingle();
    if (data)
      check(
        await db
          .from("cr_sources")
          .update({ enabled: chosen(s.kind) })
          .eq("id", data.id)
          .select("id"),
        "change a source",
      );
    else
      check(
        await db
          .from("cr_sources")
          .insert({ ...s, enabled: chosen(s.kind), user_id: owner() })
          .select("id"),
        "add a source",
      );
  }
}

export async function listSources(): Promise<Source[]> {
  const rows = check(
    await adminClient()
      .from("cr_sources")
      .select(COLUMNS)
      .eq("user_id", owner())
      .eq("removed", false)
      .order("created_at"),
    "read the sources",
  );
  return rows.map(toSource);
}

async function save(id: string, change: Record<string, unknown>): Promise<Source> {
  const { data, error } = await adminClient()
    .from("cr_sources")
    .update(change)
    .eq("user_id", owner())
    .eq("id", id)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw new ApiError("upstream_error", error.message);
  if (!data) throw new ApiError("not_found", "There is no such source.");
  return toSource(data);
}

/** Adds the feed at an address, or the one its website names. One that was taken away comes back. */
export async function addFeed(
  address: string,
  title?: string,
): Promise<{ source: Source; already: boolean }> {
  const found = await findFeed(address).catch(remote);
  const db = adminClient();
  const { data: here } = await db
    .from("cr_sources")
    .select("id, removed")
    .eq("user_id", owner())
    .eq("address", found.address)
    .maybeSingle();
  if (here && !here.removed)
    return { source: await save(here.id as string, { enabled: true }), already: true };
  if (here)
    return {
      source: await save(here.id as string, {
        enabled: true,
        removed: false,
        etag: null,
        last_modified: null,
      }),
      already: false,
    };
  const made = await db
    .from("cr_sources")
    .insert({
      user_id: owner(),
      kind: "feed",
      address: found.address,
      title: (title || found.title).slice(0, 300),
    })
    .select(COLUMNS)
    .single();
  if (made.error?.code === "23505") throw new ApiError("conflict", "That feed is here already.");
  return { source: toSource(check(made, "add the feed")), already: false };
}

export const changeSource = (id: string, change: { enabled?: boolean; title?: string }) =>
  save(id, change);

export async function removeFeed(id: string): Promise<void> {
  const data = check(
    await adminClient()
      .from("cr_sources")
      .select("kind")
      .eq("user_id", owner())
      .eq("id", id)
      .maybeSingle(),
    "read the source",
  );
  if (!data) throw new ApiError("not_found", "There is no such source.");
  if (data.kind !== "feed")
    throw new ApiError("bad_request", "A built-in source is switched off, not taken away.");
  await save(id, { removed: true, enabled: false });
}

/** Checks one feed now. */
export async function checkFeed(id: string): Promise<Source> {
  const data = check(
    await adminClient()
      .from("cr_sources")
      .select("id, kind, title, address, etag, last_modified")
      .eq("user_id", owner())
      .eq("id", id)
      .maybeSingle(),
    "read the source",
  );
  if (!data) throw new ApiError("not_found", "There is no such source.");
  if (data.kind !== "feed")
    throw new ApiError("bad_request", "Only feeds are checked one at a time.");
  const last_checked_at = new Date().toISOString();
  try {
    const { etag, last_modified } = await readFeed(
      data as unknown as FeedSource,
      known,
      async (made) => void (await keep(made)),
    );
    return await save(id, { etag, last_modified, last_checked_at, last_error: null });
  } catch (error) {
    return save(id, {
      last_checked_at,
      last_error: error instanceof Error ? error.message : "It could not be read.",
    });
  }
}

let checking: Promise<void> | null = null;
export function checkFeeds(): Promise<void> {
  checking ??= (async () => {
    const rows = check(
      await adminClient()
        .from("cr_sources")
        .select("id")
        .eq("user_id", owner())
        .eq("kind", "feed")
        .eq("enabled", true)
        .eq("removed", false),
      "read the feeds",
    );
    await pool(
      rows,
      4,
      async (row) =>
        void (await checkFeed(row.id as string).catch((e) =>
          console.warn("[feeds]", e instanceof Error ? e.message : e),
        )),
    );
  })().finally(() => {
    checking = null;
  });
  return checking;
}

export async function addOpml(opml: string): Promise<OpmlResponse> {
  const feeds = parseOpml(opml);
  if (!feeds.length) throw new ApiError("bad_request", "There are no feeds in that file.");
  const result: OpmlResponse = { added: 0, already: 0, failed: [] };
  await pool(feeds.slice(0, 500), 4, async (feed) => {
    try {
      const { already } = await addFeed(feed.address, feed.title);
      if (already) result.already++;
      else result.added++;
    } catch (error) {
      result.failed.push({
        address: feed.address,
        message: error instanceof Error ? error.message : "It could not be read.",
      });
    }
  });
  return result;
}
