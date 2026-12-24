// The art maker. Every story without a picture gets its own: layers of cut paper in its
// source's colours, each casting a soft shadow on the one below. Made once, from its name.
//
// How it works: one smooth field of noise, tilted so that it rises across the picture, is cut
// at rising heights; each cut is the edge of a sheet. The field is worked out on a coarse grid
// (it has no detail finer than that) and the edges at full size, so they are crisp.
import { hash, normal, random } from "./random.ts";

export type ArtKind = "wiki" | "scp" | "tale" | "group" | "feed" | "episode";

const PALETTES: Record<ArtKind, readonly (readonly string[])[]> = {
  wiki: [
    ["#DDE5FA", "#BCCBF3", "#8FA8E6", "#EEC6CC", "#F6E3AE", "#5E79C4"],
    ["#F5E3A6", "#F3C48C", "#E58C86", "#EEC6CC", "#BCCBF3", "#5E79C4"],
    ["#D9D6EE", "#B9C8F1", "#8FA8E6", "#F6E3AE", "#E9A98C", "#4B3F78"],
    ["#F6E3AE", "#F3B68C", "#E58C86", "#CDBCE9", "#8FA8E6", "#3E4F86"],
    ["#DDE5FA", "#B2DFDE", "#8FA8E6", "#F1C4CC", "#F6D98B", "#3D3A72"],
  ],
  scp: [
    ["#F8E1E3", "#EFBDC6", "#DD8FA0", "#CDBCE9", "#8E7BC0", "#4B3F78"],
    ["#F8E1E3", "#CDBCE9", "#EFBDC6", "#DD8FA0", "#8E7BC0", "#4B3F78"],
    ["#EFE8F8", "#EFBDC6", "#F3C9B4", "#DD8FA0", "#8E7BC0", "#3D3A72"],
  ],
  tale: [
    ["#EFE8F8", "#D3C4EC", "#A78FD6", "#B2DFDE", "#6FA9B4", "#3E4F86"],
    ["#B2DFDE", "#D3C4EC", "#EFE8F8", "#A78FD6", "#6FA9B4", "#3E4F86"],
    ["#EFE8F8", "#B9C8F1", "#A78FD6", "#D3C4EC", "#6FA9B4", "#4B3F78"],
  ],
  group: [
    ["#F8E1E3", "#F7D1B0", "#E9A98C", "#CDBCE9", "#8E7BC0", "#4B3F78"],
    ["#EFE8F8", "#CDBCE9", "#F7D1B0", "#DD8FA0", "#6FA9B4", "#3E4F86"],
  ],
  feed: [
    ["#EEF5E6", "#C8E1BF", "#8FBF86", "#F5E3A6", "#E9B77A", "#3F7360"],
    ["#EEF5E6", "#F5E3A6", "#E9B77A", "#C8E1BF", "#8FBF86", "#3F7360"],
    ["#F5F0D8", "#C8E1BF", "#A9DBDA", "#8FBF86", "#F3B68C", "#3F7360"],
  ],
  episode: [
    ["#FBF0C6", "#F6D98B", "#F3B68C", "#E58C86", "#A9DBDA", "#3F7F8C"],
    ["#FBF0C6", "#F3B68C", "#F6D98B", "#A9DBDA", "#E58C86", "#3F7F8C"],
  ],
};

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** How finely the field is worked out: every so many pixels. */
const COARSE = 4;

/** Smooth noise: random numbers on a grid of `cell` pixels, joined by curves. */
function noise(next: () => number, w: number, h: number, cell: number): Float32Array {
  const bell = normal(next);
  const [gw, gh] = [Math.ceil(w / cell) + 5, Math.ceil(h / cell) + 5];
  const grid = Float32Array.from({ length: gw * gh }, bell);
  // Rounded off a little: a curve through raw random numbers has bumps.
  const soft = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      let sum = 0;
      let weight = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [gx, gy] = [x + dx, y + dy];
          if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
          const k = dx && dy ? 0.012 : dx || dy ? 0.1 : 1;
          sum += (grid[gy * gw + gx] as number) * k;
          weight += k;
        }
      soft[y * gw + x] = sum / weight;
    }
  const [ox, oy] = [1 + next(), 1 + next()];
  const curve = (a: number, b: number, c: number, d: number, t: number) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const [cw, ch] = [Math.ceil(w / COARSE) + 2, Math.ceil(h / COARSE) + 2];
  const out = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    const fy = (y * COARSE) / cell + oy;
    const iy = Math.floor(fy);
    for (let x = 0; x < cw; x++) {
      const fx = (x * COARSE) / cell + ox;
      const ix = Math.floor(fx);
      const row = (r: number) => {
        const at = (iy + r) * gw + ix;
        return curve(
          soft[at - 1] as number,
          soft[at] as number,
          soft[at + 1] as number,
          soft[at + 2] as number,
          fx - ix,
        );
      };
      out[y * cw + x] = curve(row(-1), row(0), row(1), row(2), fy - iy);
    }
  }
  return out;
}

