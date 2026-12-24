import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePluginConfig } from "../../../../src/backend/plugins/config";
import {
  DEFAULT_HOOKS_SETTINGS,
  validateHooksSettings,
} from "../../../../plugins/hooks/src/shared/settings";
import { describe, it, expect } from "vitest";

const manifest = JSON.parse(
  readFileSync(
    join(process.cwd(), "plugins", "hooks", "package.json"),
    "utf8"
  )
);
const schema = manifest.decaf.plugin.config.schema as Record<string, unknown>;
const defaults = manifest.decaf.plugin.config.defaults as Record<string, unknown>;

function effective(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    ...defaults,
    sources: (overrides["sources"] ?? defaults["sources"]) as unknown,
    ...overrides,
  };
}

expect(manifest.decaf.plugin.localUserOnly).toBe(true);

describe("hooks settings validation table", () => {
  it("C19 invalid hooks settings disable save and are rejected by the schema and shared validator", () => {
    const invalidCases: Array<[string, Record<string, unknown>]> = [
      ["timeout 0", { defaultTimeoutSec: 0 }],
      ["timeout 601", { defaultTimeoutSec: 601 }],
      ["timeout 1.5", { defaultTimeoutSec: 1.5 }],
      ["stderr 99", { stderrSummaryMaxChars: 99 }],
      ["stderr 10001", { stderrSummaryMaxChars: 10001 }],
      ["continuations 11", { maxStopContinuations: 11 }],
      ["passthrough lower", { envPassthrough: ["lower"] }],
      ["passthrough OPENAI_API_KEY", { envPassthrough: ["OPENAI_API_KEY"] }],
      [
        "relative path",
        {
          sources: [
            {
              id: "relative",
              scope: "user",
              dialect: "claude-code",
              path: "relative/hooks.json",
            },
          ],
        },
      ],
    ];
    for (const [label, override] of invalidCases) {
      const settings = effective(override);
      const shared = validateHooksSettings(settings);
      expect({ label, valid: shared.valid }).toEqual({ label, valid: false });
      expect(Object.keys(shared.errors).length).toBeGreaterThan(0);
      const schemaIssues = validatePluginConfig(schema, settings);
      expect({ label, issues: schemaIssues.length > 0 }).toEqual({
        label,
        issues: true,
      });
    }

    const validCases: Array<[string, Record<string, unknown>]> = [
      ["timeout 1", { defaultTimeoutSec: 1 }],
      ["timeout 600", { defaultTimeoutSec: 600 }],
      ["stderr 100", { stderrSummaryMaxChars: 100 }],
      ["stderr 10000", { stderrSummaryMaxChars: 10000 }],
      ["continuations 10", { maxStopContinuations: 10 }],
      ["passthrough MY_VAR", { envPassthrough: ["MY_VAR"] }],
      [
        "workspace path",
        {
          sources: [
            {
              id: "workspace",
              scope: "project",
              dialect: "codex",
              path: "<workspace>/.claude/settings.json",
            },
          ],
        },
      ],
    ];
    for (const [label, override] of validCases) {
      const settings = effective(override);
      expect({ label, valid: validateHooksSettings(settings).valid }).toEqual({
        label,
        valid: true,
      });
      expect({
        label,
        issues: validatePluginConfig(schema, settings),
      }).toEqual({ label, issues: [] });
    }
    expect(validateHooksSettings({ ...DEFAULT_HOOKS_SETTINGS }).valid).toBe(
      true
    );
  });
});
