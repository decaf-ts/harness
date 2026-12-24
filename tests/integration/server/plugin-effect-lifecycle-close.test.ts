import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-effect-close-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-effect-close-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface EffectState {
  order: string[];
  release?: () => void;
}

async function writeCloseEffectsPlugin(
  root: string,
  name: string,
  stateKey: string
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
        decaf: { plugin: { bundles: ["./bundle.mjs"] } },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `const state = globalThis[${JSON.stringify(stateKey)}];
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-close-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("sync-first");
    }, { label: "close-sync-first", group: "close" });
    ctx.effect(async () => {
      state.order.push("async-start");
      await gate;
      state.order.push("async-end");
    }, { label: "close-async-middle", group: "close" });
    ctx.effect(() => {
      state.order.push("sync-last");
    }, { label: "close-sync-last", group: "close" });
  },
}];
`,
    "utf8"
  );
  return directory;
}

async function writeSecretDiagnosticsPlugin(
  root: string,
  name: string,
  stateKey: string,
  values: {
    bearerLabel: string;
    dbGroup: string;
    oversizedLabel: string;
    oversizedMessage: string;
  }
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
        decaf: { plugin: { bundles: ["./bundle.mjs"] } },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `const state = globalThis[${JSON.stringify(stateKey)}];
const bearerLabel = ${JSON.stringify(values.bearerLabel)};
const dbGroup = ${JSON.stringify(values.dbGroup)};
const oversizedLabel = ${JSON.stringify(values.oversizedLabel)};
const oversizedMessage = ${JSON.stringify(values.oversizedMessage)};
export const bundles = [{
  name: "wp1-secret-diagnostics-bundle",
  register(ctx) {
    ctx.effect(() => undefined, { label: bearerLabel, group: dbGroup });
    ctx.effect(() => undefined, { label: oversizedLabel, group: "diagnostics" });
    ctx.effect(() => {
      state.order.push("secret-fail");
      throw new Error(oversizedMessage);
    }, { label: oversizedLabel, group: dbGroup });
  },
}];
`,
    "utf8"
  );
  return directory;
}

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

async function bootServer(
  pluginRoot: string,
  name: string
): Promise<HarnessServer> {
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  const server = await bootstrapHarnessServer({
    profile: "base",
    persistence: { adapter: "ram", alias: `wp1-close-${randomUUID()}` },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [pluginRoot],
    enabledPlugins: [name],
  });
  return server.listen();
}

