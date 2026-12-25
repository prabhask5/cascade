// This American Life. The show's archive lists every episode by year; an episode's own page has
// its acts, their lengths to the minute, and the show's own download link. The link is looked
// up when an episode is asked for, never kept: it changes.
import { squash } from "@cascade/shared";
import type { Act } from "@cascade/shared/api";
import { parsePage } from "../clean";
import { get, RemoteError } from "../net";

const SITE = "https://www.thisamericanlife.org";
/** The first year of the show. */
export const FIRST_YEAR = 1995;

export interface Listed {
  number: number;
  title: string;
  aired: string | null;
  summary: string;
  url: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Sept. 25, 2026" as 2026-09-25. */
export function dateOf(text: string): string | null {
  const m = /\b([A-Z][a-z]{2,8})\.?\s+(\d{1,2}),\s+(\d{4})\b/.exec(text);
  const month = MONTHS.indexOf((m?.[1] ?? "").slice(0, 3).toLowerCase());
  return m && month >= 0
    ? `${m[3]}-${String(month + 1).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`
    : null;
}

/** The episodes a page of the archive lists. "Extras" have no number and are left out. */
export function parseArchive(html: string): Listed[] {
  const found = new Map<number, Listed>();
  for (const article of parsePage(html).querySelectorAll("article")) {
    const links = [...article.querySelectorAll("a[href]")];
    const number = Number(links.map((a) => squash(a.textContent)).find((t) => /^\d{1,4}$/.test(t)));
    const heading = article.querySelector("h2, h3");
    const href = (heading?.querySelector("a") ?? links[0])?.getAttribute("href");
    if (!number || !heading || !href) continue;
    const summary =
      [...article.querySelectorAll("p")]
        .map((p) => squash(p.textContent))
        .sort((a, b) => b.length - a.length)[0] ?? "";
    // One that was aired again is listed under its first number once.
    if (found.has(number)) continue;
    found.set(number, {
      number,
      title: squash(heading.textContent),
      aired:
        links.map((a) => dateOf(squash(a.textContent))).find((d) => d !== null) ??
        dateOf(squash(article.textContent)),
      summary,
      url: new URL(href, SITE).href,
    });
  }
  return [...found.values()];
}

/** What a year's page lists, or the front page of the archive. */
export async function fetchArchive(year: number | null): Promise<Listed[]> {
  const page = await get(`${SITE}/archive${year === null ? "" : `?year=${year}`}`, {
    pause: 4000,
    timeout: 40_000,
  });
  return parseArchive(page.text());
}

const NAMED =
  /^(prologue|epilogue|coda|interlude|act\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+))\b/i;

export interface EpisodePage {
  acts: Act[];
  minutes: number | null;
  summary: string;
  /** The show's own download links: the first is the one to take. */
  audio: string[];
}

/** An episode's page: its acts with their lengths, and where its audio is. */
export function parseEpisode(html: string, url: string): EpisodePage {
  const doc = parsePage(html);
  const main = doc.querySelector("main") ?? doc.body;
  const acts: Act[] = [];
  for (const block of main.querySelectorAll("article")) {
    // Only the innermost: the episode itself is an article round its acts.
    if (block.querySelector("article")) continue;
    const text = squash(block.textContent);
    const minutes = Number(
      /\((\d{1,3})\s*(?:minutes?|mins?)\)/i.exec(text)?.[1] ??
        /\b(\d{1,3})\s+minutes?\s*$/i.exec(text)?.[1],
    );
    const label =
      [...block.querySelectorAll("*")]
        .map((e) => squash(e.textContent))
        .find((t) => t.length < 30 && NAMED.test(t)) ??
      NAMED.exec(text)?.[1] ??
      null;
    if (!label || !minutes) continue;
    const name = NAMED.exec(label)?.[1] ?? label;
    const title = squash(block.querySelector("h2, h3")?.textContent);
    const full =
      !title || title.toLowerCase() === name.toLowerCase()
        ? name
        : NAMED.test(title)
          ? title
          : `${name}: ${title}`;
    if (!acts.some((a) => a.title === full)) acts.push({ title: full, minutes });
  }
  const audio = [...doc.querySelectorAll("a[href], audio[src], source[src]")]
    .flatMap((e) => {
      const href = e.getAttribute("href") ?? e.getAttribute("src") ?? "";
      if (!/\.(mp3|m4a)(\?|$)/i.test(href)) return [];
      return [{ href: new URL(href, url).href, download: /download/i.test(squash(e.textContent)) }];
    })
    // The plain download first; a version with words covered over after it.
    .sort((a, b) => Number(b.download) - Number(a.download))
    .map((a) => a.href);
  const total = acts.reduce((sum, a) => sum + a.minutes, 0);
  return {
    acts,
    minutes: total || null,
    summary: squash(doc.querySelector('meta[name="description"]')?.getAttribute("content")),
    audio: audio.filter((href, i) => audio.indexOf(href) === i),
  };
}

export async function fetchEpisode(url: string): Promise<EpisodePage> {
  const page = await get(url, { pause: 1500, timeout: 40_000 });
  const found = parseEpisode(page.text(), page.url);
  if (!found.audio.length && !found.acts.length)
    throw new RemoteError("The episode’s page looks different from what Cascade knows.");
  return found;
}
