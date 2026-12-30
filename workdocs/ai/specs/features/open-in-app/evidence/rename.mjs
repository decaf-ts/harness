/**
 * Slice 4: open-with becomes open-in-app, in names of folders and files and in texts. Run ONCE, from the root of the
 * repository, after slices 1 to 3: node workdocs/ai/specs/features/open-in-app/evidence/rename.mjs
 * With --left it writes nothing and prints what still has the old name, but for what is meant to keep it; exit 1 when there is any.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const OLD = /open-with|openWith|OpenWith|OPEN_WITH|Open-with/;
const rename = (text) =>
  text
    .replace(/OpenWithApp(?=s?(Row|Response)?\b)/g, "OpenInApp") // not OpenInAppApp
    .replace(/OPEN_WITH_APP_ID/g, "OPEN_IN_APP_ID")
    .replace(/openWithApps/g, "openInApps")
    .replace(/OPEN_WITH/g, "OPEN_IN_APP")
    .replace(/OpenWith/g, "OpenInApp")
    .replace(/openWith/g, "openInApp")
    .replace(/Open-with/g, "Open-in-app")
    .replace(/open-with/g, "open-in-app");

/** Never read nor written: secrets, the lock (lock.mjs), and the records and skills, which slice 5 corrects by hand. */
const OUT = /^(\.env|package-lock\.json$|workdocs\/ai\/|upstream\/)/;
/** Here the old words are not the name of the plugin: an example row of the menu, and an application id. */
const KEEP = /^(plugins\/core\/src\/ui\/components\/menu\/|tests\/unit\/plugins\/workspaces\/workspace-settings\.test\.ts$)/;
/** In the files plugin "Open with" is a row of its menu; only the address, the plugin and its button change. */
const FILES = /^plugins\/files\//;
const inFiles = (text) =>
  text.replace(/open-with(?=\\?\/(apps|launch))/g, "open-in-app").replace(/ngx-decaf-harness-open-with-button/g, "ngx-decaf-harness-open-in-app-button")
    .replace(/open-with(?= plugin)/g, "open-in-app");
/** Lines that must go on saying the old name: the template of the environment, which this task does not open, and the old name in what is stored. */
const LINE = /expect\(template\)|"@decaf-ts\/harness-open-with", "@decaf-ts\/harness-open-in-app"|const old = "@decaf-ts\/harness-open-with"|const oldAddress = "\/open-with\/apps"/;

const convert = (file, text) =>
  FILES.test(file) ? inFiles(text) : text.split("\n").map((line) => (LINE.test(line) ? line : rename(line))).join("\n");
const candidates = () =>
  git("ls-files").split("\n").filter((file) => file && !OUT.test(file) && !KEEP.test(file) && existsSync(file) && lstatSync(file).isFile() && !/\.(png|gz|tgz|enc|ico|woff2?)$/.test(file));

if (process.argv.includes("--left")) {
  const left = candidates().flatMap((file) => {
    const text = readFileSync(file, "utf8");
    return OLD.test(file) || convert(file, text) !== text ? [file] : [];
  });
  console.log(left.join("\n") || "nothing left");
  process.exit(left.length ? 1 : 0);
}

if (!existsSync("plugins/open-with/package.json")) throw new Error("plugins/open-with is not here: the rename was done");
// The whole folder in one move: its ignored dist and node_modules go with it, and no empty plugin folder stays behind.
git("mv", "plugins/open-with", "plugins/open-in-app");
git("mv", "tests/unit/plugins/open-with", "tests/unit/plugins/open-in-app");
for (const file of candidates()) {
  if (!OLD.test(file)) continue;
  mkdirSync(dirname(rename(file)), { recursive: true });
  git("mv", file, rename(file));
}
for (const file of candidates()) {
  const text = readFileSync(file, "utf8");
  const next = convert(file, text);
  if (next !== text) {
    writeFileSync(file, next);
    console.log(file);
  }
}
