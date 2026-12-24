import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { Adapter } from "@decaf-ts/core";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { validatePluginConfig } from "../../../src/backend/plugins/config";
import {
  HARNESS_PLUGINS_TOOL_NAME,
  HarnessPluginsTool,
  registerHarnessPluginsTool,
} from "../../../src/backend/plugins/tools/harness-plugins.tool";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
  toolCall,
} from "../core/tools/support";
import { describe, beforeEach, afterEach } from "vitest";

const REDACTED = "***redacted***";
const DEFAULT_SECRET = "sk-default-secret-1234567890";
const RUNTIME_SECRET = "sk-runtime-secret-1234567890";
const HANDLER_SECRET = "sk-handler-secret-1234567890";
const ACTIVATION_SECRET = "sk-activation-secret-1234567890";
const TOOL_SECRET = "sk-tool-secret-1234567890";
const DENIED_SECRET = "sk-denied-secret-1234567890";

const SCHEMA = {
  type: "object",
  properties: {
    endpoint: { type: "string" },
    apiKey: { type: "string" },
    retries: { type: "integer", minimum: 0, maximum: 100 },
    mode: { type: "string", enum: ["fast", "slow"] },
    tags: { type: "array", items: { type: "string" }, maxItems: 5 },
  },
  required: ["endpoint"],
  additionalProperties: false,
};

const DEFAULTS = {
  endpoint: "https://default.example.test",
  apiKey: DEFAULT_SECRET,
  retries: 1,
  mode: "fast",
  tags: ["a"],
};

interface Wp9Harness {
  loader: PluginLoaderService;
  tools: ToolRegistry;
  prompts: SystemPromptService;
}

function createHarness(
  root: string,
  options: {
    enabled?: string[];
    config?: Record<string, Record<string, unknown>>;
    persistConfig?: (
      name: string,
      config: Record<string, unknown>
    ) => void | Promise<void>;
  } = {}
): Wp9Harness {
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: root,
    maxConcurrent: 1,
  });
  const prompts = new SystemPromptService();
  const loader = new PluginLoaderService();
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      plugin,
      tools,
      prompts,
      skills: { registerProvider: () => () => undefined },
      effect: () => undefined,
    }) as unknown as BundleContext;
  loader.initialize(
    {
      roots: [root],
      installRoot: join(root, ".install"),
      enabled: options.enabled ?? [],
      ...(options.config ? { config: options.config } : {}),
      ...(options.persistConfig
        ? { persistConfig: options.persistConfig }
        : {}),
    },
    factory
  );
  return { loader, tools, prompts };
}

async function writeConfigPlugin(
  root: string,
  name: string,
  stateKey: string,
  toolName: string
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["tools"],
            bundles: ["./bundle.mjs"],
            config: {
              schema: SCHEMA,
              defaults: DEFAULTS,
              volatile: ["apiKey", "retries"],
            },
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  const source = `const state = globalThis[${JSON.stringify(stateKey)}] ?? (globalThis[${JSON.stringify(stateKey)}] = {
  registers: 0,
  unwinds: 0,
  changes: [],
  currentConfig: null,
  frozen: false,
});
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  register(ctx) {
    state.registers += 1;
    state.currentConfig = ctx.config;
    state.frozen = Object.isFrozen(ctx.config);
    if (ctx.config.endpoint === "https://fail.example.test") {
      throw new Error("activation failed with ${ACTIVATION_SECRET}");
    }
    ctx.effect(() => {
      state.unwinds += 1;
    }, { label: "wp9-config-effect" });
    ctx.onConfigChange((config, changedKeys) => {
      state.changes.push({
        config: JSON.parse(JSON.stringify(config)),
        changedKeys: [...changedKeys],
      });
      state.currentConfig = config;
      if (config.retries === 99) {
        throw new Error("volatile handler failed with ${HANDLER_SECRET}");
      }
    });
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description: "WP9 fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() {
        return JSON.stringify(state.currentConfig);
      },
    }));
  },
}];
`;
  await writeFile(join(directory, "bundle.mjs"), source, "utf8");
  return directory;
}

