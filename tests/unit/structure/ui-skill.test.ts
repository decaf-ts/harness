/**
 * @module harness/tests/unit/structure/ui-skill.test
 * @description The harness UI skill (`workdocs/ai/skills/harness-ui`) stays true to the code: the generated
 * `api.json`, `INDEX.md` and README API tables are current, each of the ten shared components has its guide,
 * and every plugin template, layout model and README example binds only inputs and outputs the components
 * declare. The checker learns the harness directives, tooltip and position marks, so those are not reported.
 * The pending table lists the cases kept as they are; it only goes down: an issue resolved without removing
 * its row fails the test.
 */
import { describe, expect, it } from "vitest";
import {
  checkWorkspace,
  learnedNames,
  readApi,
  readConfig,
  scanHtml,
  validateGenerated,
} from "../../../workdocs/ai/skills/harness-ui/scripts/check.mjs";

const SHARED = [
  "ngx-decaf-harness-settings-item",
  "ngx-decaf-harness-modal",
  "ngx-decaf-harness-menu",
  "ngx-decaf-harness-settings-empty",
  "ngx-decaf-harness-settings-card",
  "ngx-decaf-harness-settings-rows",
  "ngx-decaf-harness-resize-handle",
  "ngx-decaf-harness-modal-section",
  "ngx-decaf-harness-approval-question",
  "ngx-decaf-harness-pin",
];

/**
 * Cases kept today: native form controls drawn by plugin templates (replacing them would change the screen)
 * and two components used by the projects screens that live in `plugins/core/src/ui/undrawn`, outside the
 * generated API. Entries are grouped per rule, file and name; twice the same entry in two files is two rows.
 */
const PENDING: ReadonlyArray<{ rule: string; file: string; name: string; count: number }> = [
  { rule: "native-element", file: "plugins/browser/src/ui/components/panel/panel.component.html", name: "button", count: 11 },
  { rule: "native-element", file: "plugins/browser/src/ui/components/panel/panel.component.html", name: "input", count: 6 },
  { rule: "native-element", file: "plugins/browser/src/ui/components/panel/panel.component.html", name: "select", count: 4 },
  { rule: "native-element", file: "plugins/chat/src/ui/components/at-file-picker/at-file-picker.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/chat/src/ui/components/chat/chat.component.html", name: "input", count: 1 },
  { rule: "native-element", file: "plugins/chat/src/ui/components/chat/chat.component.html", name: "label", count: 1 },
  { rule: "native-element", file: "plugins/chat/src/ui/components/feedback-dialog/feedback-dialog.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/chat/src/ui/components/model-selector/model-selector.component.html", name: "button", count: 7 },
  { rule: "native-element", file: "plugins/core/src/ui/components/info-group/info-group.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/core/src/ui/components/menu/menu.component.html", name: "button", count: 2 },
  { rule: "native-element", file: "plugins/core/src/ui/components/menu/menu.component.html", name: "input", count: 1 },
  { rule: "native-element", file: "plugins/core/src/ui/components/settings/item/item.component.html", name: "label", count: 1 },
  { rule: "native-element", file: "plugins/files/src/ui/components/tab/tab.component.html", name: "input", count: 4 },
  { rule: "native-element", file: "plugins/git/src/ui/components/branch-line/branch-line.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/git/src/ui/components/branch/branch.component.html", name: "button", count: 6 },
  { rule: "native-element", file: "plugins/git/src/ui/components/branch/branch.component.html", name: "label", count: 3 },
  { rule: "native-element", file: "plugins/git/src/ui/components/changes/changes.component.html", name: "button", count: 4 },
  { rule: "native-element", file: "plugins/git/src/ui/components/commit-rows/commit-rows.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/git/src/ui/components/diff/diff.component.html", name: "button", count: 3 },
  { rule: "native-element", file: "plugins/git/src/ui/components/pull-request/pull-request.component.html", name: "label", count: 3 },
  { rule: "native-element", file: "plugins/git/src/ui/components/session/session.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/memory/src/ui/components/harness-memory-skills/harness-memory-skills.component.html", name: "button", count: 13 },
  { rule: "native-element", file: "plugins/memory/src/ui/components/harness-memory-skills/harness-memory-skills.component.html", name: "input", count: 9 },
  { rule: "native-element", file: "plugins/memory/src/ui/components/harness-memory-skills/harness-memory-skills.component.html", name: "label", count: 9 },
  { rule: "native-element", file: "plugins/side-panel/src/ui/components/tabs/tabs.component.html", name: "button", count: 4 },
  { rule: "native-element", file: "plugins/voice/src/ui/components/acceleration/acceleration.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/voice/src/ui/components/capture-test/capture-test.component.html", name: "label", count: 1 },
  { rule: "native-element", file: "plugins/voice/src/ui/components/capture-test/capture-test.component.html", name: "textarea", count: 1 },
  { rule: "native-element", file: "plugins/workspaces/src/ui/components/connectors/connectors.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/workspaces/src/ui/components/environment/environment.component.html", name: "button", count: 2 },
  { rule: "native-element", file: "plugins/workspaces/src/ui/components/harness-workspace-approval-selector/harness-workspace-approval-selector.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/workspaces/src/ui/components/info/info.component.html", name: "button", count: 1 },
  { rule: "native-element", file: "plugins/workspaces/src/ui/components/tasks/tasks.component.html", name: "button", count: 1 },
  { rule: "unknown-tag", file: "plugins/projects/src/ui/components/harness-integrations/harness-integrations.page.html", name: "ngx-decaf-harness-scoped-credentials", count: 2 },
  { rule: "unknown-tag", file: "plugins/projects/src/ui/components/harness-integrations/harness-integrations.page.html", name: "ngx-decaf-harness-scoped-integrations", count: 2 },
  { rule: "unknown-tag", file: "plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.html", name: "ngx-decaf-harness-scoped-credentials", count: 1 },
  { rule: "unknown-tag", file: "plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.html", name: "ngx-decaf-harness-scoped-integrations", count: 1 },
];

