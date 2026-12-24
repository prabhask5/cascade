import { opmlRequestSchema } from "@cascade/shared/api";
import { NextResponse } from "next/server";
import { authenticate } from "@/lib/server/auth";
import { addOpml, checkFeeds, listSources } from "@/lib/server/feeds";
import { api, body, json } from "@/lib/server/http";
import { renderOpml } from "@/lib/server/sources/feed";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticate(req);
  const feeds = (await listSources()).flatMap((s) =>
    s.address ? [{ title: s.title, address: s.address }] : [],
  );
  return new NextResponse(renderOpml(feeds), {
    headers: {
      "Content-Type": "text/x-opml; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Disposition": 'attachment; filename="cascade-feeds.opml"',
    },
  });
});

export const POST = api(async (req) => {
  await authenticate(req);
  const { opml } = await body(req, opmlRequestSchema, 6_000_000);
  const result = await addOpml(opml);
  void checkFeeds();
  return json(result);
});
