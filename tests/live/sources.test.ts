// The real sites, asked as the app asks them, once each. When one of these fails, a source has
// changed its shape, and the app will be saying so on its Sources page. A site that is away, or
// turns away the machine that asks (CI's are in a data centre), has shown nothing of its shape:
// that one is skipped, and says why. From where Cascade runs, `pnpm test:server` asks.
import { fetchArchive, fetchEpisode } from "@web/lib/server/sources/episodes";
import { findFeed } from "@web/lib/server/sources/feed";
import { ensureFile, fetchIndex, fetchScp } from "@web/lib/server/sources/scp";
import { fetchWiki, unusual } from "@web/lib/server/sources/wiki";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { RemoteError } from "@web/lib/server/net";
import { beforeAll, describe, expect, it as always } from "vitest";

beforeAll(() => {
  process.env.CASCADE_DATA_DIR = mkdtempSync(path.join(tmpdir(), "cascade-live-"));
});

const it = (name: string, look: () => Promise<void>) =>
  always(name, async ({ skip }) => {
    try {
      await look();
    } catch (error) {
      if (saysNothing(error)) skip((error as Error).message);
      throw error;
    }
  });
/** Refused, asked too often, in trouble or not there. A page that is gone (404) is a change. */
const saysNothing = (error: unknown) =>
  error instanceof RemoteError &&
  (error.status === 403 ||
    error.status === 429 ||
    error.status >= 500 ||
    /took too long to answer|could not be reached/.test(error.message));

describe("Wikipedia", () => {
  it("lists its unusual articles, and gives one", async () => {
    expect((await unusual()).length).toBeGreaterThan(1000);
    const made = await fetchWiki({ key: "wiki:Blood Falls", title: "Blood Falls" });
    expect(made.minutes).toBeGreaterThan(1);
    expect(made.blurb).toMatch(/Blood Falls/);
    expect(made.html).toContain("<p>");
  });
});

describe("the SCP data", () => {
  it("lists pages with their class, and gives the text of one", async () => {
    const rows = await fetchIndex("scp");
    expect(rows.length).toBeGreaterThan(8000);
    const tales = await fetchIndex("tale");
    expect(tales.filter((r) => /SCP Foundation$/.test(r.title)).length).toBeLessThan(5);
    const page = rows.find((r) => r.title === "SCP-055") ?? rows[0]!;
    expect(rows.filter((r) => r.class).length).toBeGreaterThan(rows.length * 0.8);
    await ensureFile(page.file!);
    const made = await fetchScp(page);
    expect(made.html).toContain("Special containment procedures");
    expect(made.credit).toContain("CC BY-SA 3.0");
  });
  it("lists tales with their authors, and the series of many", async () => {
    const rows = await fetchIndex("tale");
    expect(rows.length).toBeGreaterThan(5000);
    expect(rows.filter((r) => r.author).length).toBeGreaterThan(rows.length * 0.8);
    const inSeries = rows.filter((r) => r.list).length;
    console.info(
      `${inSeries} of ${rows.length} tales are in a series, ${rows.filter((r) => r.written_at).length} say when they were written`,
    );
    expect(inSeries).toBeGreaterThan(100);
  });
});

describe("This American Life", () => {
  it("has what was aired last on the front page of its archive", async () => {
    const [front, year] = [await fetchArchive(null), await fetchArchive(new Date().getFullYear())];
    const newest = (l: { number: number }[]) => Math.max(...l.map((e) => e.number));
    expect(newest(front)).toBeGreaterThanOrEqual(newest(year));
    expect(front.find((e) => e.number === newest(front))?.aired).toMatch(/^\d{4}-/);
  });
  it("lists a year, and gives an episode's parts and its download", async () => {
    const year = await fetchArchive(2015);
    expect(year.length).toBeGreaterThan(20);
    const one = year.find((e) => e.number === 550)!;
    expect(one).toMatchObject({ title: "Three Miles", aired: "2015-03-13" });
    const page = await fetchEpisode(one.url);
    expect(page.acts.length).toBeGreaterThan(1);
    expect(page.audio[0]).toMatch(/\.mp3/);
  });
});

it("a website's feed is found from its address", async () => {
  expect((await findFeed("https://waitbutwhy.com")).posts.length).toBeGreaterThan(0);
});
