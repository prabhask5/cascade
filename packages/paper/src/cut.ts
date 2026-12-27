import { turns } from "./wave.ts";

/** The same sheet as a `clip-path`: what scrolls on it goes away behind its cut edge. */
export function cutOut(seed: number, height: number, parts = 3): string {
  const points = turns(seed, height - 2, 100, parts);
  const line: string[] = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1] as readonly [number, number];
    const [x1, y1] = points[i] as readonly [number, number];
    const c = (x1 - x0) * 0.48;
    for (let k = i === 1 ? 0 : 1; k <= 12; k++) {
      const t = k / 12;
      const [a, b] = [3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t];
      const x = (1 - t) ** 3 * x0 + a * (x0 + c) + b * (x1 - c) + t ** 3 * x1;
      const y = ((1 - t) ** 3 + a) * y0 + (b + t ** 3) * y1;
      line.push(`${x.toFixed(2)}% ${y.toFixed(2)}px`);
    }
  }
  return `polygon(${line.join(", ")}, 100% 100%, 0% 100%)`;
}
