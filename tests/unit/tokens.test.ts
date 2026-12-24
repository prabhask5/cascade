import { readFileSync } from "node:fs";
import path from "node:path";
import { contrast, renderTokens, tokens } from "@cascade/ui-tokens";
import { describe, expect, it } from "vitest";

describe("the colours of paper", () => {
  it.each(["day", "night"] as const)("can be read on every sheet by %s", (theme) => {
    for (const text of tokens.text)
      for (const sheet of tokens.sheets) {
        const [a, b] = [text, sheet].map((name) => tokens.color[name as "ink"][theme]) as [
          string,
          string,
        ];
        expect(contrast(a, b), `${text} on ${sheet} by ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    expect(
      contrast(tokens.color.deep[theme], tokens.color["on-deep"][theme]),
    ).toBeGreaterThanOrEqual(4.5);
  });
  it("are in the stylesheet as they are in tokens.json", () => {
    expect(
      readFileSync(new URL("../../packages/ui-tokens/css/tokens.css", import.meta.url), "utf8"),
    ).toBe(renderTokens());
  });
});

it("the night of the system and the one that is chosen are the same", () => {
  const css = readFileSync(
    path.join(import.meta.dirname, "../../apps/web/app/globals.css"),
    "utf8",
  );
  // Such a rule misses a phone that is dark by itself: use a token, or light-dark().
  expect(css).not.toMatch(/data-theme|prefers-color-scheme/);
});
