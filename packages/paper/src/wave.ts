// The cut edges: a still wave, for the top of a sheet, and one that repeats, so that it can
// slide for ever by one period.
import { random } from "./random.ts";

const f = (n: number) => n.toFixed(1);

/** The line of a cut edge across `width`, in `parts` bends. Close it with ` L…` to fill below. */
export function wave(seed: number, height = 44, width = 390, parts = 3): string {
  const next = random(seed * 7919 + 13);
  const points = Array.from({ length: parts + 1 }, (_, i) => {
    const side = (i + seed) % 2 ? 1 : -1;
    return [(width * i) / parts, height * (0.5 + 0.42 * side * (0.45 + 0.55 * next()))] as const;
  });
  const [first] = points as [readonly [number, number]];
  let d = `M0 ${f(first[1])}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1] as readonly [number, number];
    const [x1, y1] = points[i] as readonly [number, number];
    const c = (x1 - x0) * 0.48;
    d += ` C${f(x0 + c)} ${f(y0)} ${f(x1 - c)} ${f(y1)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}

/** A sheet whose top edge is a wave. */
export const sheetPath = (seed: number, height: number, width = 390, parts = 3): string =>
  `${wave(seed, height - 2, width, parts)} L${width} ${height} L0 ${height}Z`;

/** Water: a filled wave of `total` width that repeats every `period`. */
export function water(total: number, period: number, amplitude: number, height: number): string {
  const half = period / 2;
  const n = Math.round(total / half);
  let d = `M0 ${amplitude}`;
  for (let i = 0; i < n; i++) {
    const c = half * 0.3642;
    const y = amplitude + (i % 2 === 0 ? -1 : 1) * amplitude * 1.1;
    d += ` C${f(i * half + c)} ${f(y)} ${f((i + 1) * half - c)} ${f(y)} ${f((i + 1) * half)} ${amplitude}`;
  }
  return `${d} L${total} ${height} L0 ${height}Z`;
}
