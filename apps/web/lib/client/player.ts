// The player: one audio element for as long as the app is open. It knows nothing of the
// screen; the place it is at is kept every five seconds and whenever it stops.
import type { Episode, Listen } from "@cascade/shared/api";
import { artUrl } from "./art";
import { Live } from "./live";

export interface Playing {
  episode: Episode | null;
  playing: boolean;
  /** Asked to play, and nothing is heard yet. */
  waiting: boolean;
  second: number;
  duration: number;
  /** When it stops by itself: a time, or the end of the part it is in. */
  sleep: { at: number } | { end: number } | null;
  /** It was heard further than it is now, on another device: which one is meant? */
  ask: { here: number; there: number } | null;
  trouble: string | null;
}
export interface PlayerHooks {
  /** The episode's file on this device, or null. */
  file: (number: number) => Promise<string | null>;
  /** Where it can be had with signal, or null when there is none. */
  away: (number: number) => string | null;
  listen: (number: number) => Listen | undefined;
  place: (number: number, second: number, duration: number) => void;
  heard: (number: number) => void;
  device: () => string;
}

const EVERY = 5000;
const ASK_OVER = 120;

/** Where each part of an episode begins and ends, in seconds, stretched to the file's length. */
export function partsOf(
  episode: Episode | null,
  duration: number,
): { title: string; from: number; to: number; minutes: number }[] {
  const acts = episode?.acts ?? [];
  const total = acts.reduce((sum, act) => sum + act.minutes, 0);
  if (!total || !duration) return [];
  let at = 0;
  return acts.map((act) => {
    const from = (at / total) * duration;
    at += act.minutes;
    return { title: act.title, from, to: (at / total) * duration, minutes: act.minutes };
  });
}

export class Player {
  live = new Live<Playing>({
    episode: null,
    playing: false,
    waiting: false,
    second: 0,
    duration: 0,
    sleep: null,
    ask: null,
    trouble: null,
  });
  private audio: HTMLAudioElement | null = null;
  private hooks: PlayerHooks;
  private address: string | null = null;
  private kept = 0;
  private speed = 1;
  private loading = 0;

  constructor(hooks: PlayerHooks) {
    this.hooks = hooks;
  }

  private element(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    this.audio = audio;
    audio.preload = "auto";
    audio.addEventListener("timeupdate", () => this.tick());
    audio.addEventListener(
      "durationchange",
      () => Number.isFinite(audio.duration) && this.live.set({ duration: audio.duration }),
    );
    audio.addEventListener("playing", () =>
      this.live.set({ playing: true, waiting: false, trouble: null }),
    );
    audio.addEventListener("waiting", () => this.live.set({ waiting: true }));
    audio.addEventListener("pause", () => {
      this.live.set({ playing: false, waiting: false });
      this.keep();
      this.tell();
    });
    audio.addEventListener("ended", () => {
      const { episode } = this.live.value;
      this.live.set({ playing: false, sleep: null });
      if (episode) this.hooks.heard(episode.number);
    });
    audio.addEventListener("error", () => {
      if (audio.src)
        this.live.set({
          playing: false,
          waiting: false,
          // From this device it is the sound that stopped: its speaker went away, for one.
          trouble: audio.src.startsWith("blob:")
            ? "The sound stopped. Press play to go on."
            : "It could not be played. Try again when there is signal.",
        });
    });
    this.controls();
    return audio;
  }

  /** Puts an episode in the player, at the place it was left. */
  async load(episode: Episode): Promise<void> {
    const mine = ++this.loading;
    if (this.live.value.episode?.number === episode.number && this.audio?.src) {
      this.live.set({ episode });
      return;
    }
    this.keep();
    this.audio?.pause();
    const listen = this.hooks.listen(episode.number);
    const known = listen?.duration ?? (episode.minutes ?? 0) * 60;
    const second = listen && !listen.heard ? listen.second : 0;
    const furthest = listen?.furthest ?? 0;
    this.live.set({
      episode,
      second,
      duration: known,
      playing: false,
      waiting: false,
      trouble: null,
      ask:
        listen &&
        !listen.heard &&
        listen.device !== this.hooks.device() &&
        furthest - second > ASK_OVER
          ? { here: second, there: furthest }
          : null,
    });
    const address = (await this.hooks.file(episode.number)) ?? this.hooks.away(episode.number);
    if (mine !== this.loading) return;
    if (this.address?.startsWith("blob:")) URL.revokeObjectURL(this.address);
    this.address = address;
    const audio = this.element();
    if (!address) {
      audio.removeAttribute("src");
      this.live.set({ trouble: "It is not on this device, and there is no signal." });
      return;
    }
    audio.src = address;
    audio.load();
    audio.defaultPlaybackRate = audio.playbackRate = this.speed;
    if (second > 0) audio.currentTime = second;
    this.describe();
  }

