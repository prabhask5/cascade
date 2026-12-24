// The paper kit: chance from a name, cut edges, the river, and the art maker (`./art`, which
// only the server needs). Pure functions, the same on a server and in a browser.
export { hash, normal, random } from "./random.ts";
export { along, LARGE, parts, point, type River, small, stretch } from "./river.ts";
export { sheetPath, water, wave } from "./wave.ts";
