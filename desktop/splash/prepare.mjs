/**
 * Builds the opening window into `dist` for the tests and for the package.
 *
 * Copies the page files, the harness token stylesheet, the frontend logo and,
 * when the repository carries them, the Montserrat faces. The page falls back
 * to the system font when the faces are absent.
 */
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const dist = path.join(here, "dist");

const pageFiles = ["index.html", "splash.css", "splash.js", "texts.js", "glow-noise.png", "glow-noise@2x.png"];
const sources = [
  [path.join(repoRoot, "plugins/core/src/ui/styles/tokens.css"), "tokens.css"],
  [path.join(repoRoot, "src/frontend/src/assets/harness/icons/decaf.svg"), "decaf.svg"],
];
const fonts = ["montserrat-light.woff2", "montserrat-regular.woff2", "montserrat-medium.woff2"].map((name) => [
  path.join(repoRoot, "src/frontend/src/theme", name),
  name,
]);

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const name of pageFiles) await cp(path.join(here, name), path.join(dist, name));
for (const [from, to] of sources) await cp(from, path.join(dist, to));
for (const [from, to] of fonts) {
  try {
    await cp(from, path.join(dist, to));
  } catch {
    /* no Montserrat file in the repository: the page uses the system font */
  }
}
