// A small observable value: what is on the screen that is not data. A component reads the part
// it needs and is drawn again only when that part changes.
import { useCallback, useSyncExternalStore } from "react";

export class Live<T extends object> {
  private listeners = new Set<() => void>();
  value: T;
  constructor(value: T) {
    this.value = value;
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  set(change: Partial<T>): void {
    if (Object.keys(change).every((k) => Object.is(this.value[k as keyof T], change[k as keyof T])))
      return;
    this.value = { ...this.value, ...change };
    for (const listener of this.listeners) listener();
  }
}

/** `pick` must return the same thing while nothing it reads has changed: a field, not a new object. */
export function useLive<T extends object, S>(live: Live<T>, pick: (value: T) => S): S {
  const read = useCallback(() => pick(live.value), [live, pick]);
  return useSyncExternalStore(live.subscribe, read, read);
}
