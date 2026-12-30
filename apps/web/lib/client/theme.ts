// Day and night. The choice is written on <html> before anything is painted (THEME_SCRIPT),
// and changed with a dark wave that rises over the page.
import type { Settings } from "@cascade/shared/api";
import { still } from "../motion";
import { again } from "./again";
import { note, recall } from "./device";

type Choice = Settings["theme"];
/** (The demo begins as the app is, and keeps for its tab what is changed there: lib/demo/door.ts.) */
export const THEME_SCRIPT = `try{var t=JSON.parse(/^\\/demo(\\/|$)/.test(location.pathname)&&sessionStorage.getItem("cr-demo-theme")||localStorage.getItem("cr-theme"));if(t==="day"||t==="night")document.documentElement.dataset.theme=t}catch(e){}`;

export const isNight = (choice: Choice): boolean =>
  choice === "night" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
const put = (choice: Choice) => {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
};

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
  void again(() => import("./wave")).then((m) => m.wave(() => put(choice)));
}
