import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  CHAT_PRESET_ID,
  CORE_PRESETS,
  CORDIS_PRESET_ID,
  MINIMAL_PRESET_ID,
  PTC_PRESET_ID,
  PresetRegistry,
  STANDARD_PRESET_ID,
  WEB_PRESETS,
  WEB_PRESET_IDS,
  composeAgentPreset,
  type PresetDefinition,
} from "../../../../src/backend/core/preset";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("core preset composition (unit)", () => {
  const reporter = installReporter("unit-core-preset-compose");
  let registry: PresetRegistry;

  beforeEach(() => {
    registry = new PresetRegistry();
    registry.initialize({
      presets: [...WEB_PRESETS],
      default: STANDARD_PRESET_ID,
    });
  });

  afterEach(() => {
    registry.dispose();
  });

  void itReportsOnFailure(
    "ships the five-preset web roster in order with standard as the default",
    async () => {
      const report = newReport();
      report.assertToEqual(
        ["standard", "chat", "ptc", "minimal", "cordis"],
        WEB_PRESET_IDS,
        "web preset ids in upstream order"
      );
      report.assertToEqual(
        [STANDARD_PRESET_ID, MINIMAL_PRESET_ID],
        CORE_PRESETS.map((preset) => preset.id),
        "core presets stay standard + minimal"
      );

      const defaults = WEB_PRESETS.filter((preset) => preset.default === true);
      report.assertToBe(1, defaults.length, "exactly one default preset");
      report.assertToBe(
        STANDARD_PRESET_ID,
        defaults[0]?.id,
        "standard is the default"
      );

      const roster = registry.list();
      report.assertToEqual(
        WEB_PRESET_IDS,
        roster.map((row) => row.id),
        "roster order matches WEB_PRESET_IDS"
      );
      report.assertToBe(
        STANDARD_PRESET_ID,
        registry.defaultId,
        "registry default is standard"
      );
      report.assertToBe(
        true,
        roster.find((row) => row.id === STANDARD_PRESET_ID)?.isDefault,
        "standard row is flagged default"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          ids: [...WEB_PRESET_IDS],
          default: registry.defaultId,
        },
      });
    }
  );

  void itReportsOnFailure(
    "composes the chat preset persona and tools",
    async () => {
      const report = newReport();
      const composition = composeAgentPreset(registry.resolve(CHAT_PRESET_ID));

      report.assertToBe(CHAT_PRESET_ID, composition.id, "chat preset id");
      report.assertToBe("Chat", composition.name, "chat preset name");
      report.assertToBe(false, composition.readOnly, "chat is not read-only");
      report.assertToBe(
        "You are a helpful assistant.",
        composition.systemPrompt,
        "chat persona rendered as the system prompt"
      );
      report.assertToBe(
        true,
        composition.completePersona,
        "chat persona is complete"
      );
      report.assertToEqual(
        ["latest-reminder", "web_fetch"],
        composition.toolNames,
        "chat tool names"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { composition },
      });
    }
  );

  void itReportsOnFailure(
    "composes the standard preset without a persona system prompt",
    async () => {
      const report = newReport();
      const composition = composeAgentPreset(
        registry.resolve(STANDARD_PRESET_ID)
      );

      report.assertToBe(STANDARD_PRESET_ID, composition.id, "standard id");
      report.assertToBe(
        undefined,
        composition.systemPrompt,
        "standard has no persona system prompt"
      );
      report.assertToBe(
        false,
        composition.completePersona,
        "standard persona is not complete"
      );
      report.assertToEqual(
        [
          "time-context",
          "shell",
          "fs_read",
          "fs_write",
          "skill",
          "todo_write",
          "todo_read",
          "web_fetch",
          "subagent",
        ],
        composition.toolNames,
        "standard tool names"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { composition },
      });
    }
  );

  void itReportsOnFailure(
    "flattens grouped rows, trims names, deduplicates, and renders prefix plus suffix",
    async () => {
      const report = newReport();
      const definition: PresetDefinition = {
        id: "grouped",
        name: "Grouped",
        readOnly: true,
        persona: { prefix: "Lead the task.", suffix: "Finish cleanly." },
        plugins: [
          { name: "alpha" },
          {
            name: "bucket",
            group: true,
            config: [{ name: "beta" }, { name: "alpha" }],
          },
          { name: "  gamma  " },
        ],
      };
      const dispose = registry.register(definition);
      try {
        const composition = composeAgentPreset(registry.resolve("grouped"));
        report.assertToBe("grouped", composition.id, "grouped id");
        report.assertToBe(true, composition.readOnly, "read-only posture copied");
        report.assertToBe(
          "Lead the task.\n\nFinish cleanly.",
          composition.systemPrompt,
          "prefix and suffix render as one persona block"
        );
        report.assertToBe(
          false,
          composition.completePersona,
          "persona is not complete"
        );
        report.assertToEqual(
          ["alpha", "beta", "gamma"],
          composition.toolNames,
          "group rows flatten, names trim, duplicates collapse"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { composition },
        });
      } finally {
        dispose();
      }
    }
  );

  void itReportsOnFailure(
    "flattens the cordis group without leaking the group row as a tool",
    async () => {
      const report = newReport();
      const composition = composeAgentPreset(
        registry.resolve(CORDIS_PRESET_ID)
      );

      report.assertToBe(CORDIS_PRESET_ID, composition.id, "cordis id");
      report.assertToContain(
        composition.systemPrompt ?? "",
        "You are a coding agent that helps the user customize the harness itself.",
        "cordis persona"
      );
      report.assertToEqual(
        ["shell", "fs_read", "fs_write", "skill", "subagent"],
        composition.toolNames,
        "cordis group row is flattened away"
      );
      report.assertToBe(
        false,
        composition.toolNames.includes("planning"),
        "group row name is not a tool"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { composition },
      });
    }
  );

  void itReportsOnFailure(
    "keeps the ptc persona and tool roster in the web composition",
    async () => {
      const report = newReport();
      const composition = composeAgentPreset(registry.resolve(PTC_PRESET_ID));

      report.assertToBe(PTC_PRESET_ID, composition.id, "ptc id");
      report.assertToContain(
        composition.systemPrompt ?? "",
        "coding agent",
        "ptc persona"
      );
      report.assertToEqual(
        [
          "shell",
          "fs_read",
          "fs_write",
          "skill",
          "todo_write",
          "todo_read",
          "subagent",
        ],
        composition.toolNames,
        "ptc tool names"
      );
      report.assertToBe(
        false,
        composition.completePersona,
        "ptc persona is not complete"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { composition },
      });
    }
  );
});
