// What the phone shows of the player on its lock screen, and the buttons there.
import { artUrl } from "./art";
import { isDemo } from "./device";
import type { Player } from "./player";

export function describe(player: Player): void {
  const { episode } = player.live.value;
  if (!episode) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: episode.title,
    artist: "This American Life",
    album: `Episode ${episode.number}`,
    // (The browser itself would ask the server for it, past the demo's.)
    artwork: isDemo()
      ? []
      : [
          { src: artUrl(`episode/${episode.number}`, "wide"), type: "image/webp" },
          { src: "/demo/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
  });
}
export function tell(player: Player, paused: boolean, speed: number): void {
  const { duration, second } = player.live.value;
  navigator.mediaSession.playbackState = paused ? "paused" : "playing";
  if (duration > 0)
    navigator.mediaSession.setPositionState?.({
      duration,
      position: Math.min(second, duration),
      playbackRate: speed,
    });
}
export function controls(player: Player): void {
  const on = (action: MediaSessionAction, act: MediaSessionActionHandler) => {
    try {
      navigator.mediaSession.setActionHandler(action, act);
    } catch {
      // This browser has no such button.
    }
  };
  on("play", () => void player.play());
  on("pause", () => player.pause());
  on("seekbackward", (d) => player.by(-(d.seekOffset ?? 15)));
  on("seekforward", (d) => player.by(d.seekOffset ?? 30));
  on("seekto", (d) => d.seekTime !== undefined && player.seek(d.seekTime));
}
