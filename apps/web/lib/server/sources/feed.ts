// Feeds: RSS, Atom and RDF. A feed gives the headlines; the full text comes from the page when
// the feed has only a summary, so that it reads with no signal.
import { clip, minutesOf, squash } from "@cascade/shared";
import { XMLParser } from "fast-xml-parser";
import { fetchArticle } from "../article";
import { clean, parse, parsePage, plain } from "../clean";
import { get, pool, RemoteError } from "../net";
import { artOf, type Made } from "../items";

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#",
  processEntities: true,
  htmlEntities: true,
  // A title that is only digits stays text.
  parseTagValue: false,
});
type Node = Record<string, unknown>;
const list = (x: unknown): unknown[] =>
  x === undefined || x === null ? [] : Array.isArray(x) ? x : [x];
const text = (x: unknown): string =>
  x === undefined || x === null
    ? ""
    : typeof x === "object"
      ? String((x as Node)["#"] ?? "")
      : String(x);

export interface Post {
  title: string;
  url: string;
  author: string | null;
  published: string | null;
  html: string;
  summary: string;
}

/** Addresses that differ only in who sent you there are the same story. */
export function story(address: string): string {
  const u = new URL(address);
  u.hash = "";
  for (const key of [...u.searchParams.keys()])
    if (/^(utm_|at_|cmp$|ref$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
  return u.href;
}

export function parseFeed(
  source: string,
  address: string,
): { title: string; site: string | null; posts: Post[] } {
  let d: Node;
  try {
    d = xml.parse(source) as Node;
  } catch {
    throw new RemoteError("That is not a feed.");
  }
  const rss = (d.rss as Node | undefined)?.channel as Node | undefined;
  const rdf = d["rdf:RDF"] as Node | undefined;
  const channel = rss ?? (d.feed as Node | undefined) ?? (rdf?.channel as Node | undefined);
  if (!channel) throw new RemoteError("That is not a feed.");
  const linkOf = (e: Node): string => {
    const links = list(e.link);
    const alternate = links.find(
      (l) => typeof l === "object" && (!(l as Node)["@rel"] || (l as Node)["@rel"] === "alternate"),
    ) as Node | undefined;
    const guid = text(e.guid);
    return squash(
      String(alternate?.["@href"] ?? "") || text(links[0]) || (/^https?:/.test(guid) ? guid : ""),
    );
  };
  const posts = list(channel.item ?? channel.entry ?? rdf?.item).flatMap((raw): Post[] => {
    const e = raw as Node;
    const link = linkOf(e);
    // One with no address of its own cannot be opened, or told from another.
    if (!link) return [];
    let url: string;
    try {
      url = story(new URL(link, address).href);
    } catch {
      return [];
    }
    if (!/^https?:/.test(url)) return [];
    const when = Date.parse(
      text(e.pubDate) || text(e.published) || text(e.updated) || text(e["dc:date"]),
    );
    const author = plain(
      text(e["dc:creator"]) || text((list(e.author)[0] as Node | undefined)?.name ?? ""),
    );
    const summary = text(e.description) || text(e.summary);
    const html = text(e["content:encoded"]) || text(e.content) || summary;
    return [
      {
        title: plain(text(e.title)) || clip(plain(summary), 80) || new URL(url).hostname,
        url,
        author: author || null,
        published: Number.isFinite(when)
          ? new Date(Math.min(when, Date.now())).toISOString()
          : null,
        html,
        summary,
      },
    ];
  });
  return {
    title: plain(text(channel.title)) || new URL(address).hostname,
    site: linkOf(channel) || null,
    posts,
  };
}

const looksLikeFeed = (body: string, type: string): boolean =>
  /(rss|atom|xml|rdf)/i.test(type)
    ? /<(rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 5000))
    : /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<(rss|feed|rdf:RDF)[\s>]/i.test(
        body.slice(0, 5000),
      );

/** The feed at an address, or the one the website there names, or the ones websites usually have. */
export async function findFeed(
  input: string,
): Promise<{ address: string; title: string; posts: Post[] }> {
  const asked = /^[a-z][a-z0-9+.-]*:\/\//i.test(input.trim())
    ? input.trim().replace(/^feed:\/\//i, "https://")
    : `https://${input.trim()}`;
  const read = (page: { url: string; text: () => string }) => ({
    address: page.url,
    ...parseFeed(page.text(), page.url),
  });
  const page = await get(asked, {
    timeout: 20_000,
    headers: {
      accept:
        "application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.5",
    },
  });
  const body = page.text();
  if (looksLikeFeed(body, String(page.headers["content-type"] ?? ""))) return read(page);
  const named = [...parsePage(body).querySelectorAll('link[rel~="alternate"]')]
    .filter(
      (l) =>
        /(rss|atom)\+xml|application\/(rdf\+)?xml/i.test(l.getAttribute("type") ?? "") &&
        !/comments/i.test(l.getAttribute("title") ?? ""),
    )
    .map((l) => l.getAttribute("href"));
  const guesses = ["/feed", "/rss", "/feed.xml", "/rss.xml", "/atom.xml", "/index.xml"];
  const tried = new Set<string>();
  for (const href of [...named, ...guesses]) {
    if (!href) continue;
    const address = new URL(href, page.url).href;
    if (tried.has(address)) continue;
    tried.add(address);
    try {
      const found = await get(address, { timeout: 15_000 });
      if (looksLikeFeed(found.text(), String(found.headers["content-type"] ?? "")))
        return read(found);
    } catch {
      // The next one.
    }
  }
  throw new RemoteError(
    `No feed was found at ${new URL(page.url).hostname}. Paste the feed’s own address if you have it.`,
  );
}

export interface FeedSource {
  id: string;
  title: string;
  address: string;
  etag: string | null;
  last_modified: string | null;
}

/** What is new in a feed, cleaned. `known` says which addresses are here already. */
export async function readFeed(
  source: FeedSource,
  known: (urls: string[]) => Promise<Set<string>>,
  keep: (made: Made) => Promise<void>,
  most = 40,
): Promise<{ etag: string | null; last_modified: string | null; added: number }> {
  const page = await get(source.address, {
    timeout: 25_000,
    headers: {
      ...(source.etag ? { "if-none-match": source.etag } : {}),
      ...(source.last_modified ? { "if-modified-since": source.last_modified } : {}),
    },
  });
  const marks = {
    etag: (page.headers.etag as string | undefined) ?? source.etag,
    last_modified: page.headers["last-modified"] ?? source.last_modified,
  };
  if (page.status === 304) return { ...marks, added: 0 };
  const { posts } = parseFeed(page.text(), page.url);
  const fresh = posts.slice(0, most);
  const have = await known(fresh.map((p) => p.url));
  const wanted = fresh.filter(
    (p, i) => !have.has(p.url) && fresh.findIndex((q) => q.url === p.url) === i,
  );
  await pool(wanted, 2, async (post) => {
    const own = clean(parse(post.html).body, post.url);
    // A feed that has the whole text says it better than a machine reading the page does.
    const page_ = own.words >= 250 ? null : await fetchArticle(post.url);
    const best = page_ && page_.words > own.words * 1.3 ? page_ : own;
    await keep({
      key: post.url,
      kind: "feed",
      source_id: source.id,
      title: post.title,
      label: source.title,
      author: post.author,
      class: null,
      blurb: clip(plain(post.summary) || best.text, 160),
      minutes: minutesOf(best.words),
      url: post.url,
      credit: [post.author && `By ${post.author}`, source.title].filter(Boolean).join(", "),
      art: artOf("feed", post.url),
      published_at: post.published,
      html: best.html || `<p>${clip(plain(post.summary), 2000)}</p>`,
      pictures: best.pictures,
    });
  });
  return { ...marks, added: wanted.length };
}

// ── OPML ───────────────────────────────────────────────────────────────────
export function parseOpml(source: string): { title: string; address: string }[] {
  let d: Node;
  try {
    d = xml.parse(source) as Node;
  } catch {
    return [];
  }
  const out: { title: string; address: string }[] = [];
  const walk = (nodes: unknown) => {
    for (const raw of list(nodes)) {
      const n = raw as Node;
      const address = String(n["@xmlUrl"] ?? n["@xmlurl"] ?? "");
      if (/^https?:/i.test(address) && !out.some((o) => o.address === address))
        out.push({
          title: String(n["@title"] ?? n["@text"] ?? new URL(address).hostname),
          address,
        });
      if (n.outline) walk(n.outline);
    }
  };
  walk(((d.opml as Node | undefined)?.body as Node | undefined)?.outline);
  return out;
}

export function renderOpml(feeds: { title: string; address: string }[]): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head><title>Cascade Reader</title></head>",
    "  <body>",
    ...feeds.map(
      (f) =>
        `    <outline type="rss" text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(f.address)}"/>`,
    ),
    "  </body>",
    "</opml>",
    "",
  ].join("\n");
}
