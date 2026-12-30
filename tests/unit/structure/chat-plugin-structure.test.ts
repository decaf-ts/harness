/**
 * @module harness/tests/unit/structure/chat-plugin-structure.test
 * @summary The chat is the plugin `chat`: what the rest of the repository may name of it.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../support/ui-folders";

const ROOT = resolve(__dirname, "../../..");

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");
const sources = (folder: string, pattern = /\.ts$/): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((file) => `${folder}/${file}`)
    .filter((file) => pattern.test(file) && !/node_modules|\/dist\/|\.d\.ts$/.test(file));

const APP = "src/frontend/src/app";

/** Folders the `@source` lines of the global stylesheet read, as absolute paths with a closing slash. */
const sourcedFolders = (): string[] =>
  [...read("src/frontend/src/tailwind.css").matchAll(/^@source "(.+?)\*\*\//gm)].map(
    ([, folder]) => resolve(ROOT, "src/frontend/src", folder) + "/"
  );

/** Class names with a rule in a stylesheet. */
const ruledClasses = (css: string): Set<string> =>
  new Set(
    [...css.matchAll(/\.((?:\\[0-9a-f]{1,6} ?|\\.|[\w-])+)/g)].map(([, name]) =>
      name
        .replace(/\\([0-9a-f]{1,6}) ?/g, (_match, code) => String.fromCodePoint(parseInt(code, 16)))
        .replace(/\\(.)/g, "$1")
    )
  );

/** The classes of the string values of a theme file; `dcf-` hooks and the `group`/`peer` markers have no rule. */
const themeClasses = (file: string): string[] => {
  const classes: string[] = [];
  const visit = (node: ts.Node): void => {
    // The icon names and their glyphs are data of the icon theme file, not classes.
    if (ts.isVariableDeclaration(node) && /(_NAMES|Glyphs)$/.test(node.name.getText())) return;
    // Keys and the icon of a tool state are not classes either.
    if (ts.isPropertyAssignment(node)) {
      if (node.name.getText() !== "statusIcon") visit(node.initializer);
      return;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      classes.push(...node.text.split(/\s+/).filter((name) => name && !/^(dcf-|(group|peer)(\/|$))/.test(name)));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true));
  return classes;
};

/** What the themes ask for and the application does not compile: a folder no `@source` reads, or a class with no rule. */
const unstyled = (themes: string[], ruled: Set<string>): string[] => {
  const folders = sourcedFolders();
  return themes.flatMap((file) => [
    ...(folders.some((folder) => file.startsWith(folder)) ? [] : [`${relative(ROOT, file)}: no @source`]),
    ...themeClasses(file)
      .filter((name) => !ruled.has(name))
      .map((name) => `${relative(ROOT, file)}: ${name}`),
  ]);
};

describe("chat plugin structure", () => {
  let compiled: Set<string> | undefined;
  const ruled = (): Set<string> =>
    (compiled ??= ruledClasses(
      execFileSync(process.execPath, [join(ROOT, "tests/unit/frontend/harness-ui/compile-global-styles.mjs")], {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
      })
    ));

  it("C2 src/ui and the other plugins name no chat service nor chat screen class", () => {
    const others = uiFolders().filter((folder) => folder !== "src/ui" && folder !== "plugins/chat/src/ui");
    // The Workspace binding of the chat is the one place that drives it.
    const binding = /^plugins\/workspaces\/src\/ui\/components\/chat\/chat\.component(\.spec)?\.ts$/;
    const files = ["src/ui/stories", "src/ui/testing", ...others].flatMap((folder) => sources(folder)).filter((file) => !binding.test(file));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => /AgentChatService|DcfAgentChatComponent/.test(read(file)))).toEqual([]);
  });

  it("C4 no file outside the chat imports the fallback pipe from it", () => {
    const others = uiFolders().filter((folder) => folder !== "src/ui" && folder !== "plugins/chat/src/ui");
    const files = ["src/ui/stories", "src/ui/testing", ...others].flatMap((folder) => sources(folder));
    const fromChat = /import\s*(type\s*)?\{[^}]*\bAgentTranslateFallbackPipe\b[^}]*\}\s*from\s*["'](@harness\/agent|(\.\.\/)+agent[^"']*|@decaf-ts\/harness-chat[^"']*)["']/;
    expect(files.filter((file) => fromChat.test(read(file)))).toEqual([]);
  });

  it("C8 only app.config and the two transports name the chat plugin", () => {
    const allowed = [
      `${APP}/app.config.ts`,
      `${APP}/transport/harness-agent-chat.transport.ts`,
      `${APP}/transport/harness-agent-command.transport.ts`,
      `${APP}/plugins/plugins.generated.ts`,
    ];
    const naming = sources(APP)
      .filter((file) => !file.endsWith(".spec.ts"))
      .filter((file) => /["']@decaf-ts\/harness-chat(\/[^"']*)?["']/.test(read(file)));
    expect(naming.filter((file) => !allowed.includes(file))).toEqual([]);
    expect(read(`${APP}/plugins/plugins.generated.ts`)).toContain("new ChatPlugin()");
  });

  it("C9 the compiled stylesheet holds every class of the chat and workspaces themes", () => {
    const themes = ["plugins/chat/src/ui", "plugins/workspaces/src/ui"].flatMap((folder) => {
      const found = sources(folder, /(^|\/)theme(\.ts|\/[^/]+\.ts)$/).filter((file) => !file.endsWith(".spec.ts"));
      // Each of the two plugins must have a theme covered, or its half of the check proves nothing.
      expect({ folder, themes: found.length > 0 }).toEqual({ folder, themes: true });
      return found.map((file) => join(ROOT, file));
    });
    expect(unstyled(themes, ruled())).toEqual([]);
  });

  it("C9 a theme outside the sources is reported", () => {
    const theme = join(mkdtempSync(join(tmpdir(), "chat-theme-")), "components/x/theme.ts");
    mkdirSync(dirname(theme), { recursive: true });
    writeFileSync(theme, 'export const xTheme = { root: "flex max-h-[9173px]" };\n');
    const reported = unstyled([theme], ruled());
    expect(reported).toEqual([
      `${relative(ROOT, theme)}: no @source`,
      `${relative(ROOT, theme)}: max-h-[9173px]`,
    ]);
  });
});
