/**
 * The terminal bundle against the context its own manifest allows. A denied surface is a throwing
 * stub that looks like a function, so the builder is called, not only checked.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { terminalBundle } from "../../../../plugins/terminal/src/backend/bundle";
import type { TerminalBundleContext } from "../../../../plugins/terminal/src/shared/contracts";
import { TerminalLiveService } from "../../../../plugins/terminal/src/backend/services/TerminalLiveService";
import { commandEnvironment } from "../../../../src/backend/core/tools/childEnvironment";
import {
  normalizePluginCapabilities,
  restrictBundleContext,
} from "../../../../src/backend/plugins/capabilities";
import type { BundleContext } from "../../../../src/backend/plugins/types";
import { bootTerminalUnit, resetTerminalServices } from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const manifest = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../plugins/terminal/package.json"), "utf8")
).decaf.plugin as { capabilities: string[] };

describe("terminal bundle under the capabilities of its manifest", () => {
  const registerLlmProvider = vi.fn(() => () => undefined);
  const effects: Array<() => unknown> = [];
  let full: BundleContext;

  beforeEach(async () => {
    resetTerminalServices();
    vi.stubEnv("FAKE_PROVIDER_API_KEY", "fake-provider-key");
    const { bus, sessions } = await bootTerminalUnit(`terminal-bundle-${randomUUID()}`);
    full = {
      bus,
      sessions,
      context: undefined,
      plugin: { name: "@decaf-ts/harness-terminal", version: "0.0.0", directory: "." },
      tools: { register: () => () => undefined, settings: () => ({}), configure: () => undefined },
      commandEnvironment,
      llmCore: {},
      registerLlmProvider,
      registerModel: () => () => undefined,
      registerController: () => () => undefined,
      effect: (disposer: () => unknown) => effects.push(disposer),
    } as unknown as BundleContext;
  });

  afterEach(async () => {
    for (const dispose of effects.splice(0).reverse()) await dispose();
    vi.unstubAllEnvs();
    resetTerminalServices();
  });

  const restricted = (capabilities: readonly string[]) =>
    restrictBundleContext(full, normalizePluginCapabilities(capabilities));

  it("gives the agent terminal a builder that keeps the whole environment minus the internal names", async () => {
    vi.stubEnv("HARNESS__X", "fake-internal");
    const configure = vi.spyOn(TerminalLiveService.prototype, "configure");
    await terminalBundle.register(
      restricted(manifest.capabilities) as unknown as TerminalBundleContext
    );
    const builder = configure.mock.calls
      .map(([options]) => options.childEnvironment)
      .find((given) => given !== undefined);
    configure.mockRestore();
    const live = new TerminalLiveService();
    live.configure({ workspaceRoot: process.cwd(), childEnvironment: builder });
    const env = (live as unknown as { agentEnvironment(overrides: Record<string, string>): Record<string, string | undefined> }).agentEnvironment({});
    expect(env).toMatchObject({ TERM: "xterm-256color", PATH: process.env.PATH });
    expect(env).toHaveProperty("FAKE_PROVIDER_API_KEY", "fake-provider-key");
    expect(env).not.toHaveProperty("HARNESS__X");
    await live.dispose();
  });

  it("does not open the LLM core to the terminal plugin", () => {
    const context = restricted(manifest.capabilities);
    expect(() => context.registerLlmProvider?.({} as never)).toThrow(/declared capabilities: llm/);
    expect(registerLlmProvider).not.toHaveBeenCalled();
  });

  it("refuses the builders to a plugin that does not declare services", () => {
    const context = restricted(["tools"]);
    expect(() => context.commandEnvironment?.childEnvironment()).toThrow(
      /"commandEnvironment" requires one of the declared capabilities: services/
    );
  });
});
