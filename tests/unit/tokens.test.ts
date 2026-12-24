import { readFileSync } from "node:fs";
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
