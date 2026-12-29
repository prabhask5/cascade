// Numbers, times and lists, as they are said.
import type { Device, Source } from "@cascade/shared/api";

/** How long to wait: to the second for as long as somebody would stay for it. */
export function waitWords(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds === 1 ? "a second" : `${seconds} seconds`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} minutes`;
}
export const tooMany = (ms: number): string => `Too many tries. Again in ${waitWords(ms)}.`;

/** How long ago today, and before that the day. */
export function whenInWords(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  if (minutes < 24 * 60 && new Date(iso).toDateString() === now.toDateString())
    return minutes < 120 ? "an hour ago" : `${Math.floor(minutes / 60)} hours ago`;
  return dayInWords(iso, now);
}
/** "today", "yesterday", or the day: with its year once that is another. */
export function dayInWords(iso: string, today = new Date()): string {
  const at = new Date(iso);
  if (at.toDateString() === today.toDateString()) return "today";
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return "yesterday";
  return at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(at.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "Wikipedia, SCP, tales and 2 feeds": what is switched on. */
export function sourcesInWords(sources: readonly Source[]): string {
  const on = sources.filter((s) => s.enabled && !s.removed);
  const feeds = on.filter((s) => s.kind === "feed").length;
  const all = [
    on.some((s) => s.kind.startsWith("wiki")) && "Wikipedia",
    on.some((s) => s.kind === "scp-page") && "SCP",
    on.some((s) => s.kind.startsWith("scp") && s.kind !== "scp-page") && "tales",
    feeds && `${feeds} ${feeds === 1 ? "feed" : "feeds"}`,
  ].filter((name): name is string => Boolean(name));
  if (!all.length) return "Nothing is switched on";
  const words = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
  return (words as string).replace(/^./, (c) => c.toUpperCase());
}
/** "This one and 2 others". */
export function devicesInWords(devices: readonly Device[]): string {
  const others = devices.filter((device) => !device.current).length;
  return others
    ? `This one and ${others === 1 ? "one other" : `${others} others`}`
    : "Only this one";
}
