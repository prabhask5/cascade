// The river: how far something is heard or read, drawn as a line that wanders. The same curve
// is used large in the player and small on cards.

export interface River {
  width: number;
  height: number;
  /** How far the curve swings, as a part of the height. */
  swing: number;
  /** How much of the swing is lost by the far end. */
  calm: number;
  inset: number;
}

export const LARGE: River = { width: 342, height: 84, swing: 0.26, calm: 0.25, inset: 8 };
export const small = (width = 128, height = 26): River => ({
  width,
  height,
  swing: 0.24,
  calm: 0,
  inset: 5,
});

/** The point at `t` (0 to 1). `phase` moves the water along: the river of something playing. */
export function point(r: River, t: number, phase = 0): [number, number] {
  const x = r.inset + t * (r.width - 2 * r.inset);
  const y =
    r.height / 2 +
    Math.sin(t * Math.PI * 4.3 + 0.4 + phase) * r.height * r.swing * (1 - r.calm * t);
  return [x, y];
}

/** The curve from `a` to `b`, as a path. */
export function stretch(r: River, a: number, b: number, phase = 0, steps = 50): string {
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const [x, y] = point(r, a + ((b - a) * i) / steps, phase);
    d += `${i ? " L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

/** The parts of an episode as stretches of the river, with a small gap between them. */
export function parts(lengths: readonly number[], gap = 0.012): [number, number][] {
  const total = lengths.reduce((sum, n) => sum + n, 0) || 1;
  let at = 0;
  return lengths.map((n) => {
    const [from, to] = [at / total, (at + n) / total];
    at += n;
    return to - from > gap * 2.5 ? [from + gap, to - gap] : [from, to];
  });
}

/** Where along the river a touch at `x` is. */
export const along = (r: River, x: number): number =>
  Math.max(0, Math.min(1, (x - r.inset) / (r.width - 2 * r.inset)));