  async play(episode?: Episode): Promise<void> {
    if (episode) await this.load(episode);
    const audio = this.element();
    if (!audio.src) return;
    this.live.set({ waiting: true, trouble: null });
    // A saved place is a hair before where it stopped, so that nothing is missed.
    try {
      await audio.play();
      audio.playbackRate = this.speed;
      this.tell();
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      // After a long sleep iOS has let go of the file: it is taken up again, where it was.
      const { episode: now, second } = this.live.value;
      const fresh =
        now && (error as Error).name !== "NotAllowedError"
          ? ((await this.hooks.file(now.number)) ?? this.hooks.away(now.number))
          : null;
      if (!fresh) return this.live.set({ waiting: false, playing: false });
      audio.src = this.address = fresh;
      audio.currentTime = second;
      await audio.play().catch(() => this.live.set({ waiting: false, playing: false }));
    }
  }
  pause = (): void => this.audio?.pause();
  toggle = (): void =>
    void (this.live.value.playing || this.live.value.waiting ? this.pause() : this.play());

  seek(second: number): void {
    const { duration } = this.live.value;
    const at = Math.max(0, duration ? Math.min(second, duration - 0.5) : second);
    if (this.audio?.src) this.audio.currentTime = at;
    this.live.set({ second: at, ask: null });
    this.keep();
    this.tell();
  }
  by = (seconds: number): void => this.seek(this.live.value.second + seconds);
  setSpeed(speed: number): void {
    this.speed = speed;
    if (this.audio) this.audio.defaultPlaybackRate = this.audio.playbackRate = speed;
    this.tell();
  }
  setSleep = (sleep: Playing["sleep"]): void => this.live.set({ sleep });

  close(): void {
    this.pause();
    this.audio?.removeAttribute("src");
    this.live.set({
      episode: null,
      playing: false,
      waiting: false,
      second: 0,
      duration: 0,
      sleep: null,
      ask: null,
    });
  }

  private tick(): void {
    const audio = this.element();
    if (!this.live.value.episode || audio.seeking) return;
    this.live.set({ second: audio.currentTime });
    const { sleep } = this.live.value;
    if (sleep && ("at" in sleep ? Date.now() >= sleep.at : audio.currentTime >= sleep.end)) {
      this.live.set({ sleep: null });
      this.pause();
    }
    if (!audio.paused && Date.now() - this.kept > EVERY) this.keep();
  }
  private keep(): void {
    const { episode, second, duration } = this.live.value;
    if (!episode || !this.audio?.src || second < 1) return;
    this.kept = Date.now();
    this.hooks.place(episode.number, second, duration);
  }

  // ── the lock screen ──────────────────────────────────────────────────────
  private describe(): void {
    const { episode } = this.live.value;
    if (!episode || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: episode.title,
      artist: "This American Life",
      album: `Episode ${episode.number}`,
      artwork: [
        { src: artUrl(`episode/${episode.number}`, "wide"), type: "image/webp" },
        { src: "/demo/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
  }
  private tell(): void {
    if (!("mediaSession" in navigator) || !this.audio) return;
    const { duration, second } = this.live.value;
    navigator.mediaSession.playbackState = this.audio.paused ? "paused" : "playing";
    if (duration > 0)
      navigator.mediaSession.setPositionState?.({
        duration,
        position: Math.min(second, duration),
        playbackRate: this.speed,
      });
  }
  private controls(): void {
    if (!("mediaSession" in navigator)) return;
    const on = (action: MediaSessionAction, act: MediaSessionActionHandler) => {
      try {
        navigator.mediaSession.setActionHandler(action, act);
      } catch {
        // This browser has no such button.
      }
    };
    on("play", () => void this.play());
    on("pause", () => this.pause());
    on("seekbackward", (d) => this.by(-(d.seekOffset ?? 15)));
    on("seekforward", (d) => this.by(d.seekOffset ?? 30));
    on("seekto", (d) => d.seekTime !== undefined && this.seek(d.seekTime));
  }
}
