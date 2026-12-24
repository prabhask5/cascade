// The movements of leaving cards, fetched after the first paint. Until they are here a card
// simply goes: nobody waits for an animation.
type Effects = typeof import("./effects");
let here: Effects | undefined;
export const effects = (): Effects | undefined => here;
export const fetchEffects = (): Promise<void> => import("./effects").then((m) => void (here = m));
