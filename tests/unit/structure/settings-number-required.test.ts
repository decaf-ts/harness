/**
 * @module harness/tests/unit/structure/settings-number-required
 * @description Every editable number of a settings model is `@required()`: a blank number must fail validation
 * instead of saving 0 or being dropped, so removing the decorator from any field must fail a test.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Settings models drawn by settings pages (timestamps and read-only projections are not edited numbers). */
const MODELS = [
  "plugins/core/src/shared/models/GeneralSettings.ts",
  "plugins/browser/src/shared/models/BrowserSettings.ts",
  "plugins/memory/src/shared/models/MemorySettings.ts",
  "plugins/modlens/src/shared/models/ModlensSettings.ts",
  "plugins/side-panel/src/shared/models/SidePanelSettings.ts",
  "plugins/terminal/src/shared/models/TerminalSettings.ts",
  "plugins/workflow/src/shared/models/WorkflowPreferences.ts",
  "plugins/workspaces/src/shared/models/WorkspaceSettings.ts",
  "plugins/webhook/src/shared/models/WebhookSettingsForm.ts",
  "plugins/dummy/src/shared/models/DummySettings.ts",
  "src/shared/settings/SkillSettings.ts",
  "plugins/files/src/shared/models/FilesSettings.ts",
];

const TIMESTAMPS = new Set(["updatedAt", "createdAt", "expiresAt", "revision"]);

interface EditableNumber {
  readonly field: string;
  readonly required: boolean;
}

function editableNumbers(file: string): EditableNumber[] {
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), "utf8"), ts.ScriptTarget.Latest, true);
  const found: EditableNumber[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && node.name) {
      for (const member of node.members) {
        if (!ts.isPropertyDeclaration(member)) continue;
        const name = member.name.getText(source);
        if (TIMESTAMPS.has(name)) continue;
        const decorators = (ts.getDecorators(member) ?? []).map((decorator) => decorator.getText(source));
        const ui = decorators.find((text) => /type:\s*["']number["']/.test(text));
        if (!ui || /readonly:\s*true/.test(ui)) continue;
        found.push({ field: `${node.name.text}.${name}`, required: decorators.some((text) => /^@required\s*\(/.test(text)) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("number fields of the settings models", () => {
  const fields = MODELS.flatMap(editableNumbers);

  it("finds the settings numbers it guards", () => {
    expect(fields.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fields.map(({ field, required }) => [field, required] as const))("%s is required", (_field, required) => {
    expect(required).toBe(true);
  });
});
