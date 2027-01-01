// The episodes and how far each is heard, as the API gives them.
import { folded } from "@cascade/shared";
import type { Episode, episodesQuerySchema, Listen } from "@cascade/shared/api";
import type { z } from "zod";
import { ApiError } from "./http";
import { check } from "./items";
import { adminClient, type Db } from "./supabase";

export function episodeNumber(text: string): number {
  if (!/^\d{1,5}$/.test(text) || Number(text) < 1)
    throw new ApiError("not_found", "There is no such episode.");
  return Number(text);
}

const EPISODE = "number, title, aired, summary, acts, minutes, url";
const LISTEN =
  "number, second, furthest, duration, heard, heard_at, on_list, list_order, at, device";

export async function listEpisodes(
  db: Db,
  query: z.infer<typeof episodesQuerySchema>,
): Promise<(Episode & { listen: Listen | null })[]> {
  let asked = db
    .from("cr_episodes")
    .select(EPISODE)
    .order("number", { ascending: false })
    .limit(3000);
  if (query.year)
    asked = asked.gte("aired", `${query.year}-01-01`).lte("aired", `${query.year}-12-31`);
  const episodes = check(await asked, "read the archive") as unknown as Episode[];
  const listens = new Map(
    (
      check(
        await db.from("cr_listens").select(LISTEN).limit(5000),
        "read what was heard",
      ) as unknown as Listen[]
    ).map((l) => [l.number, l]),
  );
  const q = query.q && folded(query.q);
  const rows = episodes
    .map((e) => ({ ...e, listen: listens.get(e.number) ?? null }))
    .filter(
      (e) =>
        !q ||
        String(e.number) === q ||
        folded(e.title).includes(q) ||
        folded(e.summary).includes(q),
    )
    .filter((e) =>
      query.list === "mine"
        ? e.listen?.on_list
        : query.list === "heard"
          ? e.listen?.heard
          : query.list === "unheard"
            ? !e.listen?.heard
            : true,
    );
  if (query.list === "mine")
    rows.sort((a, b) => (a.listen?.list_order ?? 1e9) - (b.listen?.list_order ?? 1e9));
  return rows;
}

export async function oneEpisode(
  db: Db,
  number: number,
): Promise<Episode & { listen: Listen | null }> {
  const data = check(
    await db.from("cr_episodes").select(EPISODE).eq("number", number).maybeSingle(),
    "read the episode",
  );
  if (!data) throw new ApiError("not_found", "There is no such episode.");
  const listen = check(
    await db.from("cr_listens").select(LISTEN).eq("number", number).maybeSingle(),
    "read what was heard",
  );
  return { ...(data as unknown as Episode), listen: (listen as unknown as Listen | null) ?? null };
}

/** Puts episodes on My list, in the order given. Those the archive does not have are named. */
export async function putOnList(
  user_id: string,
  numbers: number[],
  replace: boolean,
): Promise<{ added: number; unknown: number[] }> {
  const db = adminClient();
  const all = new Set(
    check(
      await db.from("cr_episodes").select("number").eq("user_id", user_id).limit(5000),
      "read the archive",
    ).map((e) => e.number as number),
  );
  const wanted = [...new Set(numbers)];
  const here = wanted.filter((n) => all.has(n));
  if (replace)
    check(
      await db
        .from("cr_listens")
        .update({ on_list: false, list_order: null })
        .eq("user_id", user_id)
        .eq("on_list", true)
        .select("number"),
      "clear the list",
    );
  // Only these columns are written: what was heard of them stays.
  if (here.length)
    check(
      await db
        .from("cr_listens")
        .upsert(
          here.map((number, i) => ({ user_id, number, on_list: true, list_order: i })),
          { onConflict: "user_id,number" },
        )
        .select("number"),
      "write the list",
    );
  return { added: here.length, unknown: wanted.filter((n) => !all.has(n)) };
}
