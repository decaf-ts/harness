import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  libSessions,
  WORKFLOW_PLUGIN,
  type LibSessionsService,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-poteto-"));

delete process.env.WORKFLOW__POTETO__DEFAULT_ENABLED;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

interface PotetoService {
  status(sessionId: string): { enabled: boolean; source: string };
  setEnabled(
    sessionId: string,
    enabled: boolean
  ): Promise<{ enabled: boolean; source: string }>;
}

interface PromptService {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    sections: Array<{ name: string; text: string }>;
  }>;
}

describe("harness server integration: workflow poteto toggle, prompt section and HTTP round-trip", () => {
  const reporter = installReporter("integration-server-workflow-poteto");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let sessions: LibSessionsService;
  let poteto: PotetoService;
  let prompts: PromptService;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-poteto" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    baseUrl = serverUrl(server);
    sessions = await libSessions();
    poteto = await libService<PotetoService>("harness-workflow-poteto");
    prompts = await libService<PromptService>("harness-prompts");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - poteto defaults off, setEnabled persists workflow/poteto/mode, and only that session gets the prompt section",
    async () => {
      const report = newReport();

      const initial = poteto.status("poteto-off-session");
      report.assertToBe(false, initial.enabled, "default enabled");
      report.assertToBe("default", initial.source, "default source");

      await sessions.createSession({
        sessionId: "poteto-on-session",
        title: "Poteto on",
      });
      const enabled = await poteto.setEnabled("poteto-on-session", true);
      report.assertToBe(true, enabled.enabled, "session enabled");
      report.assertToBe("session", enabled.source, "session source");

      const history = await sessions.history("poteto-on-session");
      const modeEvent = history.find(
        (event) => event.type === "workflow/poteto/mode"
      );
      report.assertToBeDefined(modeEvent, "poteto mode event persisted");
      report.assertToBe(
        true,
        (modeEvent?.payload as Record<string, any>)?.enabled,
        "poteto mode event payload"
      );

      const onAssembly = await prompts.assemble({
        sessionId: "poteto-on-session",
      });
      const onSection = onAssembly.sections.find(
        (section) => section.name === "workflow:poteto-mode"
      );
      report.assertToBeDefined(onSection, "poteto section present");
      report.assertToBeGreaterThan(
        100,
        onSection?.text.length ?? 0,
        "poteto section text"
      );
      report.assertToContain(
        onAssembly.system,
        String(onSection?.text).slice(0, 80),
        "system prompt carries the poteto section"
      );

      const offAssembly = await prompts.assemble({
        sessionId: "poteto-other-session",
      });
      const offSection = offAssembly.sections.find(
        (section) => section.name === "workflow:poteto-mode"
      );
      report.assertToBe(
        "",
        offSection?.text,
        "other session poteto section empty"
      );
      report.assertToBe(
        false,
        offAssembly.system.includes(String(onSection?.text).slice(0, 80)),
        "other session system prompt has no poteto text"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          initial,
          enabled,
          modeEvent,
          onSection,
          offSection: offSection?.text,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - GET/POST /workflow/sessions/:id/poteto round-trip and reject malformed bodies",
    async () => {
      const report = newReport();

      await sessions.createSession({
        sessionId: "poteto-http-session",
        title: "Poteto over HTTP",
      });
      const before = await request<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`
      );
      report.assertToBe(200, before.status, "GET poteto status");
      report.assertToBe(false, before.body.enabled, "initial http enabled");
      report.assertToBe("default", before.body.source, "initial http source");

      const on = await postJson<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`,
        { enabled: true }
      );
      report.assertToBe(201, on.status, "POST poteto status");
      report.assertToBe(true, on.body.enabled, "POST poteto enabled");
      report.assertToBe("session", on.body.source, "POST poteto source");

      const after = await request<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`
      );
      report.assertToBe(true, after.body.enabled, "GET after POST enabled");
      report.assertToBe("session", after.body.source, "GET after POST source");

      const off = await postJson<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`,
        { enabled: false }
      );
      report.assertToBe(201, off.status, "POST poteto off status");
      report.assertToBe(false, off.body.enabled, "POST poteto off enabled");

      const missing = await postJson<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`,
        {}
      );
      report.assertToBe(400, missing.status, "missing enabled is 400");

      const wrongType = await postJson<Record<string, any>>(
        `${baseUrl}/workflow/sessions/poteto-http-session/poteto`,
        { enabled: "yes" }
      );
      report.assertToBe(400, wrongType.status, "non-boolean enabled is 400");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          before: before.body,
          on: on.body,
          after: after.body,
          off: off.body,
          missing: missing.status,
          wrongType: wrongType.status,
        },
      });
    }
  );
});
