/**
 * @module harness/tests/unit/structure/chat-move.test
 * @summary The move of the chat into its plugin: the folders, names and exports, and what the move kept.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { ESLint } from "eslint";
import { MOVED_FROM } from "../frontend/harness-ui/chat-moved-folders";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
/** The commit before the move. */
const BEFORE_MOVE = "426ca7f9";
const CHAT = "plugins/chat/src/ui/components";
const SCREEN = "plugins/workspaces/src/ui/components/chat";
/** The screen is two components since the split: what moved there is now held by both. */
const SPLIT = `${CHAT}/chat`;
/** `/context` finds the meter by its hook from here. */
const SLASH = "plugins/chat/src/ui/services/slash.controller.ts";

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const git = (...args: string[]): string => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const filesAt = (commit: string, folder: string): string[] => git("ls-tree", "-r", "--name-only", commit, "--", folder).split("\n").filter(Boolean);
const filesIn = (folder: string): string[] => readdirSync(join(ROOT, folder)).map((file) => `${folder}/${file}`);

const pascal = (name: string): string => name.replace(/(^|-)(\w)/g, (_match, _dash, letter: string) => letter.toUpperCase());
/** The 25 chat components (the Markdown reader and the code block are now of the core plugin): every moved folder but the workspace screen. */
const COMPONENTS = Object.keys(MOVED_FROM).filter((folder) => folder !== SCREEN).map((folder) => folder.slice(CHAT.length + 1));

/** What a component was called before the move; the skill row kept its name. */
const oldNames = (folder: string): { className: string; tag: string } => {
  const old = MOVED_FROM[folder].split("/").pop() as string;
  const prefix = old.startsWith("harness-") ? "Dcf" : "DcfChat";
  const className = old.startsWith("chat-") ? `Dcf${pascal(old)}Component` : `${prefix}${pascal(old)}Component`;
  // Two of the old classes took no `Dcf` prefix.
  const bare = old === "harness-at-file-picker" || old === "harness-workspace-chat";
  return { className: bare ? `${pascal(old)}Component` : className, tag: `ngx-decaf-${old}` };
};

