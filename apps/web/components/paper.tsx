// The paper kit as parts of a page: icons, buttons, cut edges, water, the boat and the river.
import { point, type River, sheetPath, small, stretch, water } from "@cascade/paper";
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { memo } from "react";

const ICONS = {
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  save: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  ear: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/>',
  dl: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  moon: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  wifi: '<path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0"/><circle cx="12" cy="17" r="1"/>',
  cards:
    '<rect x="4" y="4" width="7" height="9" rx="2"/><rect x="13" y="4" width="7" height="6" rx="2"/><rect x="4" y="15" width="7" height="5" rx="2"/><rect x="13" y="12" width="7" height="8" rx="2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 5.500A2 2 0 0 0 14 4H6a2 2 0 0 0-2 2v8a2 2 0 0 0 1.5 2"/>',
  passkey:
    '<circle cx="9" cy="8" r="4"/><path d="M2.5 20c0-4 3-6 6.5-6 1.3 0 2.5.3 3.5.8"/><circle cx="17.5" cy="13" r="2.8"/><path d="M17.5 15.800V21l1.6-1.300M17.5 18l1.6-1"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
} as const;
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName, size = 22, width = 1.8): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

export const Icon = memo(function Icon({
  name,
  size = 22,
  width = 1.8,
}: {
  name: IconName;
  size?: number;
  width?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
});
export const Play = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M8 5.6c0-1 1-1.6 1.9-1.1l10 6.3c.8.5.8 1.7 0 2.2l-10 6.4C9 19.9 8 19.3 8 18.3z" />
  </svg>
);
export const Pause = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.6" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.6" />
  </svg>
);
interface RoundProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: number;
  bg?: string;
  fg?: string;
}
/** A round button with only a picture in it; `label` says what it does. */
export function Round({
  label,
  size = 44,
  bg,
  fg,
  style,
  className,
  children,
  ...rest
}: RoundProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`round ${className ?? ""}`}
      style={
        {
          "--size": `${size}px`,
          ...(bg ? { "--bg": bg } : {}),
          ...(fg ? { "--fg": fg } : {}),
          ...style,
        } as CSSProperties
      }
    >
      {children}
    </button>
  );
}

/** The cut top edge of a sheet, as wide as whatever it is in. */
export const Edge = memo(function Edge({
  seed,
  height = 34,
  parts = 3,
  fill = "var(--sheet)",
}: {
  seed: number;
  height?: number;
  parts?: number;
  fill?: string;
}) {
  return (
    <svg
      className="edge"
      viewBox={`0 0 390 ${height}`}
      height={height}
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={sheetPath(seed, height, 390, parts)} fill={fill} />
    </svg>
  );
});

/** Water that slides for ever. As wide as its place, and one period more. */
export const Water = memo(function Water({
  period = 195,
  amplitude = 8,
  height = 60,
  fill,
  seconds,
  top,
  width = 390,
  className = "",
  style,
}: {
  period?: number;
  amplitude?: number;
  height?: number;
  fill: string;
  seconds: number;
  top: number;
  width?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const total = Math.ceil(width / period) * period + 390;
  return (
    <svg
      className={`water ${className}`}
      width={total}
      height={height}
      viewBox={`0 0 ${total} ${height}`}
      aria-hidden
      style={{ top, animationDuration: `${seconds}s`, ...style }}
    >
      <path d={water(total, period, amplitude, height)} fill={fill} />
    </svg>
  );
});

const BOAT =
  '<path d="M32 3 L46 27 H18Z" fill="#FBFBFD"/><path d="M32 3 L46 27 H32Z" fill="#D9DBEA"/><path d="M3 24 L32 28 L61 24 L49 42 Q48 44 46 44 H18 Q16 44 15 42Z" fill="#F1C4CC"/><path d="M32 28 L61 24 L49 42 Q48 44 46 44 H32Z" fill="#DD9BAA"/>';
export const boat = (scale = 1): string =>
  `<svg width="${Math.round(64 * scale)}" height="${Math.round(46 * scale)}" viewBox="0 0 64 46" aria-hidden="true">${BOAT}</svg>`;
export const Boat = memo(function Boat({
  scale = 1,
  bob = true,
  className = "",
  style,
}: {
  scale?: number;
  bob?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`boat ${bob ? "bob" : ""} ${className}`}
      width={Math.round(64 * scale)}
      height={Math.round(46 * scale)}
      viewBox="0 0 64 46"
      aria-hidden
      style={style}
      dangerouslySetInnerHTML={{ __html: BOAT }}
    />
  );
});
/** The boat that goes by above while something is on its way. */
export const Passing = memo(function Passing({ width }: { width: number }) {
  return (
    <div
      className="passing"
      aria-hidden
      style={
        {
          "--far": `${width + 20}px`,
          animationDuration: `${(2.8 * Math.max(width, 390)) / 390}s`,
        } as CSSProperties
      }
    >
      <div className="goby">
        <Boat scale={0.5} />
      </div>
      <Water
        period={65}
        amplitude={3.5}
        height={14}
        fill="var(--peri)"
        seconds={3}
        top={21}
        width={width}
      />
    </div>
  );
});

const MINI = new Map<string, string>();
const wander = (r: River, to: number): string => {
  const key = `${r.width}:${r.height}:${to.toFixed(3)}`;
  let d = MINI.get(key);
  if (!d) {
    if (MINI.size > 400) MINI.clear();
    MINI.set(key, (d = stretch(r, 0, to, 0, 60)));
  }
  return d;
};
/** The river, small: wherever something is part heard or part read. */
export const MiniRiver = memo(function MiniRiver({
  width = 150,
  height = 26,
  done,
  label,
}: {
  width?: number;
  height?: number;
  done: number;
  label?: string;
}) {
  const r = small(width, height);
  const t = Math.max(0, Math.min(1, Math.round(done * 500) / 500));
  const [x, y] = point(r, t);
  return (
    <svg
      className="river-small"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={label ?? `${Math.round(t * 100)} percent`}
    >
      <path d={wander(r, 1)} stroke="var(--ink)" strokeOpacity=".16" strokeWidth="7" />
      <path d={wander(r, t)} stroke="var(--ink)" strokeWidth="3" />
      <circle cx={x} cy={y} r="5" fill="var(--ink)" />
    </svg>
  );
});

/** Three layers of water in a source's colour: where a picture will be. */
export const Bones = memo(function Bones({
  colour,
  height,
  width = 173,
  delay = 0,
}: {
  colour: string;
  height: number;
  width?: number;
  delay?: number;
}) {
  return (
    <div
      className="bones-art"
      style={{ height, background: `color-mix(in srgb, var(--${colour}) 38%, var(--sheet))` }}
    >
      {(
        [
          [60, 9],
          [80, 7],
          [100, 5],
        ] as const
      ).map(([part, seconds], i) => (
        <Water
          key={i}
          period={i === 1 ? 195 : 260}
          amplitude={9}
          height={height}
          width={width}
          seconds={seconds}
          top={Math.round(height * (0.3 + 0.24 * i))}
          fill={`color-mix(in srgb, var(--${colour}) ${part}%, var(--sheet))`}
          style={{ animationDelay: `${-delay - i}s` }}
        />
      ))}
    </div>
  );
});

export function Chips<T extends string>({
  label,
  items,
  on,
  pick,
  children,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  on: T;
  pick: (id: T) => void;
  children?: ReactNode;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {items.map(([id, text]) => (
        <button
          key={id}
          type="button"
          className="chip"
          aria-pressed={id === on}
          onClick={() => pick(id)}
        >
          {text}
        </button>
      ))}
      {children}
    </div>
  );
}
