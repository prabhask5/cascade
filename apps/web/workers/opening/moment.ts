// The film as numbers: where everything is at a time. What draws it (light.ts, paint.ts) knows no more.
export interface Colours {
  sky: string;
  sun: string;
  waters: readonly string[];
  /** The boat's, as the icon has them by day and by night: its sail and its hull, each in light and in shade. */
  boat: readonly [string, string, string, string];
}
export const DAY: Colours = {
  sky: "#e4eafb",
  sun: "#f5e8b2",
  waters: ["#d3c4ec", "#b9c8f1", "#8fa8e6", "#3d3a72"],
  boat: ["#d3c4ec", "#a78fd6", "#f1b4c0", "#d98496"],
};
export const NIGHT: Colours = {
  sky: "#202140",
  sun: "#d8cc9a",
  waters: ["#746883", "#626c88", "#495a83", "#26254c"],
  boat: ["#fbfbfd", "#d3c4ec", "#f1b4c0", "#d98496"],
};
/** The shadow each sheet throws on what is behind it. A canvas has it in its own points, whatever its scale. */
export const SHADOW = { colour: "#25243f", part: 1 / 3, blur: 16, up: 5 } as const;

export interface Sheet {
  /** Where its edge is, how long and how high its waves are, and how far they have gone by. */
  y: number;
  per: number;
  am: number;
  shift: number;
}
export interface Moment {
  /** All measures are this much larger on a wide window. */
  u: number;
  /** The water falls away, and there is nothing behind it but the page. */
  hole: boolean;
  sun: { x: number; y: number; r: number };
  sheets: readonly Sheet[];
  boat: { x: number; y: number; turn: number; k: number };
}

export const END = 2800;
const cl = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pt = (t: number, a: number, b: number) => cl((t - a) / (b - a));
const out = (t: number) => 1 - (1 - cl(t)) ** 3;
const io = (t: number) => (cl(t) < 0.5 ? 4 * cl(t) ** 3 : 1 - (2 - 2 * cl(t)) ** 3 / 2);
const back = (t: number) => 1 + 2.9 * (cl(t) - 1) ** 3 + 1.9 * (cl(t) - 1) ** 2;
const RAD = Math.PI / 180;

/** How far down each sheet of water is, how long its waves, when it comes and how fast it goes by. */
const SEA = [
  [-14, 210, 0, 26],
  [34, 170, 100, -38],
  [86, 190, 200, 52],
  [148, 150, 300, -66],
] as const;
/** From here on the water falls away. */
const OVER = 2020;

export function moment(ms: number, W: number, H: number): Moment {
  const u = Math.min(330, W * 0.85) / 330;
  const cy = H * 0.5;
  const t = ms / 1000;
  const hole = ms >= OVER;
  const swell = Math.sin(Math.PI * pt(ms, 1350, END));
  const sheets = SEA.map(([down, long, late, fast], i): Sheet => {
    // It comes in, it rises over the page, it falls away.
    const here = mix(H + 70 * u, cy + down * u, back(pt(ms, 120 + late, 760 + late)));
    const up = io(pt(ms, 1380 + i * 45, 1960 + i * 18));
    const fall = io(pt(ms, OVER + (3 - i) * 70, 2620 + (3 - i) * 55));
    const per = long * u * (1 + 0.3 * swell);
    return {
      y: mix(mix(here, (-150 + i * 34) * u, up), H + (90 + 30 * i) * u, hole ? fall : 0),
      per,
      am: (13 + 15 * swell) * u,
      shift: (((t * fast * (1 + swell) * u) % (per * 2)) + per * 2) % (per * 2),
    };
  });
  const come = out(pt(ms, 420, 1250));
  const fall = hole ? io(pt(ms, OVER, 2700)) : 0;
  const k = mix(3.3, 3.9, io(pt(ms, 1380, 2000))) * u;
  return {
    u,
    hole,
    sun: {
      x: W / 2 + 84 * u,
      y: mix(cy + 170 * u, cy - 100 * u, back(pt(ms, 60, 820))),
      r: 44 * u,
    },
    sheets,
    boat: {
      x: mix(-130 * u, W / 2 - 12 * u, come) + fall * 40 * u,
      // In the end it is on the last wave there is.
      y: (sheets[hole ? 0 : 1] as Sheet).y - 6 * k + Math.sin(t * 4.6) * 4 * u,
      turn:
        (-3 +
          5 * Math.sin(t * 3.4) -
          20 * Math.sin(Math.PI * pt(ms, 1380, 2000)) +
          26 * Math.sin(Math.PI * fall)) *
        RAD,
      k,
    },
  };
}