describe("the move of the chat into its plugin", () => {
  it("C10 the 25 chat components have the folder, class, tag and export of the plan", () => {
    expect(COMPONENTS).toHaveLength(25);
    const entry = read("plugins/chat/src/ui/public-api.ts");
    for (const name of COMPONENTS) {
      const file = `${CHAT}/${name}/${name}.component.ts`;
      const source = read(file);
      expect(source).toMatch(new RegExp(`export class DcfHarnessChat${pascal(name)}Component\\b`));
      expect(source).toMatch(new RegExp(`selector:\\s*["']ngx-decaf-harness-chat-${name}["']`));
      expect(entry).toContain(`export * from "./components/${name}/${name}.component";`);
    }
  });

  it("C11 no file names an old chat tag or class", () => {
    const old = Object.keys(MOVED_FROM)
      .filter((folder) => !folder.endsWith("/skill-row"))
      .flatMap((folder) => Object.values(oldNames(folder)));
    // The Markdown reader and the code block left the chat afterwards. Written in two parts: this file is one of those searched.
    old.push(...["DcfChat" + "MarkdownComponent", "ngx-decaf-chat" + "-markdown"]);
    old.push(...["DcfChat" + "CodeBlockComponent", "ngx-decaf-chat" + "-code-block"]);
    expect(old).toHaveLength(54);
    const named = new RegExp(`(?<![\\w-])(${old.join("|")})(?![\\w-])`, "i");
    // A regular expression written in a test reads `\bName`: the letter before the name is not part of it.
    const files = git("ls-files", "src", "plugins/*/src", "tests")
      .split("\n")
      .filter((file) => /\.(ts|html|scss|css|mjs)$/.test(file) && !file.startsWith("tests/fixtures/") && existsSync(join(ROOT, file)));
    expect(files.length).toBeGreaterThan(500);
    expect(files.filter((file) => named.test(read(file).replace(/\\b/g, " ")))).toEqual([]);
  });

  it("C13 the moved specs hold at least the tests they had", () => {
    const count = (source: string): number => source.match(/^\s*(it|test)(\.each\([\s\S]*?\))?\(/gm)?.length ?? 0;
    const moved = git("diff", "-M", "--name-status", "--diff-filter=R", BEFORE_MOVE, "--")
      .split("\n")
      .map((line) => line.split("\t"))
      .filter(([, from]) => from?.endsWith(".spec.ts"));
    expect(moved.length).toBeGreaterThan(30);
    const screenSpecs = [`${SCREEN}/chat.component.spec.ts`, `${SPLIT}/chat.component.spec.ts`];
    const now = (from: string, to: string): number =>
      from.startsWith(`${MOVED_FROM[SCREEN]}/`) ? screenSpecs.reduce((total, file) => total + count(read(file)), 0) : count(read(to));
    expect(moved.filter(([, from, to]) => now(from, to) < count(git("show", `${BEFORE_MOVE}:${from}`)))).toEqual([]);
  });

  it("C15 no moved folder lost a data-testid hook", () => {
    const hooks = (files: string[], source: (file: string) => string): number =>
      files
        .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"))
        .reduce((total, file) => total + (source(file).match(/data-testid/g)?.length ?? 0), 0);
    // The second failure card of a turn was removed on purpose (one card, in the chat): only its two hooks are gone.
    const removed = /data-testid="turn-(error|retry)"/g;
    for (const [folder, old] of Object.entries(MOVED_FROM)) {
      const before = filesAt(BEFORE_MOVE, old);
      expect({ old, files: before.length > 0 }).toEqual({ old, files: true });
      expect({ folder, kept: hooks(folder === SCREEN ? [...filesIn(folder), ...filesIn(SPLIT), SLASH] : filesIn(folder), read) >= hooks(before, (file) => git("show", `${BEFORE_MOVE}:${file}`).replace(removed, "")) }).toEqual({ folder, kept: true });
    }
  });

  it("C12 import rules between src/ui and the chat plugin", async () => {
    const lint = async (config: string, file: string, specifier: string, dynamic = false): Promise<boolean> => {
      const eslint = new ESLint({ cwd: join(ROOT, config, ".."), overrideConfigFile: join(ROOT, config) });
      const [result] = await eslint.lintText(dynamic ? `export const y = () => import("${specifier}");` : `import { x } from "${specifier}";\nexport const y = x;`, { filePath: join(ROOT, file) });
      return result.messages.some((message) => message.ruleId === (dynamic ? "no-restricted-syntax" : "no-restricted-imports"));
    };
    const ui = "src/ui/stories/probe.ts";
    expect(await lint("eslint.config.js", ui, "@decaf-ts/harness-chat/ui")).toBe(true);
    expect(await lint("eslint.config.js", ui, "@decaf-ts/harness-chat/ui/shell")).toBe(false);
    expect(await lint("eslint.config.js", ui, "@decaf-ts/harness-chat/shared")).toBe(false);
    for (const frozen of ["src/ui/agent/probe.ts", "plugins/files/src/ui/undrawn/at-file-composer/probe.ts"]) {
      expect(await lint("eslint.config.js", frozen, "@decaf-ts/harness-chat/ui")).toBe(false);
      expect(await lint("eslint.config.js", frozen, "@decaf-ts/harness-chat/shared")).toBe(false);
    }
    for (const dynamic of [false, true]) {
      expect(await lint("eslint.config.js", ui, "../../../../plugins/chat/src/ui/public-api", dynamic)).toBe(true);
      expect(await lint("eslint.config.js", ui, "../../../../plugins/chat/src/backend/bundle", dynamic)).toBe(true);
      expect(await lint("eslint.config.js", ui, "../../../../plugins/chat/src/shared/types", dynamic)).toBe(false);
    }
    expect(await lint("eslint.config.js", ui, "@decaf-ts/harness-chat/ui", true)).toBe(true);
    expect(await lint("eslint.config.js", ui, "@decaf-ts/harness-chat/shared", true)).toBe(false);
    const chat = `${CHAT}/tool/probe.ts`;
    const config = "plugins/chat/eslint.config.js";
    expect(await lint(config, chat, "../../../backend/bundle")).toBe(true);
    expect(await lint(config, chat, "../../../../../../src/frontend/src/app/app.config")).toBe(true);
    expect(await lint(config, chat, "../../../shared/types")).toBe(false);
    for (const dynamic of [false, true]) {
      expect(await lint(config, chat, "../../../../../git/src/backend/bundle", dynamic)).toBe(true);
    }
    expect(await lint(config, chat, "@decaf-ts/harness-chat/backend")).toBe(true);
    expect(await lint(config, chat, "@decaf-ts/harness-files/backend")).toBe(true);
    expect(await lint(config, chat, "@decaf-ts/harness-files/backend", true)).toBe(true);
    expect(await lint(config, chat, "../../../backend/bundle", true)).toBe(true);
    expect(await lint(config, chat, "@decaf-ts/harness-files/ui", true)).toBe(false);
  });

  it("C17 provider marks come from the shared contracts of the chat", () => {
    for (const file of ["plugins/providers/src/ui/components/list/list.component.ts", "plugins/providers/src/cli/ui/components/accordion/accordion.component.ts"]) {
      expect(read(file)).toMatch(/import \{ resolveProviderMark \} from ["']@decaf-ts\/harness-chat\/shared["'];/);
    }
    expect(read(`${CHAT}/model-selector/model-selector.component.ts`)).toMatch(/import \{[^}]*\bresolveProviderMark\b[^}]*\} from ["'](\.\.\/)+shared\/providerMark["'];/);
  });
});
