/** The address of an item's cut paper. The demo names its own pictures whole. */
export const artUrl = (art: string, size: "card" | "wide"): string =>
  art.startsWith("/") ? art : `/api/v1/art/${art}/${size}.webp`;
/** An episode's picture is made from its number. */
export const episodeArt = (number: number): string => `/api/v1/art/episode/${number}/wide.webp`;
