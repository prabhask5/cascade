// A part of the app that didn't arrive is asked for again, for as long as it takes. A part that is
// given up would take the whole page with it.
import { type ComponentType, lazy } from "react";

export const again = <T>(get: () => Promise<T>, wait = 500): Promise<T> =>
  get().catch(() => new Promise((got) => setTimeout(() => got(again(get, wait * 1.2)), wait)));

/** A component of a part that comes after the first paint. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as `lazy` itself has it
export const late = <K extends string, M extends Record<K, ComponentType<any>>>(
  get: () => Promise<M>,
  name: K,
) => lazy(() => again(get).then((m) => ({ default: m[name] })));
