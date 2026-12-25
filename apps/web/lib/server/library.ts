// The library: the catalogue of everything that could be dealt, rebuilt every week, and the
// reserve of things that are fetched, cleaned and ready, so that Browse never waits for a
// website. Filled for the first time while setup shows its layers of paper.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { LibraryState, Source } from "@cascade/shared/api";
import { requireConfig } from "./config";
import { check, keep, make, ready } from "./items";
import { pool, RemoteError } from "./net";
import { dataPath } from "./paths";
import { fetchArchive, FIRST_YEAR } from "./sources/episodes";
import { ensureFile, fetchIndex, hasFile } from "./sources/scp";
import { best, type CatalogueRow, unusual } from "./sources/wiki";
import { adminClient } from "./supabase";

type StepId = LibraryState["steps"][number]["id"];
type Step = LibraryState["steps"][number];

const WEEK = 7 * 864e5;
/** How many of each are kept ready. */
const RESERVE = { wiki: 24, scp: 16, tale: 14, group: 4 } as const;
type Refilled = keyof typeof RESERVE;

// ── when each part was last rebuilt ────────────────────────────────────────
type Marks = Partial<Record<string, number>>;
const marksFile = () => dataPath("library.json");
export function marks(): Marks {
  try {
    return existsSync(marksFile()) ? (JSON.parse(readFileSync(marksFile(), "utf8")) as Marks) : {};
  } catch {
    return {};
  }
}
const mark = (name: string) =>
  writeFileSync(marksFile(), JSON.stringify({ ...marks(), [name]: Date.now() }));
const due = (name: string, every: number) => Date.now() - (marks()[name] ?? 0) > every;

// ── how far it is, for setup's page ────────────────────────────────────────
const steps = new Map<StepId, Step>();
const say = (id: StepId, change: Partial<Step>) =>
  steps.set(id, {
    ...(steps.get(id) ?? { id, state: "waiting", count: 0, message: null }),
    ...change,
  });
let filling: Promise<void> | null = null;

export async function libraryState(): Promise<LibraryState> {
  const waiting = await ready();
  const list = [...steps.values()];
  return {
    steps: list,
    ready: waiting.length,
    done: !filling && list.every((s) => s.state === "done" || s.state === "failed"),
  };
}

