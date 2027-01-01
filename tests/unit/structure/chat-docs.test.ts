/**
 * @module harness/tests/unit/structure/chat-docs.test
 * @summary The documents, the component READMEs and the browser suites name the chat where it is today.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { MOVED_FROM } from "../frontend/harness-ui/chat-moved-folders";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const tracked = (...paths: string[]): string[] =>
  execFileSync("git", ["ls-files", ...paths], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter((file) => file && existsSync(join(ROOT, file)));

const pascal = (name: string): string => name.replace(/(^|-)(\w)/g, (_match, _dash, letter: string) => letter.toUpperCase());
/** The skill row kept its class and tag: only its folder is old. */
const OLD = Object.values(MOVED_FROM).flatMap((folder) => {
  const old = folder.split("/").pop() as string;
  const path = folder.replace(/^src\/ui\//, "");
  if (old === "skill-row") return [path];
  const bare = old === "harness-at-file-picker" || old === "harness-workspace-chat";
  const prefix = bare ? "" : "Dcf";
  return [path, `ngx-decaf-${old}`, `${prefix}${pascal(old)}Component`];
});
const named = new RegExp(`(?<![\\w-])(${OLD.join("|")})(?![\\w-])`, "g");
/** A regular expression written in a test reads `\bName`: the letter before the name is not part of it. */
const oldNamesIn = (file: string): string[] => [...new Set(read(file).replace(/\\b/g, " ").match(named) ?? [])];

describe("the documents of the chat plugin", () => {
  it("C37 the documents name the chat plugin", () => {
    const documents = [
      "AGENTS.md",
      "workdocs/ai/design/DESIGN.md",
      "plugins/chat/AGENTS.md",
      ...tracked("workdocs/ai/skills/harness-ui-components", "workdocs/ai/skills/harness-plugin"),
    ];
    expect(documents.length).toBeGreaterThan(8);
    expect(documents.map((file) => ({ file, old: oldNamesIn(file) })).filter(({ old }) => old.length)).toEqual([]);
    expect(read("PARITY.md")).toMatch(/## Chat plugin\n\n- \*\*Added:\*\* `@decaf-ts\/harness-chat` \(`plugins\/chat`/);
    expect(read("workdocs/ai/skills/harness-ui-components/SKILL.md")).toContain("plugins/chat");
  });

  it("C38 every chat component README names its tag", () => {
    for (const folder of Object.keys(MOVED_FROM)) {
      const [, plugin] = folder.split("/");
      const component = read(`${folder}/${folder.split("/").pop()}.component.ts`);
      const tag = component.match(/selector:\s*["']([^"']+)["']/)?.[1] as string;
      expect(tag).toMatch(new RegExp(`^ngx-decaf-harness-${plugin}`));
      expect({ folder, named: read(`${folder}/README.md`).includes(tag), old: oldNamesIn(`${folder}/README.md`) }).toEqual({ folder, named: true, old: [] });
    }
  });

  it("C39 e2e files are valid and name no old chat tag", () => {
    const files = tracked("tests/e2e", "tests/parity").filter((file) => /\.(ts|mjs)$/.test(file));
    expect(files).toContain("tests/parity/transcript-parity.mjs");
    expect(files).toContain("tests/parity/contract/plugin-contract.test.ts");
    for (const file of files) {
      const { diagnostics = [] } = ts.transpileModule(read(file), {
        fileName: file,
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true, allowJs: true },
      });
      const errors = diagnostics.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
      expect({ file, errors, old: oldNamesIn(file) }).toEqual({ file, errors: [], old: [] });
    }
  });
});
