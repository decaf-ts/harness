import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Adapter, Context } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import {
  registerContextLoaders,
  TIME_CONTEXT_SECTION,
  type ContextWiringTarget,
  type RegisteredContextLoaders,
} from "../../../src/backend/core/context/index";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: context loaders wired into prompt assembly", () => {
  const reporter = installReporter("integration-context-prompt-assembly");
  const roots: string[] = [];
  const aliases: string[] = [];

  let workspaceRoot: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let registered: RegisteredContextLoaders;
  let sessionId: string;
  let adapterAlias: string;
  let effects: Array<() => void>;

  const ROOT_INSTRUCTIONS = "Root guidance alpha\n";
  const NESTED_INSTRUCTIONS = "Nested guidance beta\n";

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-context-wiring-");
    roots.push(workspaceRoot);
    await mkdir(join(workspaceRoot, ".git"), { recursive: true });
    await mkdir(join(workspaceRoot, "nested"), { recursive: true });
    await writeFile(
      join(workspaceRoot, "AGENTS.md"),
      ROOT_INSTRUCTIONS,
      "utf8"
    );
    await writeFile(
      join(workspaceRoot, "nested", "AGENTS.md"),
      NESTED_INSTRUCTIONS,
      "utf8"
    );

    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-context-wiring-${randomUUID()}`;
    aliases.push(adapterAlias);
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    prompts = new SystemPromptService();
    effects = [];

    const target: ContextWiringTarget = {
      context: new Context(),
      bus,
      sessions,
      prompts,
      effect: (dispose: () => void) => {
        effects.push(dispose);
      },
    };

    registered = await registerContextLoaders(target, {
      workspaceRoot,
      cwd: join(workspaceRoot, "nested"),
      timeZone: "UTC",
      instruction: { includeUserGlobal: false },
    });

    const session = await sessions.createSession({ title: "context wiring" });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    while (effects.length) {
      try {
        effects.pop()?.();
      } catch {
        // Disposal is best-effort during teardown.
      }
    }
    bus.clear();
    while (aliases.length) {
      Adapter.unregister(aliases.pop()!);
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  void itReportsOnFailure(
    "composes discovered instruction sections in source order into the assembled system prompt",
    async () => {
      const report = newReport();
      const assembly = await prompts.assemble({ sessionId });

      const instructionSections = assembly.sections.filter((section) =>
        section.name.startsWith("harness:context:instructions:")
      );
      report.assertToBe(
        2,
        instructionSections.length,
        "instruction section count"
      );
      report.assertToEqual(
        [
          "harness:context:instructions:00:agents-md",
          "harness:context:instructions:01:nested-agents-md",
        ],
        instructionSections.map((section) => section.name),
        "instruction section names increment in source order"
      );

      const rootBlock = `Instructions from AGENTS.md\n\n${ROOT_INSTRUCTIONS}`;
      const nestedBlock = `Instructions from nested/AGENTS.md\n\n${NESTED_INSTRUCTIONS}`;
      report.assertToEqual(
        [rootBlock, nestedBlock],
        instructionSections.map((section) => section.text),
        "section text blocks in source order"
      );

      const rootIndex = assembly.system.indexOf(rootBlock);
      const nestedIndex = assembly.system.indexOf(nestedBlock);
      report.assertToBeGreaterThanOrEqual(
        0,
        rootIndex,
        "root instructions present in the system prompt"
      );
      report.assertToBeGreaterThanOrEqual(
        0,
        nestedIndex,
        "nested instructions present in the system prompt"
      );
      report.assertToBe(
        true,
        rootIndex < nestedIndex,
        "root instructions precede nested instructions in the system prompt"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sections: instructionSections.map((section) => section.name),
          system: assembly.system,
        },
      });
    }
  );

  void itReportsOnFailure(
    "agent/pre-step injects harness:context:time into the assembly without appending session events",
    async () => {
      const report = newReport();
      const assembly = await prompts.assemble({ sessionId });
      const before = await sessions.history(sessionId);
      report.assertToBe(0, before.length, "session starts with no events");

      const dispatched = await bus.dispatch<any>("agent/pre-step", {
        assembly,
        sessionId,
        step: 1,
        request: { model: "test-model", messages: [], tools: assembly.tools },
      });
      const effective = dispatched?.assembly ?? assembly;

      const timeSections = effective.sections.filter(
        (section: any) => section.name === TIME_CONTEXT_SECTION
      );
      report.assertToBe(1, timeSections.length, "time section injected once");
      const timeSection = timeSections[0];
      report.assertToBeDefined(timeSection, "time section present");
      report.assertToBe(
        false,
        timeSection.interpolate,
        "time section does not interpolate"
      );
      report.assertToContain(
        timeSection.text,
        `session ${sessionId}`,
        "time text names the session"
      );
      report.assertToContain(
        effective.system,
        timeSection.text,
        "time section is joined into the system prompt"
      );
      report.assertToContain(
        effective.system,
        "Instructions from AGENTS.md",
        "instruction sections survive the waterfall"
      );
      report.assertToBeDefined(
        registered.time.peek(sessionId),
        "time service cached the resolved session context"
      );

      const after = await sessions.history(sessionId);
      report.assertToEqual(
        before,
        after,
        "the context waterfall appends no session events"
      );
      report.assertToBe(0, after.length, "session history remains empty");

      await submitReport(reporter, report, {
        status: 200,
        data: { timeSection, sectionNames: effective.sections.map((s: any) => s.name) },
      });
    }
  );
});
