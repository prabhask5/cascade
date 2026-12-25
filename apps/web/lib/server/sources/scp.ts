// The SCP Wiki has no API. scp-data (https://scp-data.tedivm.com) publishes a daily JSON copy
// of it, made for this: an index of everything, and the texts in files of about 30 MB. A file is
// fetched once a week at most and kept unpacked into one entry each, so that opening a page
// reads a few kilobytes and never holds a file in memory.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { open, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { clip, minutesOf, squash } from "@cascade/shared";
import { clean, type Cleaned, parse } from "../clean";
import { artOf, type Made } from "../items";
import { get, getJson, RemoteError } from "../net";
import { dataPath } from "../paths";
import type { CatalogueRow } from "./wiki";

const BASE = "https://scp-data.tedivm.com/data/scp";
const WEEK = 7 * 864e5;
const PARTS = [
  { kind: "scp", dir: "items" },
  { kind: "tale", dir: "tales" },
  { kind: "group", dir: "goi" },
] as const;
type ScpKind = (typeof PARTS)[number]["kind"];

const CLASSES = [
  "safe",
  "euclid",
  "keter",
  "thaumiel",
  "apollyon",
  "archon",
  "neutralized",
  "decommissioned",
  "explained",
  "pending",
];
export const className = (tags: readonly string[] | undefined): string | null => {
  const found =
    CLASSES.find((c) => tags?.includes(c)) ??
    (tags?.includes("esoteric-class") ? "esoteric" : undefined);
  return found ? found[0]?.toUpperCase() + found.slice(1) : null;
};

interface Listed {
  title?: string;
  scp?: string;
  link?: string;
  url?: string;
  creator?: string;
  tags?: string[];
  content_file?: string;
  rating?: number;
  series?: string;
  /** Pages that gather a series of tales, by their links. */
  hubs?: string[];
  created_at?: string;
}

/** "antimemetics-division-hub" as it is said: Antimemetics Division. */
const seriesOf = (hubs: string[] | undefined): string | null => {
  const hub = hubs
    ?.map((h) => h.split("/").at(-1) ?? "")
    .find((h) => /-(hub|series|canon)(-page)?$/.test(h));
  if (!hub) return null;
  const words = hub
    .replace(/-(hub|series|canon)(-page)?$/, "")
    .split("-")
    .filter(Boolean);
  return words.map((w) => (w[0]?.toUpperCase() ?? "") + w.slice(1)).join(" ") || null;
};

/** The data has the title of the web page: "Alma Mater - SCP Foundation". */
const named = (title: string) => squash(title).replace(/(\S)\s+[-–—]\s+SCP Foundation$/, "$1");

/** What an index lists, as rows of the catalogue. */
export function rowsOf(kind: ScpKind, index: Record<string, Listed>): CatalogueRow[] {
  const dir = PARTS.find((p) => p.kind === kind)?.dir as string;
  return Object.values(index)
    .filter((a) => a.link && a.content_file)
    .map((a) => ({
      key: `scp:${a.link}`,
      kind,
      list: a.series ?? (kind === "tale" ? seriesOf(a.hubs) : null),
      written_at:
        a.created_at && !Number.isNaN(Date.parse(a.created_at))
          ? new Date(a.created_at).toISOString()
          : null,
      title:
        named((kind === "scp" ? (a.scp ?? a.title ?? a.link) : (a.title ?? a.link)) as string) ||
        (a.link as string),
      author: squash(a.creator) || null,
      class: kind === "scp" ? className(a.tags) : null,
      url: a.url ?? `https://scp-wiki.wikidot.com/${a.link}`,
      file: `${dir}/${a.content_file}`,
      words: null,
      rating: a.rating ?? null,
    }));
}

export const fetchIndex = async (kind: ScpKind): Promise<CatalogueRow[]> => {
  const dir = PARTS.find((p) => p.kind === kind)?.dir as string;
  return rowsOf(
    kind,
    await getJson<Record<string, Listed>>(`${BASE}/${dir}/index.json`, {
      most: 200e6,
      timeout: 180_000,
    }),
  );
};

// ── the texts, unpacked ────────────────────────────────────────────────────
const store = () => {
  const dir = dataPath("scp");
  mkdirSync(dir, { recursive: true });
  return dir;
};
const nameOf = (file: string) => file.replace(/[^\w.-]+/g, "_");
type Places = Record<string, [number, number]>;
const places = new Map<string, Places>();
let working: Promise<unknown> = Promise.resolve();

export const hasFile = (file: string): boolean =>
  existsSync(path.join(store(), `${nameOf(file)}.idx`));
const stale = (file: string): boolean => {
  const idx = path.join(store(), `${nameOf(file)}.idx`);
  return !existsSync(idx) || Date.now() - statSync(idx).mtimeMs > WEEK;
};

