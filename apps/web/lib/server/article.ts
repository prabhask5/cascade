import { Readability } from "@mozilla/readability";
import { clean, type Cleaned, parse, parsePage } from "./clean";
import { get } from "./net";

/** The full text of a web page, or null when it has none to take (a paywall, a video, an app). */
export async function fetchArticle(url: string): Promise<Cleaned | null> {
  try {
    const page = await get(url, {
      most: 8_000_000,
      timeout: 20_000,
      headers: { accept: "text/html,application/xhtml+xml" },
    });
    if (!/html/.test(String(page.headers["content-type"] ?? "html"))) return null;
    const article = new Readability(parsePage(page.text()), { charThreshold: 400 }).parse();
    if (!article?.content || (article.length ?? 0) < 400) return null;
    return clean(parse(article.content).body, page.url);
  } catch {
    return null;
  }
}
