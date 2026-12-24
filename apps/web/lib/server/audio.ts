// Episode audio. The server takes a file from the show's own download link once, when it is
// asked for, one at a time; devices take it from here in pieces. Deleted after two weeks.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { AudioState } from "@cascade/shared/api";
import { requireConfig } from "./config";
import { ApiError } from "./http";
import { check, remote } from "./items";
import { download, RemoteError } from "./net";
import { dataPath } from "./paths";
import { type EpisodePage, fetchEpisode } from "./sources/episodes";
import { adminClient } from "./supabase";

const KEEP = 14 * 864e5;
const folder = () => {
  const dir = dataPath("episodes");
  mkdirSync(dir, { recursive: true });
  return dir;
};
const fileOf = (number: number) => path.join(folder(), `${number}.audio`);
const aboutOf = (number: number) => path.join(folder(), `${number}.json`);

interface Row {
  number: number;
  url: string;
  acts: unknown[];
  read_at: string | null;
}
async function row(number: number): Promise<Row> {
  const { data, error } = await adminClient()
    .from("cr_episodes")
    .select("number, url, acts, read_at")
    .eq("user_id", requireConfig().ownerUserId)
    .eq("number", number)
    .maybeSingle();
  if (error) throw new ApiError("upstream_error", error.message);
  if (!data) throw new ApiError("not_found", "There is no such episode.");
  return data as Row;
}

/** Reads an episode's page and keeps its acts. */
async function readEpisode(number: number): Promise<EpisodePage> {
  const { url } = await row(number);
  const page = await fetchEpisode(url).catch(remote);
  check(
    await adminClient()
      .from("cr_episodes")
      .update({
        acts: page.acts,
        ...(page.minutes ? { minutes: page.minutes } : {}),
        read_at: new Date().toISOString(),
      })
      .eq("user_id", requireConfig().ownerUserId)
      .eq("number", number)
      .select("number"),
    "keep the acts",
  );
  return page;
}
/** Its acts, read from the page if they never were. */
export async function ensureActs(number: number): Promise<void> {
  const { read_at } = await row(number);
  if (!read_at) await readEpisode(number);
}

const working = new Map<number, AudioState>();
let line: Promise<unknown> = Promise.resolve();

export function audioState(number: number): AudioState {
  if (existsSync(fileOf(number)) && existsSync(aboutOf(number))) {
    const { type } = JSON.parse(readFileSync(aboutOf(number), "utf8")) as { type: string };
    const { size } = statSync(fileOf(number));
    return { state: "ready", have: size, size, type, message: null };
  }
  return working.get(number) ?? { state: "none", have: 0, size: null, type: null, message: null };
}

/** Starts getting an episode, unless it is here or on its way. */
export async function fetchAudio(number: number): Promise<AudioState> {
  const now = audioState(number);
  if (now.state === "ready" || now.state === "fetching") return now;
  await row(number);
  const say = (change: Partial<AudioState>) =>
    working.set(number, {
      ...(working.get(number) ?? {
        have: 0,
        size: null,
        type: null,
        message: null,
        state: "fetching",
      }),
      ...change,
    } as AudioState);
  working.delete(number);
  say({ state: "fetching" });
  // One episode at a time from their site, whoever asks.
  line = line.then(async () => {
    const part = `${fileOf(number)}.part`;
    try {
      const page = await readEpisode(number);
      if (!page.audio.length)
        throw new RemoteError("The show offers no download for this episode.");
      let failure: unknown;
      for (const address of page.audio) {
        try {
          const got = await download(address, part, {
            onProgress: (have, size) => say({ have, size }),
          });
          if (got.size < 500_000) throw new RemoteError("What came back is not an episode.");
          const type = /^audio\//.test(got.type)
            ? got.type
            : /\.m4a/i.test(address)
              ? "audio/mp4"
              : "audio/mpeg";
          writeFileSync(
            aboutOf(number),
            JSON.stringify({ type, fetched_at: new Date().toISOString() }),
          );
          renameSync(part, fileOf(number));
          working.delete(number);
          return;
        } catch (error) {
          failure = error;
        }
      }
      throw failure;
    } catch (error) {
      rmSync(part, { force: true });
      say({
        state: "failed",
        message: error instanceof Error ? error.message : "It could not be fetched.",
      });
    }
  });
  return audioState(number);
}

export const audioFile = (number: number) => {
  const state = audioState(number);
  return state.state === "ready"
    ? { file: fileOf(number), size: state.size as number, type: state.type as string }
    : null;
};

export function held(): { number: number; bytes: number; fetched_at: string }[] {
  return readdirSync(folder())
    .filter((name) => name.endsWith(".audio"))
    .map((name) => {
      const stat = statSync(path.join(folder(), name));
      return {
        number: Number.parseInt(name, 10),
        bytes: stat.size,
        fetched_at: stat.mtime.toISOString(),
      };
    });
}
export function letGo(all = false): void {
  for (const e of held())
    if (all || Date.now() - Date.parse(e.fetched_at) > KEEP) {
      rmSync(fileOf(e.number), { force: true });
      rmSync(aboutOf(e.number), { force: true });
    }
}
