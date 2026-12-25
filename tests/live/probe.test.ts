import { get } from "@web/lib/server/net";
import { parsePage } from "@web/lib/server/clean";
import { parseArchive } from "@web/lib/server/sources/episodes";
import { it } from "vitest";
it("probe", async () => {
  for (const q of ["", "?year=2026", "?year=2001", "?year=2000", "?year=1995"]) {
    try {
      const page = await get(`https://www.thisamericanlife.org/archive${q}`, { pause: 4000, timeout: 40_000 });
      const doc = parsePage(page.text());
      const list = parseArchive(page.text());
      console.info("PROBE", q, list.length, list.slice(0, 6).map((e) => `${e.number} ${e.aired} ${e.title}`), list.slice(-2).map((e) => e.number));
      console.info("PROBE articles", doc.querySelectorAll("article").length, "next", [...doc.querySelectorAll("a[href*=page]")].map((a) => a.getAttribute("href")).slice(0, 5));
      for (const n of ["904", "903", "189"]) {
        const a = [...doc.querySelectorAll("a[href]")].find((x) => x.getAttribute("href")!.startsWith(`/${n}/`));
        if (a && (q === "" || q.includes("2026"))) console.info("PROBE", n, a.parentElement?.parentElement?.parentElement?.parentElement?.outerHTML.replace(/\s+/g, " ").slice(0, 1800));
      }
    } catch (e) { console.info("PROBE", q, "ERR", String(e)); }
  }
}, 120000);
