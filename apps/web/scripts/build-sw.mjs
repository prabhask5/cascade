// Bundles sw/sw.ts into public/sw.js and writes in what it keeps: the shell of the app, every
// file of the build, the fonts, the worker and the icons.
// Runs after `next build`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { build } from "esbuild";

const web = resolve(import.meta.dirname, "..");
const files = (dir, test) => {
  const root = resolve(web, dir);
  return readdirSync(root, { recursive: true })
    .map((name) => resolve(root, String(name)))
    .filter((file) => statSync(file).isFile() && test.test(file));
};

// Every page that was built as a static shell.
const app = resolve(web, ".next/server/app");
const shells = files(".next/server/app", /\.html$/)
  .map((file) => `/${relative(app, file).replace(/\.html$/, "")}`)
  .filter((path) => !path.split("/").some((part) => part.startsWith("_")))
  .map((path) => (path === "/index" ? "/" : path))
  // Setting up is done with the server, and is not kept for when it is away.
  .filter((path) => path !== "/setup" && !path.startsWith("/demo"));

const statics = files(".next/static", /\.(js|css)$/).map(
  (file) => `/demo/_next/static/${relative(resolve(web, ".next/static"), file)}`,
);
const inPublic = (dir, test) =>
  files(`public/${dir}`, test).map((file) => `/${relative(resolve(web, "public"), file)}`);

await build({
  entryPoints: [resolve(web, "sw/sw.ts")],
  outfile: resolve(web, "public/sw.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2022"],
  legalComments: "none",
  define: {
    __BUILD__: JSON.stringify(readFileSync(resolve(web, ".next/BUILD_ID"), "utf8").trim()),
    __SHELLS__: JSON.stringify(shells),
    __FILES__: JSON.stringify([
      ...statics,
      ...inPublic("demo/fonts", /\.woff2$/).filter((file) => !file.includes("inter")),
      ...inPublic("demo/workers", /\.js$/),
      ...inPublic("demo/icons", /\.png$/),
      ...inPublic("demo/pictures", /\.svg$/),
      "/demo/board/b-tal.webp",
      "/demo/app.webmanifest",
    ]),
    __DEMO__: JSON.stringify([
      "/demo",
      "/demo/demo.webmanifest",
      ...inPublic("demo/board", /\.webp$/),
    ]),
  },
});
console.info(`[sw] ${shells.length} shells, ${statics.length} build files`);
