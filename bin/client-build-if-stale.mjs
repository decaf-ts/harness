/**
 * Builds the client page served by remote control (`build/client/browser`) when it is missing or
 * older than the frontend, shared and plugin UI sources. `pretest:integration` runs it so a fresh
 * clone passes the two remote suites without a separate `npm run build:client`.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { isStale } from "./stale-builds.mjs";

const ROOT = join(import.meta.dirname, "..");
const IGNORED = /(^|\/)(node_modules|dist|\.angular|build)(\/|$)|\.(spec|test)\.[cm]?[jt]s$|\.md$/;

/** @param {string} path - a file or folder. @returns {string[]} the source files. */
function files(path) {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return IGNORED.test(path) ? [] : [path];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) => [
    join(ROOT, "plugins", entry.name, "src/ui"),
    join(ROOT, "plugins", entry.name, "src/shared"),
  ]);
const sources = [
  ...files(join(ROOT, "src/frontend/src")),
  ...files(join(ROOT, "src/frontend/angular.json")),
  ...files(join(ROOT, "src/frontend/icons-sprites.keep.txt")),
  ...files(join(ROOT, "src/frontend/tsconfig.app.json")),
  ...files(join(ROOT, "src/shared")),
  ...plugins.flatMap(files),
];
const outputs = [join(ROOT, "build/client/browser/index.html")];

if (isStale({ sources, outputs })) {
  const result = spawnSync("npm", ["run", "build:client"], { cwd: ROOT, stdio: "inherit" });
  process.exit(result.status ?? 1);
}
