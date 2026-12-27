// From one page to another: a full load, so that each begins clean. The demo changes what is in
// its one page instead, and nobody who watches it sees a blank window.
let instead: ((to: string) => void) | null = null;
export const onHop = (go: typeof instead): void => void (instead = go);
/** `gone`: Back does not lead to the page that was left. */
export const hop = (to: string, gone = false): void =>
  instead ? instead(to) : gone ? location.replace(to) : location.assign(to);
