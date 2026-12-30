// How Cascade opens: the sun rises, the water comes in sheet by sheet under the boat, and one wave takes
// it all down and leaves the page behind. A moment is drawn from the time alone, on a canvas over the
// page, by a worker: the page behind it goes on getting ready, and waits for nothing.
interface Begin {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  dense: number;
  night: boolean;
}
interface Colours {
  sky: string;
  sun: string;
  waters: readonly string[];
  /** The boat's, as the icon has them by day and by night: its sail and its hull, each in light and in shade. */
  boat: readonly [string, string, string, string];
}
const DAY: Colours = {
  sky: "#e4eafb",
  sun: "#f5e8b2",
  waters: ["#d3c4ec", "#b9c8f1", "#8fa8e6", "#3d3a72"],
  boat: ["#d3c4ec", "#a78fd6", "#f1b4c0", "#d98496"],
};
const NIGHT: Colours = {
  sky: "#202140",
  sun: "#d8cc9a",
  waters: ["#746883", "#626c88", "#495a83", "#26254c"],
  boat: ["#fbfbfd", "#d3c4ec", "#f1b4c0", "#d98496"],
};
type Ctx = OffscreenCanvasRenderingContext2D;

const END = 2800;
const cl = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pt = (t: number, a: number, b: number) => cl((t - a) / (b - a));
const out = (t: number) => 1 - (1 - cl(t)) ** 3;
const io = (t: number) => (cl(t) < 0.5 ? 4 * cl(t) ** 3 : 1 - (2 - 2 * cl(t)) ** 3 / 2);
const back = (t: number) => 1 + 2.9 * (cl(t) - 1) ** 3 + 1.9 * (cl(t) - 1) ** 2;
const RAD = Math.PI / 180;

const BOAT = [
  "M32 3 46 27H18z",
  "M32 3 46 27H32z",
  "M3 24l29 4 29-4-12 18q-1 2-3 2H18q-2 0-3-2z",
  "M32 28l29-4-12 18q-1 2-3 2H32z",
] as const;
/** How far down each sheet of water is, how long its waves, when it comes and how fast it goes by. */
const SEA = [
  [-14, 210, 0, 26],
  [34, 170, 100, -38],
  [86, 190, 200, 52],
  [148, 150, 300, -66],
] as const;
/** From here on the water falls away, and there is nothing behind it but the page. */
const OVER = 2020;

function draw(
  x: Ctx,
  ms: number,
  W: number,
  H: number,
  { sky, sun, waters }: Colours,
  boat: readonly (readonly [Path2D, string])[],
): void {
  const u = Math.min(330, W * 0.85) / 330;
  const cy = H * 0.5;
  const t = ms / 1000;
  const hole = ms >= OVER;
  const swell = Math.sin(Math.PI * pt(ms, 1350, END));
  if (!hole) {
    x.fillStyle = sky;
    x.fillRect(0, 0, W, H);
    x.fillStyle = sun;
    x.beginPath();
    x.arc(
      W / 2 + 84 * u,
      mix(cy + 170 * u, cy - 100 * u, back(pt(ms, 60, 820))),
      44 * u,
      0,
      Math.PI * 2,
    );
    x.fill();
  }
  // Where the edge of a sheet is: it comes in, it rises over the page, it falls away.
  const edge = (i: number) => {
    const [y, , d] = SEA[i] as (typeof SEA)[number];
    const here = mix(H + 70 * u, cy + y * u, back(pt(ms, 120 + d, 760 + d)));
    const up = io(pt(ms, 1380 + i * 45, 1960 + i * 18));
    const down = io(pt(ms, OVER + (3 - i) * 70, 2620 + (3 - i) * 55));
    return mix(mix(here, (-150 + i * 34) * u, up), H + (90 + 30 * i) * u, hole ? down : 0);
  };
  const sheet = (i: number) => {
    const [, p, , v] = SEA[i] as (typeof SEA)[number];
    const y = edge(i);
    const per = p * u * (1 + 0.3 * swell);
    const am = (13 + 15 * swell) * u;
    const shift = (((t * v * (1 + swell) * u) % (per * 2)) + per * 2) % (per * 2);
    x.beginPath();
    let a = -per * 4 + shift;
    let n = 0;
    x.moveTo(a, y);
    while (a < W + per) {
      x.quadraticCurveTo(a + per / 2, y + (n++ % 2 ? am : -am) * 1.6, a + per, y);
      a += per;
    }
    x.lineTo(a, H + 600);
    x.lineTo(-per * 4, H + 600);
    x.closePath();
    x.fillStyle = waters[i] as string;
    x.save();
    x.shadowColor = "#25243f55";
    x.shadowBlur = 16 * u;
    x.shadowOffsetY = -5 * u;
    x.fill();
    x.restore();
  };
  const sail = (i: number) => {
    const come = out(pt(ms, 420, 1250));
    const fall = hole ? io(pt(ms, OVER, 2700)) : 0;
    const k = mix(3.3, 3.9, io(pt(ms, 1380, 2000))) * u;
    x.save();
    x.translate(
      mix(-130 * u, W / 2 - 12 * u, come) + fall * 40 * u,
      edge(i) - 6 * k + Math.sin(t * 4.6) * 4 * u,
    );
    x.rotate(
      (-3 +
        5 * Math.sin(t * 3.4) -
        20 * Math.sin(Math.PI * pt(ms, 1380, 2000)) +
        26 * Math.sin(Math.PI * fall)) *
        RAD,
    );
    x.scale(k, k);
    x.translate(-32, -36);
    for (const [path, colour] of boat) {
      x.fillStyle = colour;
      x.fill(path);
    }
    x.restore();
  };
  // In the end the boat is on the last wave there is.
  if (hole) sail(0);
  sheet(0);
  sheet(1);
  if (!hole) sail(1);
  sheet(2);
  sheet(3);
}

let still = false;
/** In the demo it stands still when the journey does, and goes on with it. */
self.addEventListener("message", ({ data }: MessageEvent<Begin | "stand" | "go">) => {
  if (data === "stand" || data === "go") return void (still = data === "stand");
  const { canvas, width, height, dense, night } = data;
  canvas.width = Math.round(width * dense);
  canvas.height = Math.round(height * dense);
  const x = canvas.getContext("2d") as Ctx;
  const colours = night ? NIGHT : DAY;
  const boat = BOAT.map((path, i) => [new Path2D(path), colours.boat[i] as string] as const);
  let ms = 0;
  let was: number | undefined;
  const frame = (now: number) => {
    // (A frame that took long is not jumped over: the film goes on from where it was.)
    if (was !== undefined && !still) ms += Math.min(50, now - was);
    was = now;
    if (ms >= END) return self.postMessage("over");
    x.setTransform(dense, 0, 0, dense, 0, 0);
    x.clearRect(0, 0, width, height);
    draw(x, ms, width, height, colours, boat);
    if (ms === 0) self.postMessage("drawn");
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