// ── the catalogue ──────────────────────────────────────────────────────────
async function store(rows: CatalogueRow[]): Promise<void> {
  const at = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await adminClient()
      .from("cr_catalogue")
      .upsert(
        rows.slice(i, i + 1000).map((r) => ({ ...r, updated_at: at })),
        { onConflict: "key" },
      );
    if (error) throw new Error(error.message);
  }
}
/** Takes out what its source no longer lists. */
async function sweep(kinds: string[], lists: string[] | null, before: string): Promise<void> {
  let query = adminClient()
    .from("cr_catalogue")
    .delete()
    .in("kind", kinds)
    .lt("updated_at", before);
  if (lists) query = query.in("list", lists);
  await query;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Rebuilds one part of the catalogue if a week has passed. */
async function rebuild(name: string, work: () => Promise<number>): Promise<number | null> {
  if (!due(name, WEEK)) return null;
  const n = await work();
  if (n > 0) mark(name);
  return n;
}

const parts = {
  unusual: () =>
    rebuild("unusual", async () => {
      const began = new Date().toISOString();
      const rows = await unusual();
      if (rows.length < 100)
        throw new Error("Wikipedia’s list of unusual articles came back nearly empty.");
      await store(rows);
      await sweep(["wiki"], ["unusual"], began);
      return rows.length;
    }),
  best: () =>
    rebuild("best", async () => {
      const began = new Date().toISOString();
      let sofar = 0;
      const n = await best(async (rows) => {
        // An unusual article that is also a good one stays an unusual one.
        const { data } = await adminClient()
          .from("cr_catalogue")
          .select("key")
          .eq("list", "unusual")
          .in("key", rows.map((r) => r.key).slice(0, 100));
        const taken = new Set((data ?? []).map((d) => d.key as string));
        await store(rows.filter((r) => !taken.has(r.key)));
        say("wiki", { count: (sofar += rows.length) });
      });
      await sweep(["wiki"], ["featured", "good"], began);
      return n;
    }),
  scp: (kind: "scp" | "tale" | "group") =>
    rebuild(kind, async () => {
      const began = new Date().toISOString();
      const rows = await fetchIndex(kind);
      await store(rows);
      if (rows.length > 50) await sweep([kind], null, began);
      return rows.length;
    }),
  /** Every year the first time; after that only what is new. */
  episodes: async (): Promise<number | null> => {
    const thisYear = new Date().getUTCFullYear();
    const have = marks();
    const missing = Array.from(
      { length: thisYear - FIRST_YEAR },
      (_, i) => thisYear - 1 - i,
    ).filter((year) => !have[`year-${year}`] && have["archive"] === undefined);
    const fresh = due("episodes", 6 * 36e5);
    if (!fresh && !missing.length) return null;
    let count = 0;
    let missed = 0;
    // The front page has what was aired last, which is not on its year's page yet. The show's site
    // answers only so many questions: each one that has its answer is not asked again.
    for (const year of [...(fresh ? [null, thisYear] : []), ...missing]) {
      try {
        const rows = await fetchArchive(year);
        await storeEpisodes(rows);
        count += rows.length;
        if (rows.length && year !== null) mark(`year-${year}`);
        if (rows.length && year === thisYear) mark("episodes");
        say("episodes", { count });
      } catch (error) {
        // One year that did not answer does not lose the others; it is asked for again next time.
        // One that asks for fewer questions is left alone until then.
        if (++missed > 3 || (error instanceof RemoteError && error.status === 429)) throw error;
      }
    }
    return count;
  },
};

/** One that is aired again is listed on that day; it is known by the day it was heard first. */
async function storeEpisodes(rows: Awaited<ReturnType<typeof fetchArchive>>): Promise<void> {
  if (!rows.length) return;
  const user_id = requireConfig().ownerUserId;
  const table = () => adminClient().from("cr_episodes");
  const known = check(
    await table()
      .select("number, aired")
      .eq("user_id", user_id)
      .in(
        "number",
        rows.map((r) => r.number),
      ),
    "read the episodes",
  ) as { number: number; aired: string | null }[];
  const first = new Map(known.map((k) => [k.number, k.aired]));
  const { error } = await table().upsert(
    rows.map((r) => {
      const was = first.get(r.number);
      return { ...r, aired: was && (!r.aired || was < r.aired) ? was : r.aired, user_id };
    }),
    { onConflict: "user_id,number" },
  );
  if (error) throw new Error(error.message);
}

// ── the reserve ────────────────────────────────────────────────────────────
async function sources(): Promise<Source[]> {
  return check(
    await adminClient().from("cr_sources").select("*").eq("user_id", requireConfig().ownerUserId),
    "read the sources",
  ) as Source[];
}

const pick = async (kind: Refilled, list: string | null, file: string | null, lim: number) =>
  check(
    await adminClient().rpc("cr_pick", {
      owner: requireConfig().ownerUserId,
      of_kind: kind,
      of_list: list,
      of_file: file,
      lim,
    }),
    "choose from the catalogue",
  ) as CatalogueRow[];

const shuffled = <T>(list: T[]): T[] =>
  list
    .map((x) => [Math.random(), x] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, x]) => x);

async function choose(
  kind: Refilled,
  want: number,
  from: Source[],
): Promise<{ entry: CatalogueRow; source_id: string | null }[]> {
  const source = (k: Source["kind"]) => from.find((s) => s.kind === k && s.enabled && !s.removed);
  if (kind === "wiki") {
    const [odd, fine] = [source("wiki-unusual"), source("wiki-best")];
    const half = odd && fine ? Math.ceil(want / 2) : want;
    const chosen: { entry: CatalogueRow; source_id: string | null }[] = [];
    if (odd)
      for (const entry of await pick("wiki", "unusual", null, half))
        chosen.push({ entry, source_id: odd.id });
    if (fine)
      for (const list of ["featured", "good"])
        for (const entry of await pick("wiki", list, null, Math.ceil(half / 2)))
          chosen.push({ entry, source_id: fine.id });
    return shuffled(chosen);
  }
  const of = source(kind === "scp" ? "scp-page" : kind === "tale" ? "scp-tale" : "scp-group");
  if (!of) return [];
  // The texts come in files of 30 MB. A few that are here already are used, and one new one a
  // day, so that what is dealt comes from the whole library without fetching all of it at once.
  const seen = [
    ...new Set(
      (await pick(kind, null, null, 200)).map((e) => e.file).filter((f): f is string => !!f),
    ),
  ];
  const here = shuffled(seen.filter(hasFile)).slice(0, 4);
  const away = seen.filter((f) => !hasFile(f));
  const fetchOne = away.length > 0 && (here.length < 2 || due(`file-${kind}`, 864e5));
  const files = fetchOne ? [away[0] as string, ...here] : here;
  const chosen: { entry: CatalogueRow; source_id: string | null }[] = [];
  for (const file of files) {
    await ensureFile(file);
    if (fetchOne && file === files[0]) mark(`file-${kind}`);
    for (const entry of await pick(kind, null, file, Math.ceil(want / files.length)))
      chosen.push({ entry, source_id: of.id });
  }
  return shuffled(chosen);
}

