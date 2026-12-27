/**
 * @module harness/tests/unit/frontend/harness-ui/file-preview-markdown.test
 * @summary The harness has one Markdown reader, in the core plugin: the chat and the file preview draw with it and keep none of
 * their own. What it reads is proven by `plugins/core/tests/unit/markdown.test.ts`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = path.resolve(__dirname, "../../../..");
const PREVIEW_DIR = "plugins/core/src/ui/components/harness-file-preview";
const READER_DIR = "plugins/core/src/ui/components/markdown";
const ENTRY = "@decaf-ts/harness-core/ui/markdown";
const SHELL_ENTRY = "@decaf-ts/harness-core/ui/shell";
const UI_ENTRY = "@decaf-ts/harness-core/ui";
const COMMON_ENTRY = "@decaf-ts/harness-core/ui/common";
const MENU_DIR = "plugins/core/src/ui/components/menu";

const read = (rel: string): string => readFileSync(path.join(ROOT, rel), "utf8");

/** Sources of the screens and of the plugins, without specs. */
const sources = ["src/ui", "src/frontend/src", "plugins"].flatMap((folder) =>
  readdirSync(path.join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|html)$/.test(file) && !/(^|\/)(node_modules|dist|lib|\.angular)\/|\.(spec|test|d)\.ts$/.test(file))
    .map((file) => `${folder}/${file}`)
);

describe("the one markdown reader", () => {
  it("C1 file preview uses the reader of the core plugin and keeps no private parser", () => {
    const component = read(`${PREVIEW_DIR}/harness-file-preview.component.ts`);
    const template = read(`${PREVIEW_DIR}/harness-file-preview.component.html`);

    expect(component).toMatch(/import \{[^}]*\bDcfHarnessMarkdownComponent\b[^}]*\bparseMarkdown\b[^}]*\} from "@decaf-ts\/harness-core\/ui\/markdown";/s);
    expect(component).toContain("parseMarkdown(segment.markdown)");
    expect(template).toContain("<ngx-decaf-harness-markdown");
    for (const file of readdirSync(path.join(ROOT, PREVIEW_DIR)).filter((name) => name.endsWith(".ts"))) {
      expect(read(`${PREVIEW_DIR}/${file}`)).not.toMatch(/\bfunction\s+(parseMarkdown|tokenizeInline)\b|\binterface\s+(MarkdownBlock|InlineToken)\b/);
    }

    // Raw HTML of the file enters in one place, as a string that Angular sanitizes: the component never turns the
    // sanitizer off.
    expect(template.match(/innerHTML/g)).toHaveLength(1);
    expect(template).toContain('[innerHTML]="htmlOf(');
    expect(template).not.toContain("outerHTML");
    expect(component).not.toContain("bypassSecurityTrust");
  });

  it("the reader writes no HTML string and checks every link", () => {
    const files = readdirSync(path.join(ROOT, READER_DIR)).filter((name) => /\.(ts|html)$/.test(name) && !name.endsWith(".spec.ts"));
    for (const file of files) expect({ file, html: /innerHTML|outerHTML|bypassSecurityTrust|insertAdjacentHTML/.test(read(`${READER_DIR}/${file}`)) }).toEqual({ file, html: false });
    const template = read(`${READER_DIR}/markdown.component.html`);
    expect(template.match(/\[href\]=/g)).toHaveLength(template.match(/noopener noreferrer/g)!.length);
    expect(read(`${READER_DIR}/parse.ts`)).toContain("isSafeMarkdownHref(url)");
  });

  it("nothing else reads markdown, and neither the reader nor the menu imports a screen", () => {
    const parsers = /from ["'](mdast-util-[^"']+|micromark[^"']*|marked|markdown-it|remark[^"']*)["']/;
    expect(sources.filter((file) => file.startsWith(`${READER_DIR}/`)).length).toBeGreaterThan(5);
    expect(sources.filter((file) => parsers.test(read(file)))).toEqual([`${READER_DIR}/parse.ts`]);
    expect(sources.filter((file) => /parseChatMarkdown|ngx-decaf-harness-chat-markdown/.test(read(file)))).toEqual([]);
    expect(existsSync(path.join(ROOT, "plugins/chat/src/shared/markdown.ts"))).toBe(false);
    // `src/ui` imports the entry and `@decaf-ts/harness-core/ui` imports `src/ui`: anything of it here would close a cycle.
    const entries = sources.filter((file) => [READER_DIR, MENU_DIR].some((dir) => file.startsWith(`${dir}/`)) && !file.endsWith(".stories.ts"));
    expect(entries).toContain(`${MENU_DIR}/menu.component.ts`);
    expect(entries.filter((file) => /from ["'](@harness\/|@decaf-ts\/harness|\.\.\/)/.test(read(file)))).toEqual([]);
    const taken = (files: string[]): string[] =>
      [...new Set(files.flatMap((file) => [...read(file).matchAll(/from ["'](@decaf-ts\/harness-core[^"']*)["']/g)].map(([, from]) => from)))].sort();
    const fromUi = sources.filter((file) => file.startsWith("src/ui/"));
    const isStory = (file: string): boolean => file.startsWith("src/ui/stories/");
    // The screens take the core entry and its common entry; the story pages also stand in for the server, through the shell entry.
    expect(taken(fromUi.filter((file) => !isStory(file)))).toEqual([UI_ENTRY, COMMON_ENTRY]);
    expect(taken(fromUi.filter(isStory))).toEqual([UI_ENTRY, COMMON_ENTRY, SHELL_ENTRY]);
  });
});
