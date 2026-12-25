/** How the board cuts the pictures of its samples, which the demo shows. */
export const CUTS: ReadonlyMap<string, { height: number; position: string }> = new Map(
  [
    ["f-wiki", 118, 31.6],
    ["b-scp", 84, 60],
    ["f-tale1", 150, 40],
    ["f-emu", 96, 50],
    ["f-feed1", 88, 60],
    ["f-tiles", 132, 60],
    ["f-scp2", 104, 50],
    ["f-dance", 92, 40],
    ["f-tale2", 90, 40],
    ["f-scp3", 80, 60],
    ["f-feed2", 100, 70],
  ].map(([name, height, at]) => [
    `/demo/board/${name}.webp`,
    { height: height as number, position: `50% ${at}%` },
  ]),
);