/** Fetches a file of texts and writes each packed by itself, one after another, with a list of where each is. */
async function unpack(file: string): Promise<void> {
  const page = await get(`${BASE}/${file}`, { most: 300e6, timeout: 240_000, pause: 1500 });
  // Keyed by title in the file, whatever the index says: the address is what is certain.
  const entries = Object.values(
    JSON.parse(page.body.toString("utf8")) as Record<
      string,
      { link?: string; raw_content?: string }
    >,
  );
  const at: Places = {};
  const parts: Buffer[] = [];
  let end = 0;
  for (const entry of entries) {
    if (!entry.link || !entry.raw_content) continue;
    const packed = gzipSync(entry.raw_content, { level: 6 });
    at[entry.link] = [end, packed.length];
    parts.push(packed);
    end += packed.length;
    entry.raw_content = "";
  }
  if (!parts.length) throw new RemoteError("The SCP data came without texts.");
  const base = path.join(store(), nameOf(file));
  await writeFile(`${base}.new`, Buffer.concat(parts));
  await writeFile(`${base}.idx.new`, JSON.stringify(at));
  renameSync(`${base}.new`, `${base}.bin`);
  renameSync(`${base}.idx.new`, `${base}.idx`);
  places.delete(file);
}

/** Makes sure a file is here. One at a time: each is held in memory while it is unpacked. */
export function ensureFile(file: string): Promise<void> {
  const mine = working.then(async () => {
    if (!stale(file)) return;
    try {
      await unpack(file);
    } catch (error) {
      // Last week's copy is better than none.
      if (!hasFile(file)) throw error;
    }
  });
  working = mine.catch(() => {});
  return mine;
}

async function rawOf(file: string, link: string): Promise<string | null> {
  if (!hasFile(file)) await ensureFile(file);
  const base = path.join(store(), nameOf(file));
  let at = places.get(file);
  if (!at) {
    at = JSON.parse(readFileSync(`${base}.idx`, "utf8")) as Places;
    if (places.size > 6) places.clear();
    places.set(file, at);
  }
  const found = at[link];
  if (!found) return null;
  const handle = await open(`${base}.bin`, "r");
  try {
    const buffer = Buffer.alloc(found[1]);
    await handle.read(buffer, 0, found[1], found[0]);
    return gunzipSync(buffer).toString("utf8");
  } finally {
    await handle.close();
  }
}

export function libraryBytes(): number {
  return readdirSync(store()).reduce(
    (sum, name) => sum + statSync(path.join(store(), name)).size,
    0,
  );
}

