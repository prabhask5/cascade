// What a site can do wrong, and what is said of it: everything goes through `net.ts`.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { download, get, RemoteError } from "@web/lib/server/net";
import { FAILURES, type Internet, startInternet } from "../support/stand-in/internet";

let net: Internet;
beforeAll(async () => {
  net = await startInternet();
  process.env.CASCADE_TEST_INTERNET = net.url;
});
afterEach(() => net.wrong.clear());
afterAll(async () => {
  delete process.env.CASCADE_TEST_INTERNET;
  await net.close();
});

const FEED = "https://slow.example/feed.xml";
const SAID: Record<(typeof FAILURES)[number], string> = {
  down: "slow.example answered 503.",
  busy: "slow.example answered 429.",
  gone: "slow.example answered 404.",
  refused: "slow.example could not be reached.",
  half: "slow.example stopped in the middle of its answer.",
  slow: "slow.example took too long to answer.",
};

describe("a site that goes wrong", () => {
  it.each(FAILURES)("%s: said in words, and well again afterwards", async (how) => {
    net.wrong.set("slow.example", how);
    const error = await get(FEED, { timeout: 400 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteError);
    expect((error as Error).message).toBe(SAID[how]);
    net.wrong.clear();
    expect((await get(FEED)).text()).toContain("Slow Signals");
  });

  it("an episode that breaks off is said to have done so, and is whole the next time", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "cascade-"));
    const to = path.join(folder, "904.mp3");
    const sound = "https://www.thisamericanlife.org/sites/default/files/audio/904/x/904.mp3";
    net.wrong.set("www.thisamericanlife.org", "half");
    const error = await download(sound, to).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteError);
    expect((error as Error).message).toBe(
      "www.thisamericanlife.org stopped in the middle of its answer.",
    );
    net.wrong.clear();
    expect((await download(sound, to)).size).toBe(2_400_044);
    rmSync(folder, { recursive: true });
  });
});
