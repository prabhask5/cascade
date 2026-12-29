// What the app can show, read from its source: every text somebody can come to see or hear, and every
// movement. A test plays the journeys and holds them against it (tests/e2e/shown.spec.ts).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const fromRoot = (name: string) => path.resolve(import.meta.dirname, "../..", name);

/** Where the app's own words are. */
const PLACES = [
  "apps/web/components",
  "apps/web/lib/client",
  "packages/shared/src",
  "packages/local/src",
];
/** The demo's own words are not the app's. */
const NOT = /components\/demo\/|shared\/src\/(api|configuration)\.ts$/;

export interface Text {
  /** As it is in the source, with `…` for what is put in. */
  words: string;
  file: string;
  /** Whether something on the page says it. */
  isIn: (text: string) => boolean;
}

const files = (dir: string): string[] =>
  readdirSync(fromRoot(dir), { recursive: true, withFileTypes: true })
    .filter((each) => each.isFile() && /\.tsx?$/.test(each.name))
    .map((each) => path.join(each.parentPath, each.name))
    .filter((each) => !NOT.test(each));

/** Attributes whose words are read, or heard. */
const READ =
  /^(title|label|aria-label|aria-valuetext|about|placeholder|alt|say|says|name|now|fresh|again|text)$/;
/** Names in the code that look like words: a style, a key, a header, the shape of a picture. */
const NAMES =
  /^(use client|en-US|en-GB|[a-z]+_[a-z_]+( [a-z]+)?|[A-Z]+_[A-Z_]+|[.#].*|\(function.*|M[\d-].*|(url|inset|color-mix|linear|translate)\(.*|data-.*|\d+px .*|\d+ \d+px .*|[A-Z]{3,}|<(path|svg|circle|rect) .*|\[\w+\] .*|TransportError|PublicKeyCredential|take over|peri|aqua|rose|lil|but|pis|apr)$/s;
const letters = (text: string) => /\p{L}{2}/u.test(text);

/** Whether a string in the source is something to read, and not a name of something in the code. */
function isRead(node: ts.Node, text: string): boolean {
  if (!letters(text) || NAMES.test(text)) return false;
  for (let at: ts.Node = node, up = node.parent; up; at = up, up = up.parent) {
    if (ts.isImportDeclaration(up) || ts.isExportDeclaration(up) || ts.isTypeNode(up)) return false;
    if (ts.isJsxAttribute(up))
      return (
        READ.test(up.name.getText()) && !/^(Icon|Picture)$/.test(up.parent.parent.tagName.getText())
      );
    if (ts.isJsxExpression(up) && !ts.isJsxAttribute(up.parent)) return true;
    if (ts.isBinaryExpression(up) && /^[!=]==?$/.test(up.operatorToken.getText())) return false;
    // (What a message is about is how it is taken back, and is not read.)
    if (
      ts.isPropertyAssignment(up) &&
      up.name.getText() === "about" &&
      /messages\.ts$/.test(node.getSourceFile().fileName)
    )
      return false;
    if (ts.isElementAccessExpression(up) && up.argumentExpression === at) return false;
    if (ts.isCaseClause(up) && up.expression === at) return false;
    if (ts.isCallExpression(up) && up.arguments.includes(at as ts.Expression)) {
      const called = up.expression.getText();
      if (
        /(querySelector|matches|closest|import|getItem|setItem|removeItem|createElement|addEventListener|Error|matchMedia|RegExp|late|keys|toLocaleString|useTransition|classList|getPropertyValue|fetch|call)\b/.test(
          called,
        )
      )
        return false;
    }
    if (ts.isNewExpression(up)) return false;
    if (ts.isStatement(up) || ts.isSourceFile(up)) break;
  }
  // Elsewhere: a sentence, or a word with a capital.
  return /^\p{Lu}/u.test(text) || /\p{L} \p{L}/u.test(text);
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

export function texts(): Text[] {
  const found = new Map<string, Text>();
  for (const file of PLACES.flatMap(files)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const add = (parts: string[]) => {
      const words = tidy(parts.join("…"));
      if (found.has(words)) return;
      const isIn = (text: string) => {
        let from = 0;
        return parts.every((part) => {
          const at = text.indexOf(part.replace(/\s+/g, " "), from);
          from = at + part.length;
          return at >= 0;
        });
      };
      found.set(words, { words, file: path.relative(fromRoot("."), file), isIn });
    };
    const look = (node: ts.Node): void => {
      if (ts.isJsxText(node)) {
        if (letters(node.text)) add([node.text.trim()]);
      } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        if (isRead(node, node.text)) add([node.text]);
      } else if (ts.isTemplateExpression(node)) {
        const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
        if (isRead(node, parts.join(" "))) add(parts);
      }
      ts.forEachChild(node, look);
    };
    look(source);
  }
  return [...found.values()];
}

/** A movement as a test can tell it: how long, by which curve, and what of the thing it moves. */
export interface Movement {
  /** The function or component that makes it, and where. */
  of: string;
  /** What the source says of it by itself; left out where it is worked out. */
  ms?: number;
  curve?: string;
  moves?: string;
}
const moving = (frames: readonly object[]): string =>
  [...new Set(frames.flatMap((each) => Object.keys(each)))]
    .filter((name) => !/^(offset|easing|composite|computedOffset)$/.test(name))
    .sort()
    .join(" ");

/** Every movement that the code makes with `move` (lib/motion.ts). */
export function movements(ms: Record<string, number>, curves: Record<string, string>): Movement[] {
  const found = new Map<string, Movement>();
  for (const file of ["apps/web/components", "apps/web/lib/client"].flatMap(files)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const number = (node: ts.Expression | undefined, otherwise: string) => {
      const text = node?.getText() ?? otherwise;
      const [, name] = /^ms\("(\w+)"\)$/.exec(text) ?? [];
      return name ? ms[name] : /^[\d_.]+$/.test(text) ? Number(text.replace(/_/g, "")) : undefined;
    };
    const curve = (node: ts.Expression | undefined) => {
      const text = node?.getText() ?? "EASE.lively";
      const [, name] = /^EASE\.(\w+)$/.exec(text) ?? [];
      return name ? curves[name] : node && ts.isStringLiteral(node) ? node.text : undefined;
    };
    const look = (node: ts.Node): void => {
      // (With less motion a movement is a short fade, and that is not another one to show.)
      if (
        ts.isIfStatement(node) &&
        node.expression.getText() === "still()" &&
        !ts.isBlock(node.thenStatement)
      )
        return node.elseStatement && look(node.elseStatement);
      if (ts.isCallExpression(node) && node.expression.getText() === "move") {
        let up: ts.Node = node;
        while (
          !ts.isFunctionDeclaration(up) &&
          !ts.isMethodDeclaration(up) &&
          !(ts.isVariableDeclaration(up) && ts.isSourceFile(up.parent.parent.parent))
        )
          up = up.parent;
        const name = (up as ts.FunctionDeclaration).name?.getText() ?? "";
        const [, frames, options] = node.arguments;
        const option = (of: string) => {
          if (!options) return undefined;
          if (!ts.isObjectLiteralExpression(options)) return null;
          const own = options.properties.find((each) => each.name?.getText() === of);
          if (own) return ts.isPropertyAssignment(own) ? own.initializer : null;
          return options.properties.some(ts.isSpreadAssignment) ? null : undefined;
        };
        const [duration, easing] = [option("duration"), option("easing")];
        const all =
          frames && ts.isArrayLiteralExpression(frames)
            ? frames.elements.map((each) =>
                ts.isObjectLiteralExpression(each) &&
                each.properties.every((one) => ts.isPropertyAssignment(one))
                  ? Object.fromEntries(each.properties.map((one) => [one.name?.getText(), 1]))
                  : null,
              )
            : [null];
        const at = `${path.relative(fromRoot("apps/web"), file)}: ${name}`;
        const took = duration === null ? undefined : number(duration, 'ms("settle")');
        const by = easing === null ? undefined : curve(easing);
        const what = all.includes(null) ? undefined : moving(all as object[]);
        const key = `${at} ${took} ${by} ${what}`;
        found.set(key, {
          of: at,
          ...(took !== undefined && { ms: took }),
          ...(by !== undefined && { curve: by }),
          ...(what !== undefined && { moves: what }),
        });
      }
      ts.forEachChild(node, look);
    };
    look(source);
  }
  return [...found.values()];
}

/** Every movement that a style names. */
export const keyframes = (): string[] => {
  const styles = [
    fromRoot("apps/web/app/globals.css"),
    ...readdirSync(fromRoot("apps/web/components"), { recursive: true, withFileTypes: true })
      .filter((each) => each.name.endsWith(".css") && each.name !== "demo.css")
      .map((each) => path.join(each.parentPath, each.name)),
  ];
  return styles.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/@keyframes ([\w-]+)/g)].map(
      (each) => each[1] as string,
    ),
  );
};
