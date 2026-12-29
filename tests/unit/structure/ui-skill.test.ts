/**
 * @module harness/tests/unit/structure/ui-skill.test
 * @description The harness UI skill (`workdocs/ai/skills/harness-ui`) stays true to the code: the generated
 * `api.json`, `INDEX.md` and README API tables are current, each of the ten shared components has its guide,
 * and every plugin template, layout model and README example binds only inputs and outputs the components
 * declare. The checker learns the harness directives, tooltip and position marks, so those are not reported.
 * The pending table (`workdocs/ai/skills/harness-ui/pending.json`, shared with the check command) lists the cases
 * kept as they are; it only goes down, and each rule has a ceiling that may only be lowered.
 */
import { describe, expect, it } from "vitest";
import {
  checkWorkspace,
  learnedNames,
  readApi,
  readConfig,
  readPending,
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
 * The pending table: native form controls drawn by plugin templates (replacing them would change the screen)
 * and two components used by the projects screens that live in `plugins/core/src/ui/undrawn`, outside the
 * generated API. Entries are grouped per rule, file and name; twice the same entry in two files is two rows.
 */
const PENDING: ReadonlyArray<{ rule: string; file: string; name: string; count: number }> = readPending();

/** Ceiling of pending cases per rule: it may only go down; more cases fail, fewer ask to lower it. */
const CEILINGS: Readonly<Record<string, number>> = {
  "native-element": 107,
  "unknown-tag": 6,
};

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
    const { errors, skipped } = await validateGenerated();
    if (skipped === "missing") {
      process.stderr.write(
        "harness-ui: ui-skill generator not found; generated-file comparison skipped (set DECAF_FOR_ANGULAR_DIR or run npm run lib:sync)\n",
      );
    }
    expect(errors).toEqual([]);
  });

  it("learns the harness directives, the tooltip and the position marks", () => {
    const { directives, projections } = learnedNames(readConfig());
    for (const name of ["harnessInnerAria", "ngx-decaf-tooltip", "itemText", "dcfModalFooter", "dcfModalActions", "top", "actions"]) {
      expect(directives.has(name) || projections.has(name), name).toBe(true);
    }
  });

  it("reports an input that does not exist on a harness component, a library component, an inherited input and a DOM-name input", () => {
    const api = readApi();
    const learned = learnedNames(readConfig());
    const probe = (template: string) =>
      scanHtml(template, { file: "probe.html", api, learned }).map(
        (issue: { rule: string; name: string }) => `${issue.rule}:${issue.name}`,
      );
    expect(probe('<ngx-decaf-harness-pin [notAnInput]="1" />')).toEqual(["unknown-input:notAnInput"]);
    expect(probe('<ngx-decaf-section [notAnInput]="1" />')).toEqual(["unknown-input:notAnInput"]);
    expect(probe('<ngx-decaf-harness-folder-field [notAnInput]="1" />')).toEqual(["unknown-input:notAnInput"]);
    expect(probe('<ngx-decaf-select [ariaLabel]="\'x\'" />')).toEqual(["unknown-input:ariaLabel"]);
    expect(probe('<ngx-decaf-harness-folder-field [helperText]="\'h\'" />')).toEqual([]);
    expect(probe('<ngx-decaf-harness-settings-form [modelId]="\'m\'" />')).toEqual([]);
  });

  it("uses only inputs and outputs the components declare, keeping only the pending cases within their ceilings", () => {
    const issues = checkWorkspace();
    const observed = countByKey(issues);
    const expected = new Map(PENDING.map((entry) => [keyOf(entry), entry.count]));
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
    const rules = [...new Set([...observed.keys(), ...expected.keys()].map((key) => key.split("|")[0]))];
    expect(rules.filter((rule) => !(rule in CEILINGS)), "every rule of the pending table has a ceiling").toEqual([]);
    for (const [rule, ceiling] of Object.entries(CEILINGS)) {
      const total = [...observed.entries()]
        .filter(([key]) => key.startsWith(`${rule}|`))
        .reduce((sum, [, count]) => sum + count, 0);
      expect(total, `pending cases of rule '${rule}' went past the ceiling of ${ceiling}`).toBeLessThanOrEqual(ceiling);
      expect(total, `pending cases of rule '${rule}' fell below the ceiling; lower the ceiling to ${total}`).toBe(ceiling);
    }
  });
});