/** Fetches more of whatever is running low. Gives how many were made ready. */
async function refill(onEach?: () => void): Promise<number> {
  const [waiting, from] = await Promise.all([ready(), sources()]);
  let made = 0;
  for (const kind of Object.keys(RESERVE) as Refilled[]) {
    const have = waiting.filter((r) => r.kind === kind).length;
    if (have >= RESERVE[kind] * 0.6) continue;
    let failures = 0;
    try {
      // A few more than wanted: some turn out to be too short.
      const chosen = await choose(kind, RESERVE[kind] - have + 3, from);
      await pool(chosen, kind === "wiki" ? 2 : 1, async ({ entry, source_id }) => {
        if (failures > 4) return;
        try {
          await keep({ ...(await make(entry)), source_id });
          made++;
          onEach?.();
        } catch (error) {
          failures++;
          console.warn(`[library] ${entry.title}: ${messageOf(error)}`);
        }
      });
      await note(kind, from, failures > 4 ? "It is not answering just now." : null);
    } catch (error) {
      await note(kind, from, messageOf(error));
    }
  }
  return made;
}

/** Writes on a built-in source's row when it was last asked, and what went wrong. */
async function note(kind: Refilled, from: Source[], last_error: string | null): Promise<void> {
  const kinds =
    kind === "wiki"
      ? ["wiki-unusual", "wiki-best"]
      : [kind === "scp" ? "scp-page" : kind === "tale" ? "scp-tale" : "scp-group"];
  const ids = from.filter((s) => kinds.includes(s.kind) && s.enabled).map((s) => s.id);
  if (ids.length)
    await adminClient()
      .from("cr_sources")
      .update({ last_checked_at: new Date().toISOString(), last_error })
      .in("id", ids);
}

let refilling: Promise<number> | null = null;
/** Refills in the background; asked twice, it runs once. */
export function refillSoon(): Promise<number> {
  refilling ??= refill()
    .catch((error) => {
      console.error("[library] could not refill:", messageOf(error));
      return 0;
    })
    .finally(() => {
      refilling = null;
    });
  return refilling;
}

/** Brings the catalogue up to date, then the reserve. Setup starts it; after that the hourly job does. */
export function fill(): Promise<void> {
  filling ??= (async () => {
    const from = await sources();
    const on = (k: Source["kind"]) => from.some((s) => s.kind === k && s.enabled && !s.removed);
    const step = async (id: StepId, work: () => Promise<number | null>) => {
      say(id, { state: "working", message: null });
      try {
        const n = await work();
        say(id, { state: "done", ...(n === null ? {} : { count: n }) });
      } catch (error) {
        console.warn(`[library] ${id}: ${messageOf(error)}`);
        say(id, { state: "failed", message: messageOf(error) });
      }
    };
    // The quick things first, so that there is something to read within a minute; the long
    // lists (45,000 good articles, thirty years of episodes) after it.
    if (on("wiki-unusual"))
      await step("wiki", async () => ((await parts.unusual()) ?? 0) + 0 || null);
    if (on("wiki-unusual")) await refillSoon();
    await Promise.all([
      (async () => {
        if (on("scp-page")) await step("scp", () => parts.scp("scp"));
        if (on("scp-tale")) await step("tale", () => parts.scp("tale"));
        if (on("scp-group")) await parts.scp("group").catch(() => null);
        await refillSoon();
      })(),
      step("episodes", parts.episodes),
    ]);
    if (on("wiki-best"))
      await step("wiki", async () => {
        const n = await parts.best();
        return n === null ? null : n;
      });
    await refillSoon();
  })()
    .catch((error) => console.error("[library] could not fill:", messageOf(error)))
    .finally(() => {
      filling = null;
    });
  return filling;
}

/** What setup shows before anything has begun. */
export function expect(ids: StepId[]): void {
  steps.clear();
  for (const id of ids) say(id, { state: "waiting" });
}
