import "reflect-metadata";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Context } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import {
  conversationInstructionLoader,
  registerContextLoaders,
  type ContextWiringTarget,
} from "../../../../src/backend/core/context/index";
import type { Session } from "../../../../src/shared/session/models";
import {
  HarnessError,
  SessionNotFoundError,
} from "../../../../src/shared/errors";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { afterEach, describe, vi } from "vitest";

describe("conversation instructions fixes", () => {
  const reporter = installReporter("unit-context-conversation-instructions");
  const roots: string[] = [];
  const restore: Array<() => Promise<void>> = [];

  const makeDir = async (prefix: string): Promise<string> => {
    const root = await tempDir(prefix);
    roots.push(root);
    return root;
  };

  afterEach(async () => {
    while (restore.length) await restore.pop()!();
    vi.restoreAllMocks();
    while (roots.length) await removeDir(roots.pop()!);
  });

  void itReportsOnFailure(
    "an unreadable AGENTS.md gives no rules and one warning",
    async () => {
      const report = newReport();
      const ws = await makeDir("harness-conversation-unreadable-file-");
      const file = join(ws, "AGENTS.md");
      await writeFile(file, "UNREADABLE_RULE\n", "utf8");
      await chmod(file, 0o000);
      restore.push(async () => void (await chmod(file, 0o600)));

      const warn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined);
      const loader = conversationInstructionLoader({
        workspaceRoot: ws,
        folderOf: async () => ws,
        instruction: { includeUserGlobal: false },
      });
      const loaded = await loader({
        sessionId: "session-unreadable-file",
        workspaceId: "workspace-1",
      } as unknown as Session);

      report.assertToBe(0, loaded.sections.length, "no rules are loaded");
      report.assertToBe(1, warn.mock.calls.length, "one warning is logged");
      await submitReport(reporter, report, {
        data: { files: loaded.files.map((entry) => entry.displayPath) },
      });
    }
  );

  void itReportsOnFailure(
    "one unreadable file is skipped with one warning and the healthy ones stay",
    async () => {
      const report = newReport();
      const ws = await makeDir("harness-conversation-one-unreadable-");
      const home = await makeDir("harness-conversation-one-unreadable-home-");
      await writeFile(join(ws, "AGENTS.md"), "HEALTHY_RULE\n", "utf8");
      await writeFile(join(home, "CLAUDE.md"), "HEALTHY_HOME_RULE\n", "utf8");
      const load = conversationInstructionLoader({
        workspaceRoot: ws,
        instruction: { userGlobalDirectories: [home] },
      });

      for (const file of [join(ws, "AGENTS.local.md"), join(home, "AGENTS.md")]) {
        await writeFile(file, "UNREADABLE_RULE\n", "utf8");
        await chmod(file, 0o000);
        const warn = vi
          .spyOn(console, "warn")
          .mockImplementation(() => undefined);
        const loaded = await load();
        const text = loaded.sections.map((section) => section.text).join("\n");
        report.assertToContain(text, "HEALTHY_RULE", `project rule stays, ${file}`);
        report.assertToContain(text, "HEALTHY_HOME_RULE", `home rule stays, ${file}`);
        report.assertToBe(false, text.includes("UNREADABLE_RULE"), "the file is skipped");
        report.assertToBe(1, warn.mock.calls.length, "one warning is logged");
        report.assertToContain(
          warn.mock.calls.flat().join(" "),
          file,
          "the warning names the file"
        );
        warn.mockRestore();
        await chmod(file, 0o600);
        await removeDir(file);
      }
      await submitReport(reporter, report, { data: {} });
    }
  );

  void itReportsOnFailure(
    "an unreadable folder gives no rules and one warning",
    async () => {
      const report = newReport();
      const ws = await makeDir("harness-conversation-unreadable-dir-");
      await mkdir(join(ws, "folder"));
      const folder = join(ws, "folder");
      await writeFile(join(folder, "AGENTS.md"), "UNREADABLE_DIR_RULE\n", "utf8");
      await chmod(folder, 0o000);
      restore.push(async () => void (await chmod(folder, 0o700)));

      const warn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined);
      const loader = conversationInstructionLoader({
        workspaceRoot: ws,
        folderOf: async () => folder,
        instruction: { includeUserGlobal: false },
      });
      const loaded = await loader({
        sessionId: "session-unreadable-folder",
        workspaceId: "workspace-1",
      } as unknown as Session);

      report.assertToBe(0, loaded.sections.length, "no rules are loaded");
      report.assertToBe(1, warn.mock.calls.length, "one warning is logged");
      await submitReport(reporter, report, {
        data: { files: loaded.files.map((entry) => entry.displayPath) },
      });
    }
  );

  async function wiredPrompt(
    getSession: () => Promise<never>,
    folder = ""
  ): Promise<{
    system: string;
    warnings: number;
    dispose: () => void;
  }> {
    const workspaceRoot = join(await makeDir("harness-conversation-wiring-"), folder);
    await mkdir(workspaceRoot, { recursive: true });
    await writeFile(
      join(workspaceRoot, "AGENTS.md"),
      "SERVER_FALLBACK_RULE\n",
      "utf8"
    );
    await mkdir(join(workspaceRoot, ".git"));
    const bus = new EventBus();
    const prompts = new SystemPromptService();
    const effects: Array<() => void> = [];
    const target: ContextWiringTarget = {
      context: new Context(),
      bus,
      prompts,
      sessions: { getSession } as unknown as SessionLogService,
      effect: (disposer: () => void) => effects.push(disposer),
    };
    await registerContextLoaders(target, {
      workspaceRoot,
      instruction: { includeUserGlobal: false },
      enableTimeContext: false,
      enableLatestReminder: false,
      enableFileReferenceContext: false,
    });
    const warn = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const assembly = await prompts.assemble({ sessionId: "session-wiring" });
    const warnings = warn.mock.calls.length;
    warn.mockRestore();
    return {
      system: assembly.system,
      warnings,
      dispose: () => {
        while (effects.length) effects.pop()!();
        bus.clear();
      },
    };
  }

  void itReportsOnFailure(
    "a failed conversation read logs one warning and gives no instruction",
    async () => {
      const report = newReport();
      const failure = new HarnessError("storage busy", "StorageBusy", 503);
      const wired = await wiredPrompt(async () => {
        throw failure;
      });
      try {
        report.assertToBe(
          false,
          wired.system.includes("SERVER_FALLBACK_RULE"),
          "server folder instructions are not used"
        );
        report.assertToBe(1, wired.warnings, "one warning is logged");
        await submitReport(reporter, report, { data: { warnings: wired.warnings } });
      } finally {
        wired.dispose();
      }
    }
  );

  void itReportsOnFailure(
    "a missing conversation uses the server folder without a warning",
    async () => {
      const report = newReport();
      const wired = await wiredPrompt(async () => {
        throw new SessionNotFoundError("Session was not found");
      });
      try {
        report.assertToContain(
          wired.system,
          "SERVER_FALLBACK_RULE",
          "server folder instructions are used"
        );
        report.assertToBe(0, wired.warnings, "no warning is logged");
        await submitReport(reporter, report, { data: { warnings: wired.warnings } });
      } finally {
        wired.dispose();
      }
    }
  );

  void itReportsOnFailure(
    "a workspace folder with braces in its name enters the prompt as it is",
    async () => {
      const report = newReport();
      const wired = await wiredPrompt(async () => {
        throw new SessionNotFoundError("Session was not found");
      }, "{{project}}");
      try {
        report.assertToContain(
          wired.system,
          "/{{project}}",
          "the root line keeps the braces"
        );
        await submitReport(reporter, report, { data: { system: wired.system } });
      } finally {
        wired.dispose();
      }
    }
  );
});
