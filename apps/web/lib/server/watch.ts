// What passes between this server and Supabase, and what the server does by itself: counted for
// Connection. Numbers only, in memory, from the start of the server. It hangs on `globalThis`
// because the jobs and the routes are separate bundles, each with modules of its own.
import { asked, NO_ANSWER } from "./asked";

interface Passed {
  at: number;
  ms: number;
  ok: boolean;
}
export type JobName = "feeds" | "library" | "tidy";
interface Watch {
  since: number;
  requests: number;
  failed: number;
  sent: number;
  received: number;
  /** The last ones, oldest first. */
  recent: Passed[];
  /** The last thing that went wrong, and when one after it went well. */
  trouble: { at: number; message: string; over: number | null } | null;
  jobs: Partial<Record<JobName, { at: number; next: number; ok: boolean }>>;
  /** When each session last heard everything there was. */
  synced: Map<string, number>;
}
declare global {
  var __cascadeWatch: Watch | undefined;
}
export const watch: Watch = (globalThis.__cascadeWatch ??= {
  since: Date.now(),
  requests: 0,
  failed: 0,
  sent: 0,
  received: 0,
  recent: [],
  trouble: null,
  jobs: {},
  synced: new Map(),
});
const RECENT = 40;

function passed(began: number, ok: boolean, message = ""): void {
  const at = Date.now();
  watch.recent.push({ at, ms: Math.round(performance.now() - began), ok });
  if (watch.recent.length > RECENT) watch.recent.shift();
  if (!ok) {
    watch.failed++;
    watch.trouble = { at, message, over: null };
  } else if (watch.trouble && !watch.trouble.over) watch.trouble = { ...watch.trouble, over: at };
}

/**
 * `fetch` for the clients of Supabase. An answer that says no is an answer; one that says it is unwell is not,
 * nor is one that something else gave in its place (`asked`).
 */
export const watched: typeof fetch = async (input, init) => {
  const began = performance.now();
  watch.requests++;
  if (typeof init?.body === "string") watch.sent += init.body.length;
  let response: Response;
  try {
    response = await asked(input, init);
  } catch (error) {
    const slow = error instanceof Error && /abort|timeout/i.test(error.name);
    passed(began, false, slow ? "Supabase did not answer in time" : "Supabase was not reached");
    throw error;
  }
  const ok = response.status < 500 && response.status !== NO_ANSWER;
  passed(began, ok, ok ? "" : `Supabase answered ${response.status}`);
  watch.received += Number(response.headers.get("content-length")) || 0;
  return response;
};

/** A job that ran, and when it runs again. */
export function ran(name: JobName, every: number, ok: boolean): void {
  const at = Date.now();
  watch.jobs[name] = { at, next: at + every, ok };
}

/** A device has just been told of everything that changed. */
export function synced(session: string | null): void {
  if (!session) return;
  watch.synced.set(session, Date.now());
  if (watch.synced.size > 100) watch.synced.delete(watch.synced.keys().next().value as string);
}
