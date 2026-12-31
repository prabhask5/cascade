// How Cascade opens: the sun rises, the water comes in sheet by sheet under the boat, and one wave takes
// it all down and leaves the page behind. A moment is drawn from the time alone, on a canvas over the
// page, by a worker: the page behind it goes on getting ready, and waits for nothing.
import { light } from "./opening/light";
import { DAY, END, moment, NIGHT } from "./opening/moment";
import { paint } from "./opening/paint";

interface Begin {
  canvas: OffscreenCanvas;
  width: number;
  height: number;
  dense: number;
  night: boolean;
  /** For a test: one moment alone, and what draws it. */
  only?: { ms: number; by: "light" | "paint" };
}

let still = false;
/** In the demo it stands still when the journey does, and goes on with it. */
self.addEventListener("message", ({ data }: MessageEvent<Begin | "stand" | "go">) => {
  if (data === "stand" || data === "go") return void (still = data === "stand");
  const { canvas, width, height, dense, night, only } = data;
  canvas.width = Math.round(width * dense);
  canvas.height = Math.round(height * dense);
  const colours = night ? NIGHT : DAY;
  const show =
    (only?.by !== "paint" && light(canvas, dense, colours, only !== undefined)) ||
    paint(canvas, width, height, dense, colours);
  let ms = only?.ms ?? 0;
  let was: number | undefined;
  const frame = (now: number) => {
    // (A frame that took long is not jumped over: the film goes on from where it was.)
    if (was !== undefined && !still) ms += Math.min(50, now - was);
    was = now;
    if (ms >= END) return self.postMessage("over");
    show(moment(ms, width, height));
    if (only) return self.postMessage("drawn");
    if (ms === 0) self.postMessage("drawn");
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
