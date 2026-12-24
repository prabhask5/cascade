// Dealing: which of the things that are ready go on the table, and in what order. The widths
// the owner set say how much of each; short and long are mixed; never more than two of a kind
// in a row.

/** The four kinds a width is set for. Pieces about groups are dealt with the tales. */
export const GROUPS = ["wiki", "scp", "tale", "feed"] as const;
export type Group = (typeof GROUPS)[number];
export type Kind = Group | "group";
export type Widths = Record<Group, number>;

export const groupOf = (kind: Kind): Group => (kind === "group" ? "tale" : kind);

export interface Ready {
  id: string;
  kind: Kind;
  minutes: number;
}

/** How many of each group a deal of `count` has: by the widths, of what is there. */
export function shares(
  count: number,
  widths: Widths,
  there: Record<Group, number>,
): Record<Group, number> {
  const got: Record<Group, number> = { wiki: 0, scp: 0, tale: 0, feed: 0 };
  for (let left = count; left > 0; left--) {
    // Next is the one furthest behind its share.
    let best: Group | null = null;
    let behind = -Infinity;
    for (const g of GROUPS) {
      if (got[g] >= there[g] || widths[g] <= 0) continue;
      const want = widths[g] / (got[g] + 1);
      if (want > behind) [best, behind] = [g, want];
    }
    if (!best) break;
    got[best]++;
  }
  return got;
}

/** Orders a hand so that no kind comes three times in a row while another is left, and length alternates. */
export function arrange<T extends Ready>(hand: readonly T[], next: () => number): T[] {
  const piles = new Map<Group, T[]>();
  for (const item of hand) {
    const g = groupOf(item.kind);
    piles.set(g, [...(piles.get(g) ?? []), item]);
  }
  const out: T[] = [];
  while (out.length < hand.length) {
    const [a, b] = [out.at(-1), out.at(-2)];
    const twice = a && b && groupOf(a.kind) === groupOf(b.kind) ? groupOf(a.kind) : null;
    const open = [...piles].filter(([, pile]) => pile.length > 0);
    const allowed = open.filter(([g]) => g !== twice);
    const from = allowed.length ? allowed : open;
    // The fuller a pile, the likelier: otherwise the end of the hand is all one kind.
    const total = from.reduce((sum, [, pile]) => sum + pile.length ** 2, 0);
    let at = next() * total;
    let chosen = from[0] as [Group, T[]];
    for (const entry of from) {
      at -= entry[1].length ** 2;
      if (at <= 0) {
        chosen = entry;
        break;
      }
    }
    const pile = chosen[1];
    // After something long something short, if the pile has one among its first few.
    const long = (a?.minutes ?? 0) >= 10;
    const i = Math.max(
      0,
      pile.slice(0, 4).findIndex((x) => (long ? x.minutes < 10 : x.minutes >= 6)),
    );
    out.push(...pile.splice(i, 1));
  }
  return out;
}

/** A deal: chosen by the widths from what is ready (in the order given), then arranged. */
export function deal<T extends Ready>(
  ready: readonly T[],
  count: number,
  widths: Widths,
  next: () => number,
): T[] {
  const there: Record<Group, number> = { wiki: 0, scp: 0, tale: 0, feed: 0 };
  for (const item of ready) there[groupOf(item.kind)]++;
  const want = shares(count, widths, there);
  const hand = ready.filter((item) => want[groupOf(item.kind)]-- > 0);
  return arrange(hand, next);
}

/** Moves the edge between two widths. Each keeps at least a sliver, and the sum stays 100. */
export function moveEdge(widths: Widths, edge: number, by: number): Widths {
  const [a, b] = [GROUPS[edge], GROUPS[edge + 1]];
  if (!a || !b) return widths;
  const step = Math.max(-widths[a], Math.min(widths[b], Math.round(by)));
  return { ...widths, [a]: widths[a] + step, [b]: widths[b] - step };
}
