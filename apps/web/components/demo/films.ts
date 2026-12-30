// How Cascade opens, and the boat that goes by while it loads, in a journey: both are before the app, so a
// journey puts them over it, and holds them with everything else.
import { recall } from "@/lib/client/device";
import { isNight } from "@/lib/client/theme";
import { still } from "@/lib/motion";
import { isRushed, whenHeld } from "@/lib/demo/clock";
import { isWide, lift, rest, until } from "./hand";

const root = () => document.querySelector(".demo-root") as HTMLElement;

/** What is there before the film has drawn anything: so that nothing is seen of the app before it. */
export function sky(): void {
  if (still()) return;
  const all = document.createElement("div");
  all.className = "opening demo-film demo-sky";
  all.dataset.journey = "";
  root().append(all);
}
const noSky = () => document.querySelector(".demo-sky")?.remove();

export async function film(): Promise<void> {
  if (isRushed() || still()) return noSky();
  lift();
  const canvas = document.createElement("canvas");
  canvas.className = "opening demo-film";
  canvas.dataset.journey = "";
  const worker = new Worker("/demo/workers/opening.js");
  const letGo = whenHeld((is) => worker.postMessage(is ? "stand" : "go"));
  let isOver = false;
  worker.onmessage = ({ data }) => {
    if (data === "drawn") {
      canvas.dataset.drawn = "";
      noSky();
    } else isOver = true;
  };
  root().append(canvas);
  const drawn = canvas.transferControlToOffscreen();
  worker.postMessage(
    {
      canvas: drawn,
      width: innerWidth,
      height: innerHeight,
      dense: Math.min(2, devicePixelRatio || 1),
      night: isNight(recall("theme", "system")),
    },
    [drawn],
  );
  try {
    await until(() => isOver || isRushed(), "end of the film", 20);
  } finally {
    letGo();
    noSky();
    worker.terminate();
    canvas.remove();
  }
}

export async function passesBy(): Promise<void> {
  if (isRushed()) return;
  lift();
  const page = document.createElement("div");
  page.className = "on-the-way demo-film";
  page.innerHTML = "<div class='art'></div>";
  const picture = page.firstElementChild as HTMLElement;
  picture.innerHTML = await (await fetch("/demo/pictures/way.svg")).text();
  root().append(page);
  await rest(isWide() ? 6200 : 5600);
  page.style.opacity = "0";
  await rest(360);
  page.remove();
}
