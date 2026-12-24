/**
 * @module tests/unit/structure/chat-tool-rows.test
 * @description Guards the one look of the skill, tool and turn rows of the chat.
 * @summary C21: the line and the text block have one source. C24: the theme of the Workspace
 * screen does not repaint them.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const UI = join(ROOT, "plugins/chat/src/ui");
const read = (file: string) => readFileSync(file, "utf8");

describe("the rows of the chat", () => {
  it("C21 one source for the line and the text block", () => {
    const source = read(join(UI, "theme/line.ts"));
    // A distinctive run of each string: finding it elsewhere means a copy.
    const marks = ["max-w-full min-w-0 cursor-pointer items-center", "overflow-auto whitespace-pre-wrap wrap-anywhere px-4"];
    for (const mark of marks) expect(source).toContain(mark);
    for (const name of ["skill-row", "tool", "telemetry"]) {
      const theme = read(join(UI, "components", name, "theme.ts"));
      expect(theme).toMatch(/import \{[^}]*\bchatBlock\b[^}]*\} from ["']\.\.\/\.\.\/theme\/line["']/);
      expect(theme).toMatch(/import \{[^}]*\bchatLine\b[^}]*\} from ["']\.\.\/\.\.\/theme\/line["']/);
    }
    for (const folder of readdirSync(join(UI, "components"))) {
      const files = readdirSync(join(UI, "components", folder)).filter((file) => file === "theme.ts");
      for (const file of files) {
        for (const mark of marks) expect(read(join(UI, "components", folder, file))).not.toContain(mark);
      }
    }
  });

  it("C24 the screen theme does not repaint the tool rows", () => {
    const source = read(join(UI, "components/chat/theme.ts"));
    const block = /((?:\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*))export const harnessWorkspaceToolTheme[^{]*\{([\s\S]*?)\n\};/.exec(source)!;
    const slots = [...block[2].matchAll(/^ {2}(\w+):/gm)].map((match) => match[1]);
    const painted = /^(row|subagent|body|cardContent|diffBody|diffHeader|diffPath|diffLine|diffCount)/;
    expect(slots.filter((slot) => painted.test(slot))).toEqual([]);
    for (const slot of slots) expect(block[1]).toContain(`\`${slot}\``);
  });
});
