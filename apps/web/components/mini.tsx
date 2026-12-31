import { useRef } from "react";
import { open, useApp, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { MiniRiver, Pause, Play, Round } from "./paper";
import "./waits-late.css";

/** What is playing, small, above the bar. */
export function Mini() {
  const app = useApp();
  const episode = useLive(app.player.live, (p) => p.episode);
  const playing = useLive(app.player.live, (p) => p.playing || p.waiting);
  const waits = useLive(app.player.live, (p) => p.waiting || p.wished === p.episode?.number);
  const tab = useView((v) => v.tab);
  const part = useLive(app.player.live, (p) =>
    p.duration ? Math.round((p.second / p.duration) * 500) / 500 : 0,
  );
  const on = episode !== null && (tab === "listen" || playing);
  const last = useRef(episode);
  if (episode) last.current = episode;
  const shown = episode ?? last.current;
  if (!shown) return null;
  return (
    <div className="mini" data-on={on || undefined} inert={!on}>
      <button
        type="button"
        onClick={() => open(app, "player")}
        aria-label={`Open the player: ${shown.title}`}
      >
        <strong>{shown.title}</strong>
        <MiniRiver width={150} height={20} done={part} />
      </button>
      <Round
        label={playing ? "Pause" : "Play"}
        size={48}
        data-waits={waits || undefined}
        fg="var(--on-deep)"
        onClick={app.player.toggle}
      >
        {playing ? <Pause size={24} /> : <Play size={24} />}
      </Round>
    </div>
  );
}