const keyOf = (entry: { rule: string; file: string; name: string }): string => `${entry.rule}|${entry.file}|${entry.name}`;

function countByKey(issues: ReadonlyArray<{ rule: string; file: string; name: string }>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    const key = keyOf(issue);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

describe("harness-ui skill", () => {
  it("lists the ten shared components in the configuration", () => {
    expect([...readConfig().guides.selectors].sort()).toEqual([...SHARED].sort());
    expect(readConfig().guides.form).toBe("readme");
  });

  it("keeps the generated api, index and README tables current and every shared component guided", async () => {
    const { errors } = await validateGenerated();
    expect(errors).toEqual([]);
  });

  it("learns the harness directives, the tooltip and the position marks", () => {
    const { directives, projections } = learnedNames(readConfig());
    for (const name of ["harnessInnerAria", "ngx-decaf-tooltip", "itemText", "dcfModalFooter", "dcfModalActions", "top", "actions"]) {
      expect(directives.has(name) || projections.has(name), name).toBe(true);
    }
  });

  it("reports an input that does not exist", () => {
    const api = readApi();
    const issues = scanHtml("<ngx-decaf-harness-pin [notAnInput]=\"1\" />", {
      file: "probe.html",
      api,
      learned: learnedNames(readConfig()),
    });
    expect(issues.map((issue: { rule: string; name: string }) => `${issue.rule}:${issue.name}`)).toEqual([
      "unknown-input:notAnInput",
    ]);
  });

  it("uses only inputs and outputs the components declare, keeping only the pending cases", () => {
    const issues = checkWorkspace();
    const observed = countByKey(issues);
    const expected = new Map(PENDING.map((entry) => [keyOf(entry), entry.count]));
    const expectedKeys = new Set(expected.keys());
    const unexpected = [...observed.entries()].filter(([key, count]) => expected.get(key) !== count);
    const details = issues
      .filter((issue: { rule: string; file: string; name: string }) => observed.get(keyOf(issue)) !== expected.get(keyOf(issue)))
      .map((issue: { file: string; line: number; rule: string; name: string; message: string }) => `${issue.file}:${issue.line}: ${issue.message}`);
    expect(unexpected, details.join("\n")).toEqual([]);
    const resolved = [...expected.entries()].filter(([key, count]) => (observed.get(key) || 0) !== count);
    expect(
      resolved.map(([key, count]) => `${key}: expected ${count}, found ${observed.get(key) || 0}; update the pending table`),
      "a pending case changed; remove resolved rows from PENDING",
    ).toEqual([]);
    expect([...expectedKeys].length).toBeGreaterThan(0);
  });
});
