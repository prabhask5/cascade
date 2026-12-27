// The cut edges: a still wave, for the top of a sheet, and one that repeats, so that it can
// slide for ever by one period.
import { random } from "./random.ts";

/** The cuts drawn on the board, by their number: how deep each bend goes. Others come by chance. */
const DRAWN: Record<number, readonly number[]> = {
  3: [0.5809, 0.7493, 0.6535, 0.7822, 0.7941],
  4: [0.5798, 0.5067, 0.6678, 0.5352, 0.4866],
  5: [0.7926, 0.858, 0.8874, 0.9683, 0.8569],
  6: [0.8863, 0.9021, 0.7168, 0.5939, 0.4502],
  7: [0.6281, 0.533, 0.808, 0.4898, 0.7447],
  8: [0.5747, 0.9793, 0.5195, 0.8376, 0.4969],
  9: [0.7047, 0.6553, 0.5262, 0.9266, 0.4535],
};

const f = (n: number) => n.toFixed(1);

/** Where a cut edge turns, across `width`. */
export function turns(seed: number, height: number, width: number, parts: number) {
  const drawn = parts < 5 ? DRAWN[seed] : undefined;
  const next = random(seed * 7919 + 13);
  return Array.from({ length: parts + 1 }, (_, i) => {
    const side = (i + seed) % 2 ? 1 : -1;
    return [
      (width * i) / parts,
      height * (0.5 + 0.42 * side * (drawn?.[i] ?? 0.45 + 0.55 * next())),
    ] as const;
  });
}

/** The line of a cut edge across `width`, in `parts` bends. Close it with ` L…` to fill below. */
export function wave(seed: number, height = 44, width = 390, parts = 3): string {
  const points = turns(seed, height, width, parts);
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
