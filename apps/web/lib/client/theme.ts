// Day and night. The choice is written on <html> before anything is painted (THEME_SCRIPT),
// and changed with a dark wave that rises over the page.
import type { Settings } from "@cascade/shared/api";
import { hash } from "@cascade/paper";
import { ms, still } from "../motion";
import { note, recall } from "./device";

type Choice = Settings["theme"];
export const THEME_SCRIPT = `try{var t=JSON.parse(localStorage.getItem("cr-theme"));if(t==="day"||t==="night")document.documentElement.dataset.theme=t}catch(e){}`;

export const isNight = (choice: Choice): boolean =>
  choice === "night" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
const put = (choice: Choice) => {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
};

/** The page's outline with a wavy top edge at `y`: the same number of points at every height. */
function rising(y: number, width: number, height: number): string {
  const top = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return `${(t * width).toFixed(1)}px ${(y + Math.sin(t * Math.PI * 3 + (hash("night") % 7)) * 14).toFixed(1)}px`;
  });
  return `polygon(${[...top, `${width}px ${height + 60}px`, `0px ${height + 60}px`].join(", ")})`;
}

export function applyTheme(choice: Choice, animated = false): void {
  const was = recall<Choice>("theme", "system");
  note("theme", choice);
  if (
    isNight(was) === isNight(choice) ||
    !animated ||
    still() ||
    !("startViewTransition" in document)
  )
    return put(choice);
  const [w, h] = [innerWidth, innerHeight];
  const change = document.startViewTransition(() => put(choice));
  void change.ready.then(
    () => {
      document.documentElement.animate(
        { clipPath: [rising(h + 20, w, h), rising(-34, w, h)] },
        {
          duration: ms("night"),
          easing: "cubic-bezier(0.5, 0, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    },
    () => {},
  );
}
