import type { Titles } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { marks } from "@/lib/server/library";
import { adminClient } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticate(req);
  const { scp = 0, tale = 0, group = 0 } = marks();
  // The first number goes up when the same rows are read differently.
  const version = `2-${scp}-${tale}-${group}`;
  // A device that has this version already is told so in a few bytes.
  if (req.nextUrl.searchParams.get("have") === version)
    return json({ version, titles: [] } satisfies Titles);
  const titles: Titles["titles"] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(
      await adminClient()
        .from("cr_catalogue")
        .select("key, title, author, class")
        .in("kind", ["scp", "tale", "group"])
        .order("key")
        .range(from, from + 999),
      "read the titles",
    );
    for (const r of rows)
      titles.push([
        r.key as string,
        r.title as string,
        r.author as string | null,
        r.class as string | null,
      ]);
    if (rows.length < 1000) break;
  }
  return json({ version, titles } satisfies Titles);
});
