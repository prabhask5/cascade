// The large river of the player, and its buttons that skip.
import { along, LARGE, parts as cutParts, point, type River, stretch } from "@cascade/paper";

export const ACT_COLOURS = ["rose", "but", "aqua", "lil", "peri", "apr", "pis"] as const;

export const Skip = ({ seconds, forward }: { seconds: number; forward?: boolean }) => (
  <svg
    width="34"
    height="34"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={forward ? "M12 5a8 8 0 1 0 7.4 5" : "M12 5a8 8 0 1 1-7.4 5"} />
    <path d={forward ? "M12 2l3.4 3L12 8" : "M12 2L8.6 5 12 8"} />
    <text
      x="12"
      y="15.8"
      textAnchor="middle"
      fontSize="7.4"
      fontWeight="700"
      fill="currentColor"
      stroke="none"
    >
      {seconds}
    </text>
  </svg>
);

/** The large river of the player: each part in its own colour, and the line of what was heard. */
export function LargeRiver({
  width = LARGE.width,
  height = LARGE.height,
  swing = LARGE.swing,
  inset = LARGE.inset,
  line = 20,
  heard = 5,
  knob = 12,
  lengths,
  second,
  duration,
  onSeek,
  label,
}: {
  width?: number;
  height?: number;
  swing?: number;
  inset?: number;
  /** How thick the river is, the line of what was heard, and the knob on it. */
  line?: number;
  heard?: number;
  knob?: number;
  lengths: readonly number[];
  second: number;
  duration: number;
  onSeek: (part: number, last: boolean) => void;
  label: string;
}) {
  const r: River = { ...LARGE, width, height, swing, inset };
  const t = duration ? Math.max(0.012, Math.min(0.988, second / duration)) : 0.012;
  const [x, y] = point(r, t);
  const at = (event: React.PointerEvent<SVGSVGElement>) =>
    along(
      r,
      ((event.clientX - event.currentTarget.getBoundingClientRect().left) /
        event.currentTarget.getBoundingClientRect().width) *
        width,
    );
  return (
    <svg
      className="river"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(second)}
      aria-valuetext={said(second, duration)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onSeek(at(e), false);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onSeek(at(e), false)}
      onPointerUp={(e) => onSeek(at(e), true)}
      onKeyDown={(e) => {
        const step = {
          ArrowLeft: -15,
          ArrowRight: 30,
          ArrowDown: -15,
          ArrowUp: 30,
          PageDown: -300,
          PageUp: 300,
        }[e.key];
        if (!step || !duration) return;
        e.preventDefault();
        onSeek(Math.max(0, Math.min(1, (second + step) / duration)), true);
      }}
    >
      {cutParts(lengths.length ? lengths : [1], (0.31 * line) / width).map(([from, to], i) => (
        <path
          key={i}
          d={stretch(r, from, to, 0, 60)}
          stroke={`var(--${lengths.length ? ACT_COLOURS[i % ACT_COLOURS.length] : "but"})`}
          strokeWidth={line}
        />
      ))}
      <path d={stretch(r, 0.012, t, 0, 90)} stroke="var(--ink)" strokeWidth={heard} />
      <circle cx={x} cy={y} r={knob} fill="var(--ink)" />
      <circle cx={x} cy={y} r={knob * 0.38} fill="var(--ground)" />
    </svg>
  );
}
const said = (second: number, duration: number) =>
  `${Math.floor(second / 60)} minutes of ${Math.round(duration / 60)}`;
