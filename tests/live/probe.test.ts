import { get } from "@web/lib/server/net";
import { parsePage } from "@web/lib/server/clean";
import { parseArchive } from "@web/lib/server/sources/episodes";
import { it } from "vitest";
it("probe", async () => {
  const out: string[] = [];
  const page = await get(`https://www.thisamericanlife.org/archive`, { pause: 1000, timeout: 40_000 });
  const doc = parsePage(page.text());
  const list = parseArchive(page.text());
  out.push("PROBE list " + list.length + " " + list.slice(0, 8).map((e) => `${e.number} ${e.aired} ${e.title}`).join(" | "));
  for (const n of ["904", "189"])
    for (const a of [...doc.querySelectorAll("a[href]")].filter((x) => x.getAttribute("href")!.startsWith(`/${n}/`)).slice(0, 3)) {
      const up: string[] = [];
      for (let e: Element | null = a; e && up.length < 9; e = e.parentElement) up.push(e.tagName + "." + (e.getAttribute("class") ?? "").replace(/\s+/g, "."));
      out.push("PROBE up " + n + " " + up.join(" < "));
      const box = a.closest("article, li, .views-row, .node") ?? a.parentElement!;
      out.push("PROBE box " + box.outerHTML.replace(/\s+/g, " ").slice(0, 1100));
    }
  throw new Error("\n" + out.join("\n"));
}, 120000);
