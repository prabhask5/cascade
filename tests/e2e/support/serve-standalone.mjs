// Serves the production standalone build the way the Docker image does: `node … <port>`.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const web = resolve(import.meta.dirname, "../../../apps/web");
const standalone = resolve(web, ".next/standalone/apps/web");
if (!existsSync(resolve(standalone, "server.js"))) {
  console.error("No standalone build found. Run `pnpm build` first.");
  process.exit(1);
}

// The standalone output leaves out the static files; copy them in once per build.
const build = readFileSync(resolve(web, ".next/BUILD_ID"), "utf8");
const copied = resolve(standalone, ".next/static-copied");
if (!existsSync(copied) || readFileSync(copied, "utf8") !== build) {
  cpSync(resolve(web, ".next/static"), resolve(standalone, ".next/static"), { recursive: true });
  cpSync(resolve(web, "public"), resolve(standalone, "public"), { recursive: true });
  writeFileSync(copied, build);
}

// How a server ended that stopped by itself, for the tests that then find nobody there.
const port = process.argv[2] ?? "3100";
const ended = resolve(import.meta.dirname, `../../.tmp/server-${port}-ended.txt`);
rmSync(ended, { force: true });
const child = spawn(process.execPath, ["server.js"], {
  cwd: standalone,
  stdio: ["inherit", "inherit", "pipe"],
  env: { ...process.env, PORT: port, HOSTNAME: "127.0.0.1" },
});
let last = "";
child.stderr.on("data", (said) => {
  process.stderr.write(said);
  last = (last + said).slice(-2000);
});
let stopping = false;
const stop = () => {
  stopping = true;
  child.kill("SIGTERM");
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
child.on("exit", (code, signal) => {
  if (!stopping) {
    const how = `code ${code}, signal ${signal ?? "none"}`;
    console.error(`[server] stopped by itself: ${how}`);
    mkdirSync(dirname(ended), { recursive: true });
    writeFileSync(ended, `${how}\n${last}`);
  }
  process.exit(code ?? (stopping ? 0 : 1));
});
