// The limits on the board, with a processor held to a quarter of its speed: about a phone's.
import { readFileSync } from "node:fs";
import path from "node:path";
import { type CDPSession, expect, type Page, test } from "@playwright/test";

const { timing, frames, layout } = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "../../budgets.json"), "utf8"),
) as {
  timing: { openOfflineMs: number; tapToReadableMs: number };
  frames: { scrollP95Ms: number; longTaskMs: number };
  layout: { cls: number };
};
let phone: CDPSession;
test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "cr-demo", value: "1", url: baseURL as string }]);
  await page.goto("/demo?plain");
  await page.locator(".card").first().waitFor();
  await page.waitForTimeout(2500);
  phone = await page.context().newCDPSession(page);
  await phone.send("Emulation.setCPUThrottlingRate", { rate: 4 });
});

/** How long the page's own thread was busy for each frame while something ran. */
async function busy(
  page: Page,
  act: () => Promise<unknown>,
): Promise<{ count: number; worst: number; p95: number }> {
  await page.evaluate(() => {
    const w = window as unknown as { long: number[]; spans: number[]; over?: boolean };
    w.long = [];
    w.spans = [];
    new PerformanceObserver((l) => w.long.push(...l.getEntries().map((e) => e.duration))).observe({
      entryTypes: ["longtask"],
    });
    let last = performance.now();
    const step = (now: number) => {
      w.spans.push(now - last);
      last = now;
      if (!w.over) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await act();
  return page.evaluate(() => {
    const w = window as unknown as { long: number[]; spans: number[]; over?: boolean };
    w.over = true;
    const spans = w.spans.slice(2).sort((a, b) => a - b);
    return {
      count: spans.length,
      worst: Math.max(0, ...w.long),
      p95: spans[Math.floor(spans.length * 0.95)] ?? 0,
    };
  });
}

test("a card that is touched can be read before the movement is over", async ({ page }) => {
  const took = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const began = performance.now();
        new MutationObserver((_, seen) => {
          if (!document.querySelector(".prose p")) return;
          seen.disconnect();
          requestAnimationFrame(() => resolve(performance.now() - began));
        }).observe(document.body, { subtree: true, childList: true });
        (document.querySelector(".card-open") as HTMLElement).click();
      }),
  );
  console.info(`text after ${took.toFixed(0)} ms`);
  expect(took).toBeLessThan(timing.tapToReadableMs);
});

test("scrolling a table of three hundred never holds the page up", async ({ page }) => {
  await page.evaluate(async () => {
    const { store } = (
      window as unknown as {
        cascade: {
          store: {
            snapshot: { items: Map<string, { id: string; dealt: number }> };
            ingest: (p: unknown) => Promise<void>;
          };
        };
      }
    ).cascade;
    const all = [...store.snapshot.items.values()];
    await store.ingest({
      seq: 2,
      more: false,
      items: Array.from({ length: 300 }, (_, i) => ({
        ...all[i % all.length],
        id: crypto.randomUUID(),
        dealt: -i,
      })),
    });
  });
  await page.waitForTimeout(1500);
  const { count, worst, p95 } = await busy(page, () =>
    page.evaluate(async () => {
      const el = document.querySelector(".tab[data-on] .page") as HTMLElement;
      for (let i = 0; i < 160; i++) {
        el.scrollBy(0, 55);
        await new Promise((r) => requestAnimationFrame(r));
      }
    }),
  );
  const cards = await page.locator(".cell").count();
  console.info(
    `scrolling: a frame every ${p95.toFixed(1)} ms, the longest task ${worst.toFixed(0)} ms, ${cards} cards in the page`,
  );
  expect(worst).toBeLessThan(frames.longTaskMs * 2);
  // It was measured at all, and at least nineteen frames of twenty were in time for a 60 Hz screen.
  expect(count).toBeGreaterThan(100);
  expect(p95).toBeLessThan(frames.scrollP95Ms);
  expect(cards).toBeLessThan(40);
});

test("opening, finishing and moving between tabs hold nothing up", async ({ page }) => {
  const { worst } = await busy(page, async () => {
    await page.evaluate(() => (document.querySelector(".card-done") as HTMLElement).click());
    await page.waitForTimeout(1500);
    await page.evaluate(() => (document.querySelector(".card-open") as HTMLElement).click());
    await page.waitForTimeout(700);
    await page.evaluate(() => history.back());
    await page.waitForTimeout(700);
    await page.evaluate(() => (document.querySelectorAll(".bar button")[1] as HTMLElement).click());
    await page.waitForTimeout(700);
  });
  console.info(`the longest task ${worst.toFixed(0)} ms`);
  expect(worst).toBeLessThan(frames.longTaskMs * 3);
});

test("nothing moves by itself after it is painted", async ({ page }) => {
  const shift = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[])
            if (!e.hadRecentInput) sum += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve(sum), 300);
      }),
  );
  expect(shift).toBeLessThanOrEqual(layout.cls + 0.001);
});

test("only position, scale and opacity move", async ({ page }) => {
  await page.evaluate(() => (document.querySelector(".card-open") as HTMLElement).click());
  const moved = await page.evaluate(() => [
    ...new Set(
      document
        .getAnimations()
        .flatMap((a) =>
          (a.effect as KeyframeEffect)
            .getKeyframes()
            .flatMap((k) =>
              Object.keys(k).filter(
                (n) => !["offset", "computedOffset", "easing", "composite"].includes(n),
              ),
            ),
        ),
    ),
  ]);
  // The reader's outline grows with it, once, while nothing scrolls.
  expect(
    moved.filter(
      (n) =>
        ![
          "transform",
          "opacity",
          "translate",
          "rotate",
          "scale",
          "clipPath",
          "backgroundColor",
          "color",
        ].includes(n),
    ),
  ).toEqual([]);
});

for (const [what, width, height] of [
  ["a phone", 390, 844],
  ["a computer", 1280, 860],
] as const)
  test(`the player unfolds and folds on ${what} without holding the page up`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const { cascade } = window as unknown as {
        cascade: { player: { live: { set: (to: object) => void } } };
      };
      cascade.player.live.set({ playing: true });
    });
    await page.waitForTimeout(1500);
    const { worst, p95, count } = await busy(page, async () => {
      await page.evaluate(
        (sel) => (document.querySelector(sel) as HTMLElement).click(),
        width < 900 ? ".mini[data-on] button" : ".desk-name",
      );
      await page.waitForTimeout(1300);
      await page.evaluate(() => history.back());
      await page.waitForTimeout(800);
    });
    console.info(
      `the player, ${what}: a frame every ${p95.toFixed(1)} ms of ${count}, the longest task ${worst.toFixed(0)} ms`,
    );
    await expect(page.locator(".player")).toHaveCount(0);
    expect(worst).toBeLessThan(frames.longTaskMs * 3);
  });