async function readToolConfig(
  harness: Wp9Harness,
  toolName: string,
  root: string
): Promise<Record<string, any>> {
  const tool = harness.tools.get(toolName) as any;
  const output = await tool.execute(
    {},
    { sessionId: "wp9-unit", workspaceRoot: root, workingDirectory: root }
  );
  const content = typeof output === "string" ? output : output.content;
  return JSON.parse(content);
}

async function captureError(
  action: () => Promise<unknown>
): Promise<Record<string, any> | undefined> {
  try {
    await action();
  } catch (error: unknown) {
    return error as Record<string, any>;
  }
  return undefined;
}

describe("plugin runtime config (WP9)", () => {
  const reporter = installReporter("unit-plugin-config-wp9");
  let root: string;

  beforeEach(async () => {
    root = await tempDir("harness-wp9-unit-");
  });

  afterEach(async () => {
    await removeDir(root);
  });

  void itReportsOnFailure(
    "STEP 1 - defaults apply and schema validation rejects invalid, unknown, and missing keys",
    async () => {
      const report = newReport();
      const name = "wp9-schema-plugin";
      const stateKey = `wp9_state_${randomUUID()}`;
      const toolName = "wp9_schema_tool";
      await writeConfigPlugin(root, name, stateKey, toolName);
      const harness = createHarness(root);
      try {
        const enabled = await harness.loader.enable(name);
        report.assertToBe(true, enabled.enabled, "plugin enabled");
        report.assertToBe("active", enabled.state, "plugin active");
        report.assertToEqual(
          DEFAULTS,
          harness.loader.currentConfig(name),
          "effective config starts from defaults"
        );
        report.assertToBe(
          REDACTED,
          enabled.config?.current?.apiKey,
          "status config redacts defaults"
        );
        report.assertToEqual(
          DEFAULTS,
          await readToolConfig(harness, toolName, root),
          "ctx.config carries the default config"
        );
        const state = (globalThis as Record<string, any>)[stateKey];
        report.assertToBe(true, state.frozen, "ctx.config is frozen");

        const invalidType = await captureError(() =>
          harness.loader.updateConfig(name, { retries: "many" }, { merge: false })
        );
        report.assertToBeDefined(invalidType, "invalid type rejected");
        report.assertToContain(
          String(invalidType?.message ?? ""),
          "PluginLoadError",
          "validation uses PluginLoadError"
        );
        report.assertToBe(400, invalidType?.code, "validation status code");
        report.assertToContain(
          String(invalidType?.message ?? ""),
          "expected type",
          "validation explains type mismatch"
        );

        const unknownKey = await captureError(() =>
          harness.loader.updateConfig(name, { bogus: true })
        );
        report.assertToBeDefined(unknownKey, "unknown key rejected");
        report.assertToContain(
          String(unknownKey?.message ?? ""),
          "unknown config key",
          "unknown key message"
        );

        const missingRequiredIssues = validatePluginConfig(SCHEMA, {
          retries: 2,
        });
        report.assertToBe(
          true,
          missingRequiredIssues.some((issue) =>
            issue.includes("config.endpoint: is required")
          ),
          "required key is reported missing"
        );

        const missingRequired = await captureError(() =>
          harness.loader.updateConfig(name, { endpoint: null })
        );
        report.assertToBeDefined(missingRequired, "null required value rejected");
        report.assertToContain(
          String(missingRequired?.message ?? ""),
          "expected type string",
          "required value type message"
        );

        report.assertToEqual(
          DEFAULTS,
          harness.loader.currentConfig(name),
          "failed validation leaves config unchanged"
        );

        const valid = await harness.loader.updateConfig(name, {
          endpoint: "https://updated.example.test",
          tags: ["b", "c"],
        });
        report.assertToBe(
          "https://updated.example.test",
          valid.config?.current?.endpoint,
          "valid update applied"
        );
        report.assertToEqual(
          ["b", "c"],
          harness.loader.currentConfig(name)?.tags,
          "valid array update applied"
        );
      } finally {
        await harness.loader.disable(name).catch(() => undefined);
        delete (globalThis as Record<string, unknown>)[stateKey];
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { name },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - runtime update persists, survives cold boot, redacts status/inspect, and volatile changes do not unwind",
    async () => {
      const report = newReport();
      const name = "wp9-volatile-plugin";
      const stateKey = `wp9_state_${randomUUID()}`;
      const toolName = "wp9_volatile_tool";
      const persisted: Record<string, Record<string, unknown>> = {};
      const persistCalls: Array<Record<string, unknown>> = [];
      await writeConfigPlugin(root, name, stateKey, toolName);
      const harness = createHarness(root, {
        persistConfig: (plugin, config) => {
          persistCalls.push(JSON.parse(JSON.stringify(config)));
          persisted[plugin] = JSON.parse(JSON.stringify(config));
        },
      });
      try {
        await harness.loader.enable(name);
        const state = (globalThis as Record<string, any>)[stateKey];
        const registersBefore = state.registers;
        const unwindsBefore = state.unwinds;

        const status = await harness.loader.updateConfig(name, {
          apiKey: RUNTIME_SECRET,
          retries: 3,
        });
        report.assertToBe(true, status.enabled, "plugin stays enabled");
        report.assertToBe("active", status.state, "plugin stays active");
        report.assertToBe(
          REDACTED,
          status.config?.current?.apiKey,
          "status redacts secret config"
        );
        report.assertToBe(
          false,
          JSON.stringify(status).includes(RUNTIME_SECRET),
          "status JSON omits raw secret"
        );
        report.assertToBe(
          RUNTIME_SECRET,
          harness.loader.currentConfig(name)?.apiKey,
          "plugin runtime config keeps raw value"
        );
        report.assertToBe(
          registersBefore,
          state.registers,
          "volatile update does not re-register"
        );
        report.assertToBe(
          unwindsBefore,
          state.unwinds,
          "volatile update does not unwind effects"
        );
        report.assertToEqual(
          ["apiKey", "retries"],
          state.changes[state.changes.length - 1]?.changedKeys,
          "config change handler notified with changed keys"
        );
        report.assertToBe(
          RUNTIME_SECRET,
          (await readToolConfig(harness, toolName, root)).apiKey,
          "plugin sees updated config through handler"
        );
        report.assertToBe(
          RUNTIME_SECRET,
          persisted[name]?.apiKey,
          "config persisted through persistConfig"
        );
        report.assertToBe(1, persistCalls.length, "persistConfig called once");

        const failed = await captureError(() =>
          harness.loader.updateConfig(name, { retries: 99 })
        );
        report.assertToBeDefined(failed, "throwing config handler fails update");
        report.assertToContain(
          String(failed?.message ?? ""),
          "volatile handler failed",
          "handler failure surfaced"
        );
        report.assertToBe(
          false,
          String(failed?.message ?? "").includes(HANDLER_SECRET),
          "handler failure message redacts secret"
        );
        report.assertToBe(
          3,
          harness.loader.currentConfig(name)?.retries,
          "in-memory config restored after volatile failure"
        );
        report.assertToBe(
          3,
          persisted[name]?.retries,
          "persisted config restored after volatile failure"
        );
        report.assertToBe(
          3,
          (await readToolConfig(harness, toolName, root)).retries,
          "active plugin behavior restored after volatile failure"
        );

        await harness.loader.disable(name).catch(() => undefined);
        const rebooted = createHarness(root, {
          enabled: [name],
          config: persisted,
        });
        try {
          await rebooted.loader.activateAll();
          const rebootedStatus = (
            await rebooted.loader.status()
          ).find((entry) => entry.name === name);
          report.assertToBe(true, rebootedStatus?.enabled, "cold boot enabled");
          report.assertToBe(
            REDACTED,
            rebootedStatus?.config?.current?.apiKey,
            "cold boot status redacts secret"
          );
          report.assertToBe(
            RUNTIME_SECRET,
            rebooted.loader.currentConfig(name)?.apiKey,
            "persisted config survives cold boot"
          );
          report.assertToBe(
            RUNTIME_SECRET,
            (await readToolConfig(rebooted, toolName, root)).apiKey,
            "ctx.config carries persisted config after cold boot"
          );
        } finally {
          await rebooted.loader.disable(name).catch(() => undefined);
        }
      } finally {
        await harness.loader.disable(name).catch(() => undefined);
        delete (globalThis as Record<string, unknown>)[stateKey];
      }
      await submitReport(reporter, report, { status: 200, data: { persisted } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - non-volatile update re-activates and activation failure rolls back config and active behavior",
    async () => {
      const report = newReport();
      const name = "wp9-reactivate-plugin";
      const stateKey = `wp9_state_${randomUUID()}`;
      const toolName = "wp9_reactivate_tool";
      const persisted: Record<string, Record<string, unknown>> = {};
      await writeConfigPlugin(root, name, stateKey, toolName);
      const harness = createHarness(root, {
        persistConfig: (plugin, config) => {
          persisted[plugin] = JSON.parse(JSON.stringify(config));
        },
      });
      try {
        await harness.loader.enable(name);
        const state = (globalThis as Record<string, any>)[stateKey];
        const registersBefore = state.registers;
        const unwindsBefore = state.unwinds;

        const status = await harness.loader.updateConfig(name, {
          mode: "slow",
        });
        report.assertToBe("slow", status.config?.current?.mode, "mode updated");
        report.assertToBe(
          registersBefore + 1,
          state.registers,
          "non-volatile update re-registers plugin"
        );
        report.assertToBe(
          unwindsBefore + 1,
          state.unwinds,
          "non-volatile update unwinds previous effects"
        );
        report.assertToBe(
          "slow",
          (await readToolConfig(harness, toolName, root)).mode,
          "new active behavior uses updated config"
        );

        const registersBeforeFailure = state.registers;
        const failed = await captureError(() =>
          harness.loader.updateConfig(name, {
            endpoint: "https://fail.example.test",
          })
        );
        report.assertToBeDefined(failed, "activation failure surfaced");
        report.assertToContain(
          String(failed?.message ?? ""),
          "PluginLoadError",
          "failure uses PluginLoadError"
        );
        report.assertToContain(
          String(failed?.message ?? ""),
          "activation failed",
          "failure carries activation detail"
        );
        report.assertToContain(
          String(failed?.message ?? ""),
          "previous config restored",
          "failure reports rollback"
        );
        report.assertToBe(
          false,
          String(failed?.message ?? "").includes(ACTIVATION_SECRET),
          "failure message redacts secret"
        );
        report.assertToBe(
          "https://default.example.test",
          harness.loader.currentConfig(name)?.endpoint,
          "in-memory config restored"
        );
        report.assertToEqual(
          { mode: "slow" },
          persisted[name],
          "persisted config restored"
        );
        const after = (
          await harness.loader.status()
        ).find((entry) => entry.name === name);
        report.assertToBe(true, after?.enabled, "plugin re-activated with previous config");
        report.assertToBe("active", after?.state, "plugin state active after rollback");
        report.assertToBe(
          "slow",
          (await readToolConfig(harness, toolName, root)).mode,
          "active behavior restored after activation failure"
        );
        report.assertToBe(
          "https://default.example.test",
          (await readToolConfig(harness, toolName, root)).endpoint,
          "previous endpoint active after rollback"
        );
        report.assertToBe(
          registersBeforeFailure + 2,
          state.registers,
          "failed activation and rollback re-activation both ran"
        );

        const persistFail = createHarness(root, {
          enabled: [name],
          config: persisted,
          persistConfig: (plugin, config) => {
            if (config.mode === "fast") {
              throw new Error("disk full");
            }
            persisted[plugin] = JSON.parse(JSON.stringify(config));
          },
        });
        try {
          await persistFail.loader.activateAll();
          const failedPersist = await captureError(() =>
            persistFail.loader.updateConfig(name, { mode: "fast" })
          );
          report.assertToBeDefined(failedPersist, "persist failure surfaced");
          report.assertToBe(
            "slow",
            persistFail.loader.currentConfig(name)?.mode,
            "persist failure keeps previous config"
          );
          report.assertToBe(
            "slow",
            (await readToolConfig(persistFail, toolName, root)).mode,
            "persist failure keeps previous active behavior"
          );
        } finally {
          await persistFail.loader.disable(name).catch(() => undefined);
        }
      } finally {
        await harness.loader.disable(name).catch(() => undefined);
        delete (globalThis as Record<string, unknown>)[stateKey];
      }
      await submitReport(reporter, report, { status: 200, data: { persisted } });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - update_config is approval-gated through harness_plugins and redacts the returned config",
    async () => {
      const report = newReport();
      const name = "wp9-tool-plugin";
      const stateKey = `wp9_state_${randomUUID()}`;
      const toolName = "wp9_tool_plugin_tool";
      await writeConfigPlugin(root, name, stateKey, toolName);
      const harness = createHarness(root);
      const sessions = new SessionLogService();
      const alias = `wp9-tool-${randomUUID()}`;
      let dispose: (() => void) | undefined;
      try {
        await sessions.initialize({ adapter: "ram", alias });
        const session = await sessions.createSession({ title: "wp9 config" });
        await harness.loader.enable(name);
        const approvals: string[] = [];
        const registry = new ToolRegistry();
        registry.configure({
          guardMode: "ask",
          workspaceRoot: root,
          maxConcurrent: 1,
          approvalHandler: (request: any) => {
            approvals.push(request.call.id);
            return true;
          },
        });
        dispose = registerHarnessPluginsTool(registry, harness.loader);
        const tool = new HarnessPluginsTool(harness.loader);
        report.assertToBe(true, tool.requiresApproval, "tool requires approval");
        report.assertToBe(
          false,
          tool.requiresApprovalFor?.({ action: "list" }),
          "list is free"
        );
        report.assertToBe(
          true,
          tool.requiresApprovalFor?.({ action: "update_config" }),
          "update_config requires approval"
        );

        const [allowed] = await registry.execute(session.sessionId, [
          toolCall("wp9-update-config", HARNESS_PLUGINS_TOOL_NAME, {
            action: "update_config",
            target: name,
            config: { apiKey: TOOL_SECRET },
          }),
        ]);
        report.assertToBe(false, allowed.isError, "approved update_config runs");
        report.assertToEqual(["wp9-update-config"], approvals, "approval requested");
        const payload = JSON.parse(allowed.content);
        report.assertToBe(
          REDACTED,
          payload.plugin?.config?.current?.apiKey,
          "tool output redacts config secret"
        );
        report.assertToBe(
          TOOL_SECRET,
          harness.loader.currentConfig(name)?.apiKey,
          "approved update applied"
        );

        registry.configure({
          guardMode: "never",
          workspaceRoot: root,
          maxConcurrent: 1,
        });
        const [denied] = await registry.execute(session.sessionId, [
          toolCall("wp9-update-config-denied", HARNESS_PLUGINS_TOOL_NAME, {
            action: "update_config",
            target: name,
            config: { apiKey: DENIED_SECRET },
          }),
        ]);
        report.assertToBe(true, denied.isError, "guard mode never denies");
        report.assertToBe(
          "APPROVAL_REJECTED",
          denied.error?.code,
          "denial code is APPROVAL_REJECTED"
        );
        report.assertToBe(
          TOOL_SECRET,
          harness.loader.currentConfig(name)?.apiKey,
          "denied update leaves config unchanged"
        );
      } finally {
        dispose?.();
        await harness.loader.disable(name).catch(() => undefined);
        Adapter.unregister(alias);
        delete (globalThis as Record<string, unknown>)[stateKey];
      }
      await submitReport(reporter, report, { status: 200, data: { name } });
    }
  );
});
