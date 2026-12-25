// What the server does by itself, from one clock: feeds every twenty minutes, the reserve and
// the show's archive every hour, tidying once a day.
import { letGo } from "./audio";
import { getConfig } from "./config";
import { checkFeeds } from "./feeds";
import { fill } from "./library";
import { tidyPictures } from "./pictures";
import { adminClient } from "./supabase";
import { type JobName, ran } from "./watch";

const MINUTE = 60_000;

/** A text is of no use a day after its item was finished or removed: it is fetched again if it is ever opened. */
async function tidyTexts(now = Date.now()): Promise<number> {
  const config = getConfig();
  const before = new Date(now - 864e5).toISOString();
  const { data } = await adminClient()
    .from("cr_states")
    .select("item_id, cr_items!inner(cr_bodies!inner(item_id))")
    .eq("user_id", config.ownerUserId as string)
    .in("state", ["finished", "removed"])
    .eq("kept", false)
    .lt("updated_at", before)
    .limit(500);
  const ids = (data ?? []).map((d) => d.item_id as string);
  for (let i = 0; i < ids.length; i += 50)
    await adminClient()
      .from("cr_bodies")
      .delete()
      .in("item_id", ids.slice(i, i + 50));
  return ids.length;
}

async function tidy(): Promise<void> {
  letGo();
  await tidyPictures();
  await tidyTexts();
  // A device's notes are remembered for 90 days, longer than any sends one again.
  await adminClient()
    .from("cr_notes")
    .delete()
    .lt("applied_at", new Date(Date.now() - 90 * 864e5).toISOString());
}

declare global {
  var __cascadeJobs: ReturnType<typeof setInterval> | undefined;
}

export function startJobs(): void {
  if (globalThis.__cascadeJobs || process.env.CASCADE_NO_JOBS === "true") return;
  let minute = 0;
  const run = (name: JobName, every: number, work: () => Promise<unknown>) =>
    void work().then(
      () => ran(name, every * MINUTE, true),
      (error) => {
        ran(name, every * MINUTE, false);
        console.error(`[jobs] ${name}:`, error instanceof Error ? error.message : error);
      },
    );
  const tick = () => {
    const at = minute++;
    let ready = false;
    try {
      const config = getConfig();
      ready = config.configured && config.setupCompletedAt !== null;
    } catch {
      // A configuration that cannot be read: there is nothing to do for it.
    }
    if (!ready) return;
    if (at % 20 === 1) run("feeds", 20, checkFeeds);
    if (at % 60 === 2) run("library", 60, fill);
    if (at % 1440 === 5) run("tidy", 1440, tidy);
  };
  globalThis.__cascadeJobs = setInterval(tick, MINUTE);
  globalThis.__cascadeJobs.unref?.();
}
