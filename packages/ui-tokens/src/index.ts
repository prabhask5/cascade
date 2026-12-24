// The colours of paper by day and by night, the type and the timing of every movement, as the
// board has them. `tokens.json` is the source; `pnpm tokens` writes css/tokens.css.
import tokens from "../tokens.json" with { type: "json" };

export { tokens };
export type Theme = "day" | "night";
export type Motion = keyof typeof tokens.motion;

const themed = (theme: Theme): string[] => [
  ...Object.entries(tokens.color).map(([name, value]) => `--${name}: ${value[theme]};`),
  `--art: ${tokens.art[theme]};`,
  // Pictures of formulas are black on nothing.
  `--ink-art: ${theme === "day" ? "none" : "invert(0.9)"};`,
  `color-scheme: ${theme === "day" ? "light" : "dark"};`,
];
const block = (selector: string, lines: string[], indent = ""): string =>
  `${indent}${selector} {\n${lines.map((line) => `${indent}  ${line}`).join("\n")}\n${indent}}`;

/** The text of css/tokens.css. Night follows the system unless `data-theme` says otherwise. */
export function renderTokens(): string {
  return [
    "/* Generated from tokens.json by `pnpm tokens`. Do not edit by hand. */",
    block(":root", [
      ...Object.entries(tokens.font).map(([name, value]) => `--font-${name}: ${value};`),
      ...Object.entries(tokens.motion).map(([name, value]) => `--ms-${name}: ${value.ms}ms;`),
    ]),
    block(':root,\n[data-theme="day"]', themed("day")),
    `@media (prefers-color-scheme: dark) {\n${block(':root:not([data-theme="day"])', themed("night"), "  ")}\n}`,
    block('[data-theme="night"]', themed("night")),
    "",
  ].join("\n");
}

/** How far apart two colours are in brightness, as WCAG measures it: 1 to 21. */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channel = (i: number) => {
      const v = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
