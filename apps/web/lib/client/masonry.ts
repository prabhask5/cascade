// Where each card lies. The next one goes under the shorter column, as on the board. A card's
// height is worked out from its words before it is ever drawn, so that a table of hundreds
// keeps only what is near the window in the page.
import type { CatalogueEntry, Item, ItemKind } from "@cascade/shared/api";
import { hash } from "@cascade/paper";
import { CUTS } from "../demo/cuts";

/** A card on a table: an item, or something of the library that has not been fetched. */
export type Laid =
  | { key: string; item: Item; entry?: undefined }
  | { key: string; entry: CatalogueEntry; item?: undefined };
export interface Place {
  x: number;
  y: number;
  height: number;
}

export const COLOUR: Record<ItemKind, "peri" | "rose" | "lil" | "pis"> = {
  wiki: "peri",
  scp: "rose",
  tale: "lil",
  group: "lil",
  feed: "pis",
};

/** How a card's picture is cut: some tall, some low, always the same for the same one. */
export function cut(item: Pick<Item, "art" | "blurb">): { height: number; position: string } {
  const drawn = CUTS.get(item.art);
  if (drawn) return drawn;
  const n = hash(item.art);
  // Without a blurb the picture has the room.
  return { height: (item.blurb ? 80 : 92) + (n % 6) * 11, position: `50% ${30 + (n % 5) * 10}%` };
}

let pen: CanvasRenderingContext2D | null | undefined;
const lines = new Map<string, number>();
function linesOf(text: string, font: string, width: number, size: number): number {
  if (!text) return 0;
  const key = `${font}|${width}|${text}`;
  const known = lines.get(key);
  if (known) return known;
  pen ??=
    typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  let n = 1;
  if (pen) {
    pen.font = font;
    const space = pen.measureText(" ").width;
    let at = 0;
    for (const word of text.split(/\s+/)) {
      const w = pen.measureText(word).width;
      if (at > 0 && at + space + w > width) {
        n++;
        at = w;
      } else at += (at ? space : 0) + w;
      // A word longer than the line is broken.
      while (at > width) {
        n++;
        at -= width;
      }
    }
  } else n = Math.ceil((text.length * size * 0.5) / width);
  if (lines.size > 4000) lines.clear();
  lines.set(key, n);
  return n;
}
/** Forgets every count: the fonts have arrived, and words are another width. */
export const remeasure = (): void => lines.clear();

const NAME = "400 19px Caprasimo, Georgia, serif";
const READ = "400 15px Newsreader, Georgia, serif";
function heightOf(laid: Laid, width: number): number {
  const inner = width - 26;
  if (laid.entry) {
    const { title, blurb } = laid.entry;
    return (
      28 +
      18 +
      linesOf(title, NAME.replace("19px", "24px"), width - 28, 24) * 28 +
      (blurb ? 12 + linesOf(blurb, READ.replace("15px", "16px"), width - 28, 16) * 20 : 6) +
      18
    );
  }
  const { item } = laid;
  const blurb = linesOf(item.blurb, READ, inner, 15);
  return (
    artHeight(item, width) +
    10 +
    18 +
    linesOf(item.title, NAME, inner, 19) * 22 +
    (blurb ? 5 + blurb * 19 : 0) +
    5 +
    18 +
    17
  );
}
export const artHeight = (item: Item, width: number): number =>
  Math.round(cut(item).height * (width >= 220 ? 1.35 : 1));

export interface Grid {
  columns: number;
  width: number;
  gap: number;
}
export function gridFor(width: number, wide: boolean): Grid {
  const gap = wide ? 16 : 12;
  const least = wide ? 232 : 168;
  const columns = Math.max(2, Math.floor((width + gap) / (least + gap)));
  return { columns, gap, width: Math.floor((width - gap * (columns - 1)) / columns) };
}

export function lay(
  cards: readonly Laid[],
  grid: Grid,
  known: ReadonlyMap<string, number>,
): { places: Map<string, Place>; height: number } {
  const ends = Array.from({ length: grid.columns }, () => 0);
  const places = new Map<string, Place>();
  for (const card of cards) {
    const column = ends.indexOf(Math.min(...ends));
    const height = known.get(card.key) ?? heightOf(card, grid.width);
    const y = ends[column] as number;
    places.set(card.key, { x: column * (grid.width + grid.gap), y, height });
    ends[column] = y + height + grid.gap;
  }
  return { places, height: Math.max(0, ...ends) };
}
