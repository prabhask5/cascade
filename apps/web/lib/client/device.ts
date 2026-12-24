// Small things this device remembers about itself, and what it is.
export function recall<T>(name: string, otherwise: T): T {
  try {
    const kept = localStorage.getItem(`cr-${name}`);
    return kept === null ? otherwise : (JSON.parse(kept) as T);
  } catch {
    return otherwise;
  }
}
export function note(name: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(`cr-${name}`);
    else localStorage.setItem(`cr-${name}`, JSON.stringify(value));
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
