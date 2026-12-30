import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { HarnessError } from "../../../../src/shared/errors";
import { byteLength } from "../../../../src/backend/core/context/index";
import {
  assertPromptSnapshot,
  capturePromptSnapshot,
  renderPromptSnapshot,
  verifyPromptSnapshot,
} from "../../../../src/backend/core/context/index";
import {
  installReporter,
  newReport,
  submitReport,
} from "../tools/support";
import { describe } from "vitest";

describe("prompt snapshot", () => {
  const reporter = installReporter("unit-context-prompt-snapshot");

  void itReportsOnFailure(
    "reproduces the assembled prompt byte-for-byte and rejects a mutated snapshot",
    async () => {
      const report = newReport();
      const bus = new EventBus();
      bus.clear();
      const prompts = new SystemPromptService();
      const cleanups: Array<() => void> = [];
      const track = <T extends () => void>(dispose: T): T => {
        cleanups.push(dispose);
        return dispose;
      };

      try {
        track(prompts.variable("user_name", () => "Ada"));
        track(
          prompts.section({
            name: "greeting",
            order: 10,
            text: "Hello {{user_name}}",
          })
        );
        track(
          prompts.section({
            name: "literal",
            order: 20,
            text: "Literal {{user_name}}",
            interpolate: false,
          })
        );
        track(
          prompts.addContext({
            name: "snapshot-context",
            order: 5,
            text: "Context {{user_name}}",
          })
        );

        const assembly = await prompts.assemble();
        const snapshot = capturePromptSnapshot(assembly);

        report.assertToBe(1, snapshot.version, "snapshot version");
        report.assertToBe(
          byteLength(assembly.system),
          snapshot.bytes,
          "snapshot byte length"
        );
        report.assertToEqual(
          assembly.system,
          snapshot.system,
          "snapshot system string"
        );
        report.assertToEqual(
          assembly.sections.map((section) => ({
            name: section.name,
            text: section.text,
            ...(section.interpolate === undefined
              ? {}
              : { interpolate: section.interpolate }),
          })),
          snapshot.sections,
          "snapshot sections"
        );
        report.assertToEqual(
          assembly.system,
          renderPromptSnapshot(snapshot),
          "render reproduces the assembled system prompt"
        );
        report.assertToBe(
          true,
          verifyPromptSnapshot(snapshot),
          "verify accepts the original snapshot"
        );

        const mutated = structuredClone(snapshot);
        mutated.sections[mutated.sections.length - 1].text += " (mutated)";
        report.assertToBe(
          false,
          verifyPromptSnapshot(mutated),
          "verify rejects the mutated snapshot"
        );

        let thrown: unknown;
        try {
          assertPromptSnapshot(mutated);
        } catch (error) {
          thrown = error;
        }
        report.assertToBe(
          true,
          thrown instanceof HarnessError,
          "assertPromptSnapshot throws HarnessError"
        );
        report.assertToBe(
          true,
          verifyPromptSnapshot(snapshot),
          "mutating a clone leaves the original snapshot valid"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { system: assembly.system, bytes: snapshot.bytes },
        });
      } finally {
        while (cleanups.length) {
          cleanups.pop()?.();
        }
        bus.clear();
      }
    }
  );
});