describe("harness server integration: shutdown awaits plugin effects in reverse order", () => {
  const reporter = installReporter(
    "integration-server-plugin-effect-lifecycle-close"
  );

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - server.close() awaits an enabled plugin's reverse-order async disposer before settling",
    async () => {
      const report = newReport();
      const root = await mkdtemp(join(tmpdir(), "harness-effect-close-plugins-"));
      const name = "wp1-close-effects";
      const stateKey = `__wp1Close_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;
      await writeCloseEffectsPlugin(root, name, stateKey);

      let server: HarnessServer | undefined;
      let settled = false;
      let closePromise: Promise<void> | undefined;
      let closeError: unknown;
      try {
        server = await bootServer(root, name);
        report.assertToBe(
          true,
          server.loader.isEnabled(name),
          "plugin enabled at boot"
        );

        closePromise = server.close().then(
          () => {
            settled = true;
          },
          (error) => {
            closeError = error;
            settled = true;
          }
        );

        await waitFor(
          async () => state.order.length,
          (count) => count >= 2
        );
        await sleep(25);

        report.assertToBe(
          false,
          settled,
          "server.close() does not settle before the async disposer resolves"
        );
        report.assertToEqual(
          ["sync-last", "async-start"],
          [...state.order],
          "server.close() unwinds in reverse order and pauses at the async disposer"
        );

        state.release!();
        await closePromise;
        report.assertToBe(true, settled, "server.close() settles after release");
        report.assertToBe(
          undefined,
          closeError,
          "server.close() completes without error"
        );
        report.assertToEqual(
          ["sync-last", "async-start", "async-end", "sync-first"],
          [...state.order],
          "remaining sync disposer runs after the async disposer settles"
        );
        report.assertToBe(
          false,
          server.loader.isEnabled(name),
          "plugin disabled by shutdown"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { order: state.order },
        });
      } finally {
        state.release?.();
        if (closePromise) {
          await closePromise.catch(() => undefined);
        } else if (server) {
          await server.close().catch(() => undefined);
        }
        delete (globalThis as Record<string, any>)[stateKey];
        await removeDir(root);
      }
    }
  );

  void itReportsOnFailure(
    "STEP 2 - GET /plugins redacts and bounds secret-shaped effect diagnostics before and after unwind",
    async () => {
      const report = newReport();
      const root = await mkdtemp(join(tmpdir(), "harness-effect-secret-plugins-"));
      const name = "wp1-secret-diagnostics";
      const stateKey = `__wp1SecretClose_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      const rawSecret = "sk-abcdefghijklmnopqrstuvwxyz0123456789";
      const rawPassword = "SuperSecretPassw0rd";
      const bearerLabel = `Bearer ${rawSecret}`;
      const dbGroup = `postgres://harnessuser:${rawPassword}@db.internal/harness`;
      const oversizedLabel = `safe-\u001b[31mred\nline\t${"x".repeat(200)}`;
      const oversizedMessage = `${bearerLabel} ${dbGroup} ${"m".repeat(700)}`;

      await writeSecretDiagnosticsPlugin(root, name, stateKey, {
        bearerLabel,
        dbGroup,
        oversizedLabel,
        oversizedMessage,
      });

      let server: HarnessServer | undefined;
      try {
        server = await bootServer(root, name);
        const url = `${serverUrl(server)}/plugins`;

        const initial = await request<PluginStatus[]>(url);
        report.assertToBe(200, initial.status, "GET /plugins initial status");
        const enabledEntry = initial.body.find((entry) => entry.name === name);
        report.assertToBeDefined(enabledEntry, "plugin listed by GET /plugins");
        report.assertToBe(true, enabledEntry?.enabled, "plugin enabled at boot");
        report.assertToBe(
          3,
          enabledEntry?.effects?.length ?? 0,
          "GET /plugins reports the labelled effect tree"
        );
        for (const effect of enabledEntry?.effects ?? []) {
          for (const value of [effect.label, effect.group]) {
            if (value === undefined) continue;
            report.assertToBe(
              true,
              value.length <= 128,
              "GET /plugins effect metadata is bounded"
            );
            report.assertToBe(
              false,
              hasControlCharacters(value),
              "GET /plugins effect metadata has no control characters"
            );
            report.assertToBe(
              false,
              value.includes(rawSecret) || value.includes(rawPassword),
              "GET /plugins effect metadata does not leak raw secrets"
            );
          }
        }
        const initialJson = JSON.stringify(initial.body);
        report.assertToBe(
          false,
          initialJson.includes(rawSecret) || initialJson.includes(rawPassword),
          "GET /plugins payload does not leak raw secrets"
        );

        const disabled = await server.loader.disable(name);
        report.assertToBe(false, disabled.enabled, "plugin disabled");
        const failures = disabled.unwindErrors ?? [];
        report.assertToBe(1, failures.length, "one unwind failure recorded");
        report.assertToBe(
          false,
          failures[0]?.message.includes(rawSecret) === true ||
            failures[0]?.message.includes(rawPassword) === true,
          "unwind failure message is redacted"
        );
        report.assertToBe(
          true,
          (failures[0]?.message.length ?? 0) <= 500,
          "unwind failure message is bounded"
        );
        report.assertToBe(
          true,
          (failures[0]?.label?.length ?? 0) <= 128,
          "unwind failure label is bounded"
        );
        report.assertToBe(
          false,
          hasControlCharacters(failures[0]?.label ?? ""),
          "unwind failure label has no control characters"
        );

        const after = await request<PluginStatus[]>(url);
        report.assertToBe(200, after.status, "GET /plugins after disable");
        const disabledEntry = after.body.find((entry) => entry.name === name);
        report.assertToBeDefined(disabledEntry, "disabled plugin still listed");
        report.assertToBe(false, disabledEntry?.enabled, "plugin disabled");
        report.assertToBe(
          undefined,
          disabledEntry?.effects,
          "GET /plugins reports no active effects"
        );
        report.assertToEqual(
          failures,
          disabledEntry?.unwindErrors ?? [],
          "GET /plugins exposes redacted bounded unwind errors"
        );
        const afterJson = JSON.stringify(after.body);
        report.assertToBe(
          false,
          afterJson.includes(rawSecret) || afterJson.includes(rawPassword),
          "GET /plugins after unwind does not leak raw secrets"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: {
            initial: initial.body,
            after: after.body,
            order: state.order,
          },
        });
      } finally {
        if (server) {
          await server.close().catch(() => undefined);
        }
        delete (globalThis as Record<string, any>)[stateKey];
        await removeDir(root);
      }
    }
  );
});
