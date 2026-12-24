// Wikipedia, the interesting part: its own list of unusual articles, its featured articles and
// its good ones. Titles go into the catalogue; an article is fetched when it is wanted.
import { clip, minutesOf, squash } from "@cascade/shared";
import { clean, type Cleaned, parse } from "../clean";
import { artOf, type Made } from "../items";
import { getJson, RemoteError } from "../net";

const API = "https://en.wikipedia.org/w/api.php";
const api = <T>(params: Record<string, string | number>): Promise<T> =>
  getJson<T>(
    `${API}?${new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) })}`,
    { pause: 400, timeout: 30_000 },
  );

const pageUrl = (title: string) =>
  `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

export interface CatalogueRow {
  key: string;
  kind: "wiki" | "scp" | "tale" | "group";
  list: string | null;
  title: string;
  author: string | null;
  class: string | null;
  url: string;
  file: string | null;
  words: number | null;
  rating: number | null;
  written_at: string | null;
}
const row = (title: string, list: string): CatalogueRow => ({
  key: `wiki:${title}`,
  kind: "wiki",
  list,
  title,
  author: null,
  class: null,
  url: pageUrl(title),
  file: null,
  words: null,
  rating: null,
  written_at: null,
});

/** Names that are lists or overviews rather than something to read. */
const dull = (title: string) =>
  /^(List|Lists|Outline|Index|Timeline|Glossary|Comparison) of\b|\(disambiguation\)|^\d{4} in\b/i.test(
    title,
  );

/** The unusual articles: every article linked from the list and its sub-pages. */
export async function unusual(): Promise<CatalogueRow[]> {
  const pages = await api<{ query?: { allpages?: { title: string }[] } }>({
    action: "query",
    list: "allpages",
    apprefix: "Unusual articles",
    apnamespace: 4,
    aplimit: 100,
    apfilterredir: "nonredirects",
  });
  const names = [
    "Wikipedia:Unusual articles",
    ...(pages.query?.allpages ?? []).map((p) => p.title),
  ].filter(
    (t, i, all) =>
      all.indexOf(t) === i && !/(archive|talk|removed|header|footer|guidelines)/i.test(t),
  );
  const found = new Map<string, CatalogueRow>();
  for (const name of names) {
    let next: Record<string, string> = {};
    for (let page = 0; page < 30; page++) {
      const r = await api<{
        query?: { pages?: { links?: { ns: number; title: string }[] }[] };
        continue?: Record<string, string>;
      }>({
        action: "query",
        prop: "links",
        titles: name,
        plnamespace: 0,
        pllimit: 500,
        ...next,
      });
      for (const link of r.query?.pages?.[0]?.links ?? [])
        if (!dull(link.title)) found.set(link.title, row(link.title, "unusual"));
      if (!r.continue) break;
      next = r.continue;
    }
  }
  return [...found.values()];
}

/** Every article in a category, a page of 500 at a time. */
async function members(
  category: string,
  list: string,
  onRows: (rows: CatalogueRow[]) => Promise<void>,
): Promise<number> {
  let next: Record<string, string> = {};
  let total = 0;
  for (let page = 0; page < 400; page++) {
    const r = await api<{
      query?: { categorymembers?: { title: string }[] };
      continue?: Record<string, string>;
    }>({
      action: "query",
      list: "categorymembers",
      cmtitle: category,
      cmnamespace: 0,
      cmlimit: 500,
      ...next,
    });
    const rows = (r.query?.categorymembers ?? [])
      .filter((m) => !dull(m.title))
      .map((m) => row(m.title, list));
    total += rows.length;
    if (rows.length) await onRows(rows);
    if (!r.continue) break;
    next = r.continue;
  }
  return total;
}
export async function best(onRows: (rows: CatalogueRow[]) => Promise<void>): Promise<number> {
  return (
    (await members("Category:Featured articles", "featured", onRows)) +
    (await members("Category:Good articles", "good", onRows))
  );
}

const SKIP = new Set([
  "References",
  "Notes",
  "External_links",
  "Further_reading",
  "Citations",
  "Bibliography",
  "Sources",
  "Footnotes",
  "Notes_and_references",
  "See_also",
  "References_and_notes",
  "Explanatory_notes",
]);

/** An article without the machinery round it: no edit links, navigation boxes, footnotes or reference sections. */
export function cleanWiki(html: string, url: string): Cleaned & { blurb: string } {
  const doc = parse(html);
  const root = doc.querySelector(".mw-parser-output") ?? doc.body;
  for (const e of root.querySelectorAll(
    ".shortdescription, .ambox, .navbox, .navbox-styles, .sistersitebox, .side-box, .metadata, .noprint, .mw-editsection, .mw-empty-elt, .hatnote, sup.reference, .mw-references-wrap, .reflist, .authority-control, .portal-bar, .mwe-math-mathml-inline, .mwe-math-mathml-display, .mw-cite-backlink, .Z3988, .locmap .od, .geo-nondefault, .sidebar, .toc, .ext-phonos, .noexcerpt, .stub",
  ))
    e.remove();
  for (const img of root.querySelectorAll(
    ".mwe-math-fallback-image-inline, .mwe-math-fallback-image-display",
  ))
    img.setAttribute("class", "math");
  for (const e of root.querySelectorAll("[style]"))
    if (/display:\s*none/i.test(e.getAttribute("style") ?? "")) e.remove();
  for (const h of root.querySelectorAll("h2")) {
    if (!SKIP.has(h.getAttribute("id") ?? "")) continue;
    const start = h.closest(".mw-heading") ?? h;
    while (start.nextElementSibling && !start.nextElementSibling.matches(".mw-heading2, h2"))
      start.nextElementSibling.remove();
    start.remove();
  }
  const long = (p: Element) => squash(p.textContent).length > 40;
  const first =
    [...root.children].find((e) => e.localName === "p" && long(e)) ??
    [...root.querySelectorAll("p")].find(long);
  // The table of facts folds away: on a phone it would push the text off the screen.
  for (const box of root.querySelectorAll(".infobox")) {
    if (box.closest("details")) continue;
    const details = doc.createElement("details");
    const summary = doc.createElement("summary");
    summary.textContent = "At a glance";
    details.append(summary);
    box.replaceWith(details);
    const holder = doc.createElement("div");
    holder.setAttribute("class", "facts");
    holder.append(box);
    details.append(holder);
    if (first && details.parentElement === first.parentElement) first.after(details);
  }
  const blurb = clip(
    squash(first?.textContent)
      .replace(/\s*\([^()]*(\([^()]*\)[^()]*)*\)/g, "")
      .replace(/\s*\[[^\]]*\]/g, "")
      .replace(/\s+([,.;])/g, "$1"),
    110,
  );
  return { ...clean(root, url), blurb };
}

export async function fetchWiki(entry: { key: string; title: string }): Promise<Made> {
  const r = await api<{
    parse?: { title: string; text: string; properties?: Record<string, string> };
    error?: { info: string };
  }>({
    action: "parse",
    page: entry.title,
    prop: "text|properties",
    disableeditsection: 1,
    disabletoc: 1,
    redirects: 1,
  });
  if (!r.parse) throw new RemoteError(r.error?.info ?? "Wikipedia has no such article.", 404);
  if (r.parse.properties && "disambiguation" in r.parse.properties)
    throw new RemoteError("That is a list of meanings, not an article.", 404);
  const url = pageUrl(r.parse.title);
  const { blurb, ...cleaned } = cleanWiki(r.parse.text, url);
  if (cleaned.words < 120) throw new RemoteError("That article is only a few lines.", 404);
  const said = r.parse.properties?.["wikibase-shortdesc"];
  return {
    key: entry.key,
    kind: "wiki",
    title: r.parse.title,
    label: "Wikipedia",
    author: null,
    class: null,
    // The article's own opening says more than the few words of its short description.
    blurb: blurb || said || "",
    minutes: minutesOf(cleaned.words),
    url,
    credit: "Wikipedia contributors, CC BY-SA 4.0",
    art: artOf("wiki", entry.title),
    published_at: null,
    html: cleaned.html,
    pictures: cleaned.pictures,
  };
}
