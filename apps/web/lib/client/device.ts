// Small things this device remembers about itself, and what it is.
let kept: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = null;
/** The demo's: whatever is remembered goes with the page, and nothing of the owner's is read. */
export function forgetful(told: (key: string, value: string) => void): void {
  const all = new Map<string, string>();
  kept = {
    getItem: (key) => all.get(key) ?? null,
    setItem: (key, value) => {
      all.set(key, value);
      told(key, value);
    },
    removeItem: (key) => void all.delete(key),
  };
}
export const isDemo = (): boolean => kept !== null;
/** The address of the app, or of one of its pages. The demo has its own, all under `/demo`. */
export const home = (page = ""): string => (isDemo() ? `/demo${page && `/${page}`}` : `/${page}`);
export function recall<T>(name: string, otherwise: T): T {
  try {
    const text = (kept ?? localStorage).getItem(`cr-${name}`);
    return text === null ? otherwise : (JSON.parse(text) as T);
  } catch {
    return otherwise;
  }
}
export function note(name: string, value: unknown): void {
  try {
    if (value === null) (kept ?? localStorage).removeItem(`cr-${name}`);
    else (kept ?? localStorage).setItem(`cr-${name}`, JSON.stringify(value));
  } catch {
    // A browser that keeps nothing still works while it is open.
  }
}

export const installed = (): boolean =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;

export function deviceName(): string {
  const ua = navigator.userAgent;
  const what = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "Device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\/|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome\/|CriOS/.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return installed() ? what : browser ? `${what}, ${browser}` : what;
}

/** What it signs in as. */
export const thisDevice = () => ({
  name: deviceName(),
  kind: installed() ? ("pwa" as const) : ("web" as const),
});

/** Where the pictures are kept, for the service worker too. */
export const PICTURES = "cr-pictures";