// ── cleaning ───────────────────────────────────────────────────────────────
/** A page of the wiki as an article: what folds stays foldable, the class bar becomes a small table, black bars stay black. */
export function cleanScp(
  raw: string,
  url: string,
  kind: ScpKind = "scp",
): Cleaned & { blurb: string } {
  const doc = parse(raw);
  const root = doc.querySelector("#page-content") ?? doc.body;
  const el = (tag: string, ...kids: (Node | string)[]) => {
    const e = doc.createElement(tag);
    e.append(...kids);
    return e;
  };
  for (const e of root.querySelectorAll(
    ".page-rate-widget-box, .rate-box-with-credit-button, .creditRate, .heritage-rating-module, .footer-wikiwalk-nav, .modalcontainer, .avatarhover, .info-container, #u-author_block, .authorlink-wrapper, .collapsible-block-unfolded-link, .code .hl-main > .hl-start, .licensebox, .u-faq, .earthworm, .danke",
  ))
    e.remove();
  // Folded blocks: the innermost first, so that nested ones survive the move.
  for (const c of [...root.querySelectorAll(".collapsible-block")].reverse()) {
    const label =
      squash(c.querySelector(".collapsible-block-folded")?.textContent).replace(/^\+\s*/, "") ||
      "Show more";
    const content = c.querySelector(".collapsible-block-content");
    c.replaceWith(el("details", el("summary", label), ...(content ? [...content.childNodes] : [])));
  }
  for (const n of [...root.querySelectorAll(".yui-navset")].reverse()) {
    const names = [...n.querySelectorAll(".yui-nav li")].map((l) => squash(l.textContent));
    const panes = [...(n.querySelector(".yui-content")?.children ?? [])];
    n.replaceWith(
      el(
        "div",
        ...panes.map((p, i) =>
          el("details", el("summary", names[i] || `Part ${i + 1}`), ...p.childNodes),
        ),
      ),
    );
  }
  for (const bar of root.querySelectorAll(".anom-bar-container")) {
    const rows: [string, string][] = [];
    const add = (name: string | null | undefined, value: string | null | undefined) => {
      const [k, v] = [
        squash(name).replace(/:$/, ""),
        squash(value).replace(/^(level)\s*(\d)/i, "$1 $2"),
      ];
      if (k && v && !/^(none|\{\$.*\})$/i.test(v)) rows.push([k, v]);
    };
    add("Clearance", bar.querySelector(".top-right-box .level")?.textContent);
    for (const t of bar.querySelectorAll(".class-text"))
      add(t.parentElement?.querySelector(".class-category")?.textContent, t.textContent);
    if (rows.length)
      bar.replaceWith(
        el("table", el("tbody", ...rows.map(([k, v]) => el("tr", el("th", k), el("td", v))))),
      );
    else bar.remove();
  }
  for (const a of root.querySelectorAll("sup.footnoteref a"))
    a.setAttribute("href", `#footnote-${squash(a.textContent)}`);
  for (const a of root.querySelectorAll(".footnote-footer > a"))
    a.setAttribute("href", `#footnoteref-${squash(a.textContent)}`);
  for (const t of root.querySelectorAll(".footnotes-footer > .title"))
    t.replaceWith(el("h3", "Footnotes"));
  for (const b of root.querySelectorAll(".scp-image-block")) {
    const [caption, img] = [b.querySelector(".scp-image-caption"), b.querySelector("img")];
    if (img)
      b.replaceWith(
        el("figure", img, ...(caption ? [el("figcaption", ...caption.childNodes)] : [])),
      );
  }
  for (const e of root.querySelectorAll("[style]"))
    if (/display:\s*none/i.test(e.getAttribute("style") ?? "")) e.remove();

  const paragraphs = () => [...root.querySelectorAll("p")];
  if (kind === "scp") {
    // What a page opens with, its number and class, is said above the text already.
    for (const p of paragraphs().slice(0, 4)) {
      const t = squash(p.textContent);
      if (/^(item\s*#|object class)\s*:?/i.test(t) && t.length < 90) p.remove();
    }
    // The containment procedures go in a box of their own, open.
    const start = paragraphs().find((p) =>
      /^special containment procedures?\s*:?/i.test(squash(p.textContent)),
    );
    if (start?.parentElement) {
      const box = el("details", el("summary", "Special containment procedures"));
      box.setAttribute("open", "");
      start.before(box);
      const strong = start.querySelector("strong, b");
      if (strong && /^special containment/i.test(squash(strong.textContent))) strong.remove();
      let node: ChildNode | null = start;
      for (let n = 0; node && n < 40; n++) {
        const next: ChildNode | null = node.nextSibling;
        const t = squash(node.textContent);
        if (
          n > 0 &&
          (/^(description|addend|discovery|history|appendix|note|incident|summary|overview)\b/i.test(
            t,
          ) ||
            (node.nodeType === 1 && /^(DETAILS|H\d|HR|TABLE)$/i.test((node as Element).tagName)))
        )
          break;
        box.append(node);
        node = next;
      }
      if (!squash(start.textContent).replace(/^:/, "")) start.remove();
      else start.innerHTML = start.innerHTML.replace(/^\s*:?\s*/, "");
    }
  }
  const texts = paragraphs()
    .map((p) => squash(p.textContent))
    .filter((t) => t.length > 50);
  const opening =
    texts.find((t) => /^description\b/i.test(t)) ??
    texts.find((t) => !/^(item|object class|special containment|cite|by |rating)/i.test(t)) ??
    texts[0] ??
    "";
  return { ...clean(root, url), blurb: clip(opening.replace(/^description\s*:?\s*/i, ""), 90) };
}

const LABELS: Record<ScpKind, (row: { author: string | null; class: string | null }) => string> = {
  scp: (r) => (r.class ? `SCP page, ${r.class}` : "SCP page"),
  tale: (r) => (r.author ? `SCP tale by ${r.author}` : "SCP tale"),
  group: (r) => (r.author ? `SCP group piece by ${r.author}` : "SCP group piece"),
};

export async function fetchScp(
  entry: Pick<CatalogueRow, "key" | "kind" | "title" | "author" | "class" | "url" | "file">,
): Promise<Made> {
  const link = entry.key.slice("scp:".length);
  const raw = entry.file ? await rawOf(entry.file, link) : null;
  if (!raw) throw new RemoteError("The SCP data has no text for that page.", 404);
  const kind = entry.kind as ScpKind;
  const { blurb, ...cleaned } = cleanScp(raw, entry.url, kind);
  if (cleaned.words < 60) throw new RemoteError("That page has almost no text.", 404);
  return {
    key: entry.key,
    kind,
    title: entry.title,
    label: LABELS[kind](entry),
    author: entry.author,
    class: entry.class,
    blurb: kind === "scp" ? blurb : "",
    minutes: minutesOf(cleaned.words),
    url: entry.url,
    credit: `${entry.author ? `By ${entry.author}, ` : ""}SCP Wiki, CC BY-SA 3.0`,
    art: artOf(kind, link),
    published_at: null,
    html: cleaned.html,
    pictures: cleaned.pictures,
  };
}
