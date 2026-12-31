// Small words and numbers both the server and the pages use.

/** Reading time at 230 words a minute, never none. */
export const minutesOf = (words: number): number =>
  Math.max(1, Math.min(2000, Math.round(words / 230)));

export const squash = (text: string | null | undefined): string =>
  (text ?? "").replace(/\s+/g, " ").trim();

/** Cut at a word, with an ellipsis. */
export function clip(text: string | null | undefined, longest = 240): string {
  const s = squash(text);
  if (s.length <= longest) return s;
  const at = s.lastIndexOf(" ", longest);
  return `${s.slice(0, at > longest * 0.5 ? at : longest).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** 23:10, or 1:02:05. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m, r] = [
    Math.floor(s / 3600),
    Math.floor((s % 3600) / 60),
    String(s % 60).padStart(2, "0"),
  ];
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

export const megabytes = (bytes: number): string =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** As it is compared in a search: an iPhone types curly quotation marks, and titles have both. */
export const folded = (text: string | null | undefined): string =>
  (text ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
