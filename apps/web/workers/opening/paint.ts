// The film drawn with a canvas's own means, where there is no graphics chip to be had. A shadow costs as
// much as the shape that throws it is large, so only the strip along the edge of a sheet throws one:
// nothing else of it is ever seen.
import type { Colours, Moment } from "./moment";
import { SHADOW } from "./moment";

type Ctx = OffscreenCanvasRenderingContext2D;
export type Show = (m: Moment) => void;

const BOAT = [
  "M32 3 46 27H18z",
  "M32 3 46 27H32z",
  "M3 24l29 4 29-4-12 18q-1 2-3 2H18q-2 0-3-2z",
  "M32 28l29-4-12 18q-1 2-3 2H32z",
] as const;

export function paint(
  canvas: OffscreenCanvas,
  W: number,
  H: number,
  dense: number,
  { sky, sun, waters, boat }: Colours,
): Show {
  const x = canvas.getContext("2d") as Ctx;
  const parts = BOAT.map((path, i) => [new Path2D(path), boat[i] as string] as const);
  const sheet = ({ u, sheets }: Moment, i: number) => {
    const { y, per, am, shift } = sheets[i] as Moment["sheets"][number];
    // The shadow goes as far as three times its spread, in the canvas's points.
    const reach = (1.5 * SHADOW.blur + SHADOW.up) * u + 2;
    if (y - am - reach > H) return;
    const deep = y + am + reach;
    x.fillStyle = waters[i] as string;
    x.beginPath();
    let a = -per * 4 + shift;
    let n = 0;
    x.moveTo(a, y);
    while (a < W + per) {
      x.quadraticCurveTo(a + per / 2, y + (n++ % 2 ? am : -am) * 1.6, a + per, y);
      a += per;
    }
    x.lineTo(a, deep);
    x.lineTo(-per * 4, deep);
    x.closePath();
    x.save();
    x.shadowColor = `${SHADOW.colour}55`;
    x.shadowBlur = SHADOW.blur * u;
    x.shadowOffsetY = -SHADOW.up * u;
    x.fill();
    x.restore();
    x.fillRect(0, y + am, W, H - y - am);
  };
  const sail = ({ boat: { x: left, y, turn, k } }: Moment) => {
    x.save();
    x.translate(left, y);
    x.rotate(turn);
    x.scale(k, k);
    x.translate(-32, -36);
    for (const [path, colour] of parts) {
      x.fillStyle = colour;
      x.fill(path);
    }
    x.restore();
  };
  return (m) => {
    x.setTransform(dense, 0, 0, dense, 0, 0);
    x.clearRect(0, 0, W, H);
    if (!m.hole) {
      x.fillStyle = sky;
      x.fillRect(0, 0, W, H);
      x.fillStyle = sun;
      x.beginPath();
      x.arc(m.sun.x, m.sun.y, m.sun.r, 0, Math.PI * 2);
      x.fill();
    } else sail(m);
    sheet(m, 0);
    sheet(m, 1);
    if (!m.hole) sail(m);
    sheet(m, 2);
    sheet(m, 3);
  };
}
