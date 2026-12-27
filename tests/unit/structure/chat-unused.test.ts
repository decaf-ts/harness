/**
 * @module harness/tests/unit/structure/chat-unused.test
 * @summary What is left of `src/ui/agent`: nothing outside imports it, and `UNUSED.md` lists exactly what is there.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const AGENT = "src/ui/agent";
const COMPOSER = "plugins/files/src/ui/undrawn/at-file-composer";
const DECISIONS = "plugins/core/src/ui/undrawn/harness-decisions";
const REWIND_CONFIRM = "plugins/core/src/ui/undrawn/harness-rewind-confirm";

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
/** The files of a folder; a folder with no file, as a move leaves behind, is nothing. */
const filesUnder = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1));

/** What one entry of the list names: a component folder, or a file elsewhere in the agent folder. */
const unitOf = (file: string): string => file.match(new RegExp(`^${AGENT}/components/[^/]+`))?.[0] ?? file;

describe("what is left of the agent folder", () => {
  it("C36 the agent folder holds only what UNUSED.md lists", () => {
    const sources = execFileSync("git", ["ls-files", "src", "plugins/*/src", "tests"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter((file) => /\.(ts|mjs)$/.test(file) && !file.startsWith(`${AGENT}/`) && !file.startsWith("tests/fixtures/") && existsSync(join(ROOT, file)));
    expect(sources.length).toBeGreaterThan(500);
    const reaches = (file: string): boolean =>
      [...read(file).matchAll(/(?:^\s*(?:import|export)\b[^;'"]*?\bfrom\s*|^\s*import\s*|\bimport\(\s*)["']([^"'\n]+)["']/gm)].some(
        ([, specifier]) =>
          specifier === "@harness/agent" ||
          specifier.startsWith("@harness/agent/") ||
          (specifier.startsWith(".") && `${join(dirname(file), specifier)}/`.startsWith(`${AGENT}/`))
      );
    expect(sources.filter(reaches)).toEqual([]);

    const list = read(`${AGENT}/UNUSED.md`);
    const left = [...new Set(filesUnder(AGENT).map(unitOf)), COMPOSER, DECISIONS, REWIND_CONFIRM];
    const entries = [...list.matchAll(/^- `((?:src|tests|plugins)\/[^`]+)`$/gm)].map((match) => match[1]);
    expect([...entries].sort()).toEqual([...left].sort());

    const named = [...list.matchAll(/`((?:src|tests|plugins|workdocs)\/[^`*<]+)`/g)].map((match) => match[1]);
    expect(named.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
  });
});