/** A blur by three passes of an average, across and then down: close to a bell, and quick. */
function blur(from: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.round(sigma * 1.0));
  let a = from;
  let b = new Float32Array(w * h);
  const span = 2 * radius + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++)
        sum += a[y * w + Math.min(w - 1, Math.max(0, k))] as number;
      for (let x = 0; x < w; x++) {
        b[y * w + x] = sum / span;
        sum +=
          (a[y * w + Math.min(w - 1, x + radius + 1)] as number) -
          (a[y * w + Math.max(0, x - radius)] as number);
      }
    }
    const c = pass === 0 ? new Float32Array(w * h) : a === from ? new Float32Array(w * h) : a;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++)
        sum += b[Math.min(h - 1, Math.max(0, k)) * w + x] as number;
      for (let y = 0; y < h; y++) {
        c[y * w + x] = sum / span;
        sum +=
          (b[Math.min(h - 1, y + radius + 1) * w + x] as number) -
          (b[Math.max(0, y - radius) * w + x] as number);
      }
    }
    a = c;
    b = b === from ? new Float32Array(w * h) : b;
  }
  return a;
}

export interface Picture {
  width: number;
  height: number;
  /** Three bytes a pixel, row by row. */
  data: Uint8Array;
}

/** The cut paper of one thing: `kind` chooses the colours, `name` everything else. */
export function cutPaper(kind: ArtKind, name: string, width: number, height: number): Picture {
  const work = sheets(kind, name, width, height);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
/** The same, with room between two sheets for whatever else the process has to do. */
export async function cutPaperGently(
  kind: ArtKind,
  name: string,
  width: number,
  height: number,
): Promise<Picture> {
  const work = sheets(kind, name, width, height);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function* sheets(
  kind: ArtKind,
  name: string,
  width: number,
  height: number,
): Generator<undefined, Picture> {
  const next = random(hash(`${kind}/${name}`));
  const family = PALETTES[kind];
  const palette = (family[Math.floor(next() * family.length)] as readonly string[]).map(rgb);
  const tilt = [(next() - 0.42) * 1.5, 0.85 + next() * 0.25] as const;
  const reach = Math.min(width, height) * (0.9 + next() * 0.3);
  const [w, h] = [width, height];
  const cw = Math.ceil(w / COARSE) + 2;
  const broad = noise(next, w, h, reach * 0.55);
  const fine = noise(next, w, h, reach * 0.3);

  const out = new Float32Array(w * h * 3);
  const [first] = palette as [Rgb];
  for (let i = 0; i < w * h; i++) out.set(first, i * 3);

  const mask = new Float32Array(w * h);
  const field = new Float32Array(w * h);
  // The ramp runs from 0 to 1 whichever way it leans.
  const low = Math.min(0, tilt[0]);
  for (let layer = 1; layer < palette.length; layer++) {
    const own = noise(next, w, h, reach * 0.4);
    const cut = 0.42 + (layer - 1) * (2.35 / (palette.length - 1));
    for (let y = 0; y < h; y++) {
      const cy = Math.floor(y / COARSE);
      const ty = y / COARSE - cy;
      for (let x = 0; x < w; x++) {
        const cx = Math.floor(x / COARSE);
        const tx = x / COARSE - cx;
        const at = cy * cw + cx;
        const mix = (n: Float32Array) =>
          ((n[at] as number) * (1 - tx) + (n[at + 1] as number) * tx) * (1 - ty) +
          ((n[at + cw] as number) * (1 - tx) + (n[at + cw + 1] as number) * tx) * ty;
        const ramp = (x / w) * tilt[0] - low * 0.5 + (y / h) * tilt[1];
        field[y * w + x] =
          ramp * 2.6 + (mix(broad) * 0.55 + mix(fine) * 0.12 + mix(own) * 0.1) * 1.05;
      }
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const gx =
          (field[y * w + Math.min(w - 1, x + 1)] as number) -
          (field[y * w + Math.max(0, x - 1)] as number);
        const gy =
          (field[Math.min(h - 1, y + 1) * w + x] as number) -
          (field[Math.max(0, y - 1) * w + x] as number);
        const slope = Math.sqrt(gx * gx + gy * gy) / 2 + 1e-5;
        mask[i] = Math.min(1, Math.max(0, ((field[i] as number) - cut) / slope + 0.5));
      }
    const far = blur(mask, w, h, h * 0.012);
    const near = blur(mask, w, h, h * 0.003);
    const lift = Math.round(h * 0.01);
    const colour = palette[layer] as Rgb;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const m = mask[i] as number;
        // The shadow falls upward, on the sheet behind.
        const shade =
          1 - 0.17 * (far[Math.min(h - 1, y + lift) * w + x] as number) - 0.1 * (near[i] as number);
        const lit = Math.max(0, m - (mask[Math.max(0, y - 2) * w + x] as number)) * 8;
        for (let c = 0; c < 3; c++) {
          const o = i * 3 + c;
          out[o] = (out[o] as number) * shade * (1 - m) + ((colour[c] as number) + lit) * m;
        }
      }
    yield;
  }

  // The grain of the paper.
  const bell = normal(next);
  const data = new Uint8Array(w * h * 3);
  let last = 0;
  for (let i = 0; i < w * h; i++) {
    const n = bell();
    const g = (0.6 * n + 0.9 * (n + last) * 0.7) * 2.2;
    last = n;
    for (let c = 0; c < 3; c++)
      data[i * 3 + c] = Math.min(255, Math.max(0, Math.round((out[i * 3 + c] as number) + g)));
  }
  return { width: w, height: h, data };
}
