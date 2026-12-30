import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { HarnessError } from "../../../src/shared/errors";
import {
  HARNESS_SERVICE_REPLACED_EVENT,
  HARNESS_SERVICE_RESTORED_EVENT,
  type ServiceChangeEvent,
  type ServiceRegistryEventPayload,
} from "../../../src/backend/core/registry/HarnessRegistry";
import {
  PROTECTED_SEAM_KEYS,
  assertReplaceableSeamKey,
} from "../../../src/backend/core/registry/ReplaceableService";
import type { BundleContext, PluginStatus } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  sleep,
  submitReport,
  waitFor,
} from "../core/tools/support";
import { uniqueName, writeFixturePlugin } from "./wp2-support";
import {
  cleanupWp5Harness,
  createWp5Harness,
  initializeWp5Harness,
  type Wp5Harness,
} from "./wp5-support";
import { describe, beforeEach, afterEach } from "vitest";

function captureError(action: () => unknown): unknown {
  try {
    action();
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

function errorCode(error: unknown): number | undefined {
  return (error as { code?: number } | undefined)?.code;
}

function errorText(error: unknown): string {
  return error === undefined || error === null ? "" : String(error);
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((entry) => entry.name === name);
}

interface ProviderWithdrawalState {
  activations: Record<string, number>;
  markers: Record<string, string>;
  disposed: string[];
  providerCtx?: BundleContext;
  consumerCtx?: BundleContext;
  providerDisposerType?: string;
}

interface ScopeResolved {
  parentBefore?: string;
  childKey?: string;
  childParent?: string;
  childProperty?: string;
  childRequire?: string;
  parentAfterExtend?: string;
  sibling?: string;
  childStill?: string;
  parentStill?: string;
  isolateError?: { code?: number; message: string } | null;
  isolatePropertyError?: { code?: number; message: string } | null;
  isolateAliasError?: { code?: number; message: string } | null;
  parentAfterIsolate?: string;
  siblingAfterIsolate?: string;
  scopedChild?: string;
  scopedParentError?: { code?: number; message: string } | null;
}

interface ScopeState {
  activations: Record<string, number>;
  resolved: ScopeResolved;
  childCtx?: BundleContext;
  siblingCtx?: BundleContext;
  isolatedCtx?: BundleContext;
  scopedCtx?: BundleContext;
  scopedDisposerType?: string;
  parentCtx?: BundleContext;
}

interface SeamReplacementState {
  activations: Record<string, number>;
  disposed: string[];
  consumerCtx?: BundleContext;
  replacerCtx?: BundleContext;
  markersAfterReplace?: Record<string, string>;
  consumerSnapshots?: string[];
}

interface SeamReloadState {
  activations: Record<string, number>;
  disposed: string[];
  consumerSnapshots: string[];
  replacerSnapshots: string[];
  markersAfterReplace?: string;
  consumerCtx?: BundleContext;
  replacerCtx?: BundleContext;
}

describe("WP5 service registry, scoped contexts, and replaceable core seams", () => {
  const reporter = installReporter("unit-wp5-registry-scopes-seams");
  let harness: Wp5Harness;
  const injectableKeys: string[] = [];

  beforeEach(async () => {
    harness = await createWp5Harness();
  });

  afterEach(async () => {
    await cleanupWp5Harness(harness);
    const cache = (
      Injectables.getRegistry() as unknown as {
        cache: Record<PropertyKey, unknown>;
      }
    ).cache;
    for (const key of injectableKeys.splice(0)) {
      delete cache[Symbol.for(key)];
    }
  });

  void itReportsOnFailure(
    "STEP 1 - resolveService precedence is explicit providers -> seam proxy -> Injectables, with LIFO disposer restore and seam-aware capability resolution",
    async () => {
      const report = newReport();
      const injectableKey = "tools";
      injectableKeys.push(injectableKey);
      const injectable = { marker: "injectable-tools" };
      Injectables.register(
        injectable as never,
        Symbol.for(injectableKey) as never,
        { singleton: true } as never
      );

      report.assertToBe(
        injectable,
        harness.registry.resolveService("tools"),
        "Injectables fallback resolves when no seam or explicit provider exists"
      );
      report.assertToBe(
        true,
        harness.registry.hasService("tools"),
        "hasService reports the Injectables fallback"
      );

      const seamBase = {
        marker: "seam-tools",
        list: () => [{ name: "seam_tool" }],
      };
      const seam = harness.registry.defineSeam("tools", seamBase);
      const proxy = seam.proxy();
      report.assertToBe(proxy, seam.proxy(), "seam proxy identity is stable");
      report.assertToBe(
        proxy,
        harness.registry.resolveService("tools"),
        "seam proxy takes precedence over Injectables fallback"
      );
      report.assertToBe(
        proxy,
        harness.registry.resolveService("harness-tools"),
        "seam proxy resolves through the harness service alias"
      );
      report.assertToBe(
        "seam-tools",
        (harness.registry.resolveService("tools") as Record<string, unknown>)[
          "marker"
        ],
        "seam base is the current implementation"
      );
      report.assertToBe(
        true,
        harness.registry.hasService("harness-tools"),
        "hasService reports the seam through the service alias"
      );
      report.assertToBe(
        true,
        harness.registry.has("tools"),
        "capability has reports the seam binding"
      );
      report.assertToBe(
        proxy,
        harness.registry.resolve("tools"),
        "capability resolve returns the seam proxy"
      );

      const changes: ServiceChangeEvent[] = [];
      const disposeChanges = harness.registry.onServiceChange((event) =>
        changes.push(event)
      );
      const first = { marker: "provider-first" };
      const second = { marker: "provider-second" };
      const disposeFirst = harness.registry.provide(
        "tools",
        first,
        "explicit-owner-a"
      );
      const disposeSecond = harness.registry.provide(
        "tools",
        second,
        "explicit-owner-b"
      );
      report.assertToBe(
        second,
        harness.registry.resolveService("tools"),
        "latest explicit provider wins over the seam proxy"
      );
      report.assertToEqual(
        [
          { key: "tools", value: first, owner: "explicit-owner-a" },
          { key: "tools", value: second, owner: "explicit-owner-b" },
        ],
        harness.registry.serviceProviders("tools"),
        "provider stack records both explicit providers in push order"
      );
      report.assertToEqual(
        [
          {
            type: "provided",
            key: "tools",
            owner: "explicit-owner-a",
          },
          {
            type: "provided",
            key: "tools",
            owner: "explicit-owner-b",
          },
        ],
        changes.slice(0, 2),
        "onServiceChange reports both explicit provisions"
      );

      disposeSecond();
      disposeSecond();
      report.assertToBe(
        first,
        harness.registry.resolveService("tools"),
        "disposing the latest provider restores the previous provider and is idempotent"
      );
      disposeFirst();
      report.assertToBe(
        proxy,
        harness.registry.resolveService("tools"),
        "disposing the last provider falls back to the seam proxy"
      );
      report.assertToBe(
        "seam-tools",
        (harness.registry.resolveService("tools") as Record<string, unknown>)[
          "marker"
        ],
        "restored seam base resolves after explicit providers withdraw"
      );
      report.assertToEqual(
        [
          { type: "withdrawn", key: "tools", owner: "explicit-owner-b" },
          { type: "withdrawn", key: "tools", owner: "explicit-owner-a" },
        ],
        changes.slice(2, 4),
        "onServiceChange reports withdrawals in reverse provider order"
      );
      disposeChanges();

      const explicitCapability = { marker: "capability-explicit" };
      const disposeCapability = harness.registry.register(
        "tools",
        explicitCapability
      );
      report.assertToBe(
        explicitCapability,
        harness.registry.resolve("tools"),
        "explicit capability binding wins over the seam proxy"
      );
      disposeCapability();
      report.assertToBe(
        proxy,
        harness.registry.resolve("tools"),
        "disposing the explicit capability restores seam resolution"
      );
      report.assertToBe(
        true,
        harness.registry.has("tools"),
        "capability has stays true while the seam exists"
      );

      harness.registry.clearSeams();
      report.assertToBe(
        injectable,
        harness.registry.resolveService("tools"),
        "With Injectables as the final fallback"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          seamKeys: harness.registry.seamKeys(),
          changes,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - ctx.services.provide registers a provider stack entry whose withdrawal re-reconciles inject dependents, and ctx.resolve observes registry precedence",
    async () => {
      const report = newReport();
      const serviceKey = uniqueName("wp5-ctx-service");
      const providerName = "wp5-ctx-provider-fixture";
      const providerId = "wp5-ctx-provider";
      const consumerName = "wp5-ctx-consumer-fixture";
      const consumerId = "wp5-ctx-consumer";
      const stateKey = uniqueName("__wp5ProviderState");
      const state: ProviderWithdrawalState = {
        activations: {},
        markers: {},
        disposed: [],
      };
      (globalThis as Record<string, unknown>)[stateKey] = state;

      await writeFixturePlugin(harness.pluginsRoot, providerName, {
        id: providerId,
        capabilities: ["services"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-provider-bundle",
  register(ctx) {
    state.activations.provider = (state.activations.provider ?? 0) + 1;
    state.providerCtx = ctx;
    const dispose = ctx.services.provide(
      ${JSON.stringify(serviceKey)},
      { marker: "ctx-provided" },
      { label: "WP5 Fixture Service", description: "Provided through ctx.services" }
    );
    state.providerDisposerType = typeof dispose;
  },
}];\n`,
      });
      await writeFixturePlugin(harness.pluginsRoot, consumerName, {
        id: consumerId,
        capabilities: ["services"],
        inject: [serviceKey],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-consumer-bundle",
  register(ctx) {
    state.activations.consumer = (state.activations.consumer ?? 0) + 1;
    state.consumerCtx = ctx;
    state.markers.consumer = ctx.resolve(${JSON.stringify(serviceKey)}).marker;
    ctx.effect(
      () => { state.disposed.push("consumer-dispose"); },
      { label: "wp5-consumer-dispose" }
    );
  },
}];\n`,
      });
      await initializeWp5Harness(harness);

      const pending = await harness.loader.enable(consumerName);
      report.assertToBe(false, pending.enabled, "consumer pending before provider");
      report.assertToBe("pending", pending.state, "consumer state pending");
      report.assertToEqual(
        [serviceKey],
        pending.missingServices ?? [],
        "consumer reports the missing service key"
      );
      report.assertToBe(
        undefined,
        state.activations.consumer,
        "consumer bundle did not run while pending"
      );

      const providerStatus = await harness.loader.enable(providerName);
      await harness.loader.status();
      report.assertToBe(true, providerStatus.enabled, "provider active after enable");
      report.assertToBe("active", providerStatus.state, "provider state active");
      report.assertToBe(
        "function",
        state.providerDisposerType,
        "ctx.services.provide returns a disposer"
      );
      report.assertToBe(
        1,
        state.activations.provider,
        "provider registered once"
      );
      const consumerStatus = statusOf(
        await harness.loader.status(),
        consumerName
      );
      report.assertToBe(
        true,
        consumerStatus?.enabled,
        "ctx.services.provide reactivates the pending inject consumer"
      );
      report.assertToBe("active", consumerStatus?.state, "consumer state active");
      report.assertToBe(1, state.activations.consumer, "consumer registered once");
      report.assertToBe(
        "ctx-provided",
        state.markers.consumer,
        "consumer resolved the context-provided implementation"
      );
      report.assertToBe(
        true,
        harness.registry.hasService(serviceKey),
        "registry has the context-provided service"
      );
      const records = harness.registry.serviceProviders(serviceKey);
      report.assertToBe(1, records.length, "one provider record");
      report.assertToBe(providerId, records[0]?.owner, "provider owner is the plugin id");
      report.assertToBe(
        "ctx-provided",
        (records[0]?.value as { marker?: string } | undefined)?.marker,
        "provider value is recorded"
      );
      report.assertToBe(
        "ctx-provided",
        state.consumerCtx?.resolve<{ marker: string }>(serviceKey).marker,
        "ctx.resolve resolves the context-provided service"
      );
      report.assertToBe(
        "ctx-provided",
        state.providerCtx?.resolve<{ marker: string }>(serviceKey).marker,
        "provider context resolves through the same stack"
      );

      const disposeExternal = harness.registry.provide(
        serviceKey,
        { marker: "external-latest" },
        "external-owner"
      );
      await harness.loader.status();
      report.assertToEqual(
        2,
        harness.registry.serviceProviders(serviceKey).length,
        "external provider stacks on top of ctx.services.provide"
      );
      report.assertToBe(
        "external-latest",
        state.consumerCtx?.resolve<{ marker: string }>(serviceKey).marker,
        "latest explicit provider wins for ctx.resolve"
      );
      report.assertToBe(
        1,
        state.activations.consumer,
        "stacking another provider does not restart an already-satisfied consumer"
      );
      disposeExternal();
      await harness.loader.status();
      report.assertToBe(
        "ctx-provided",
        state.consumerCtx?.resolve<{ marker: string }>(serviceKey).marker,
        "disposing the external provider restores the context provider"
      );
      report.assertToBe(
        1,
        state.activations.consumer,
        "consumer is not restarted by an overriding provider withdrawal"
      );

      const disabledProvider = await harness.loader.disable(providerName);
      report.assertToBe(
        false,
        disabledProvider.enabled,
        "provider disabled"
      );
      report.assertToBe("inactive", disabledProvider.state, "provider inactive after disable");
      await harness.loader.status();
      const afterWithdraw = statusOf(
        await harness.loader.status(),
        consumerName
      );
      report.assertToBe(
        false,
        afterWithdraw?.enabled,
        "provider withdrawal unwinds the inject consumer"
      );
      report.assertToBe("pending", afterWithdraw?.state, "consumer pending after withdrawal");
      report.assertToEqual(
        [serviceKey],
        afterWithdraw?.missingServices ?? [],
        "consumer reports the withdrawn service key"
      );
      report.assertToBe(
        1,
        state.activations.consumer,
        "consumer was not re-registered during withdrawal"
      );
      report.assertToBe(
        1,
        state.disposed.filter((entry) => entry === "consumer-dispose").length,
        "consumer effect unwound once on withdrawal"
      );
      report.assertToBe(
        false,
        harness.registry.hasService(serviceKey),
        "registry no longer has the withdrawn service"
      );
      report.assertToEqual(
        [],
        harness.registry.serviceProviders(serviceKey),
        "provider stack is empty after withdrawal"
      );
      const gone = captureError(() =>
        harness.registry.resolveService(serviceKey)
      );
      report.assertToBe(503, errorCode(gone), "withdrawn service raises 503");
      report.assertToContain(
        errorText(gone),
        "ServiceUnavailableError",
        "withdrawn service error name is ServiceUnavailableError"
      );

      await harness.loader.enable(providerName);
      await harness.loader.status();
      const reactivated = statusOf(
        await harness.loader.status(),
        consumerName
      );
      report.assertToBe(
        true,
        reactivated?.enabled,
        "re-providing reactivates the inject consumer"
      );
      report.assertToBe("active", reactivated?.state, "consumer active after re-provide");
      report.assertToBe(
        2,
        state.activations.provider,
        "provider activated exactly twice"
      );
      report.assertToBe(
        2,
        state.activations.consumer,
        "consumer reactivated exactly once"
      );
      report.assertToBe(
        "ctx-provided",
        state.markers.consumer,
        "consumer resolved the restored provider"
      );
      report.assertToBe(
        1,
        state.disposed.filter((entry) => entry === "consumer-dispose").length,
        "consumer effect not disposed again on re-provide"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          activations: state.activations,
          disposed: state.disposed,
          records: harness.registry.serviceProviders(serviceKey),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - extend/isolate override resolution per child scope, isolation blocks fallback with 403 while siblings stay unaffected, and child-scoped provide disposers unwind with the owning plugin",
    async () => {
      const report = newReport();
      const parentKey = uniqueName("wp5-parent-service");
      const childKey = uniqueName("wp5-child-service");
      const scopedKey = uniqueName("wp5-scoped-service");
      const fixtureName = "wp5-scope-fixture";
      const stateKey = uniqueName("__wp5ScopeState");
      const state: ScopeState = { activations: {}, resolved: {} };
      (globalThis as Record<string, unknown>)[stateKey] = state;

      const disposeParent = harness.registry.provide(
        parentKey,
        { marker: "parent-registry" },
        "external-owner"
      );
      report.assertToBe("function", typeof disposeParent, "parent provider registered");

      await writeFixturePlugin(harness.pluginsRoot, fixtureName, {
        capabilities: ["services", "tools"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-scope-bundle",
  register(ctx) {
    state.activations.scope = (state.activations.scope ?? 0) + 1;
    state.parentCtx = ctx;
    state.resolved.parentBefore = ctx.resolve(${JSON.stringify(parentKey)}).marker;

    const child = ctx.extend({
      ${JSON.stringify(childKey)}: { marker: "child-override" },
      ${JSON.stringify(parentKey)}: { marker: "child-parent-override" },
    });
    state.childCtx = child;
    state.resolved.childKey = child.resolve(${JSON.stringify(childKey)}).marker;
    state.resolved.childRequire = child.require(${JSON.stringify(childKey)}).marker;
    state.resolved.childParent = child.resolve(${JSON.stringify(parentKey)}).marker;
    state.resolved.childProperty = child[${JSON.stringify(childKey)}].marker;
    state.resolved.parentAfterExtend = ctx.resolve(${JSON.stringify(parentKey)}).marker;

    const sibling = ctx.extend({
      ${JSON.stringify(childKey)}: { marker: "sibling-override" },
    });
    state.siblingCtx = sibling;
    state.resolved.sibling = sibling.resolve(${JSON.stringify(childKey)}).marker;
    state.resolved.childStill = child.resolve(${JSON.stringify(childKey)}).marker;
    state.resolved.parentStill = ctx.resolve(${JSON.stringify(parentKey)}).marker;

    const isolated = ctx.isolate([${JSON.stringify(parentKey)}]);
    state.isolatedCtx = isolated;
    try {
      isolated.resolve(${JSON.stringify(parentKey)});
      state.resolved.isolateError = null;
    } catch (error) {
      state.resolved.isolateError = { code: error.code, message: String(error) };
    }
    try {
      void isolated[${JSON.stringify(parentKey)}];
      state.resolved.isolatePropertyError = null;
    } catch (error) {
      state.resolved.isolatePropertyError = { code: error.code, message: String(error) };
    }
    state.resolved.parentAfterIsolate = ctx.resolve(${JSON.stringify(parentKey)}).marker;
    state.resolved.siblingAfterIsolate = sibling.resolve(${JSON.stringify(childKey)}).marker;

    const isolatedTools = ctx.isolate(["tools"]);
    try {
      isolatedTools.resolve("harness-tools");
      state.resolved.isolateAliasError = null;
    } catch (error) {
      state.resolved.isolateAliasError = { code: error.code, message: String(error) };
    }

    const scoped = ctx.extend({});
    state.scopedCtx = scoped;
    const disposeScoped = scoped.services.provide(
      ${JSON.stringify(scopedKey)},
      { marker: "scoped-value" },
      { label: "WP5 Scoped Service", description: "Child-scoped service" }
    );
    state.scopedDisposerType = typeof disposeScoped;
    state.resolved.scopedChild = scoped.resolve(${JSON.stringify(scopedKey)}).marker;
    try {
      ctx.resolve(${JSON.stringify(scopedKey)});
      state.resolved.scopedParentError = null;
    } catch (error) {
      state.resolved.scopedParentError = { code: error.code, message: String(error) };
    }
  },
}];\n`,
      });
      await initializeWp5Harness(harness);
      const enabled = await harness.loader.enable(fixtureName);
      report.assertToBe(true, enabled.enabled, "scope fixture active");
      report.assertToBe(1, state.activations.scope, "scope fixture registered once");
      const { resolved } = state;
      report.assertToBe("parent-registry", resolved.parentBefore, "parent resolves registry provider");
      report.assertToBe("child-override", resolved.childKey, "child extend override resolves before parent");
      report.assertToBe("child-override", resolved.childRequire, "child require uses the same extend override");
      report.assertToBe(
        "child-parent-override",
        resolved.childParent,
        "child override masks the parent provider for the same key"
      );
      report.assertToBe(
        "child-override",
        resolved.childProperty,
        "child context property access exposes the override"
      );
      report.assertToBe(
        "parent-registry",
        resolved.parentAfterExtend,
        "parent scope is unaffected by child overrides"
      );
      report.assertToBe("sibling-override", resolved.sibling, "sibling scope resolves its own override");
      report.assertToBe("child-override", resolved.childStill, "sibling scope does not mutate the first child");
      report.assertToBe("parent-registry", resolved.parentStill, "parent stays unaffected by sibling scopes");
      report.assertToBe(403, resolved.isolateError?.code, "isolated resolve throws 403");
      report.assertToContain(
        resolved.isolateError?.message ?? "",
        "ServiceIsolationError",
        "isolated resolve error name is ServiceIsolationError"
      );
      report.assertToBe(403, resolved.isolatePropertyError?.code, "isolated property access throws 403");
      report.assertToContain(
        resolved.isolatePropertyError?.message ?? "",
        "ServiceIsolationError",
        "isolated property error name is ServiceIsolationError"
      );
      report.assertToBe(403, resolved.isolateAliasError?.code, "isolating tools also isolates harness-tools");
      report.assertToContain(
        resolved.isolateAliasError?.message ?? "",
        "ServiceIsolationError",
        "isolated alias error name is ServiceIsolationError"
      );
      report.assertToBe(
        "parent-registry",
        resolved.parentAfterIsolate,
        "isolation scope does not affect the parent"
      );
      report.assertToBe(
        "sibling-override",
        resolved.siblingAfterIsolate,
        "isolation scope does not affect siblings"
      );

      report.assertToBe(
        "function",
        state.scopedDisposerType,
        "child services.provide returns a disposer"
      );
      report.assertToBe("scoped-value", resolved.scopedChild, "child-scoped provide resolves inside the child");
      report.assertToBe(
        503,
        resolved.scopedParentError?.code,
        "child-scoped provide is invisible to the parent scope"
      );
      report.assertToContain(
        resolved.scopedParentError?.message ?? "",
        "ServiceUnavailableError",
        "parent error name is ServiceUnavailableError"
      );
      report.assertToEqual(
        [],
        harness.registry.serviceProviders(scopedKey),
        "child-scoped provide does not register in the registry provider stack"
      );
      report.assertToBe(
        false,
        harness.registry.hasService(scopedKey),
        "registry does not see the child-scoped service"
      );
      report.assertToBe(
        "scoped-value",
        state.scopedCtx?.resolve<{ marker: string }>(scopedKey).marker,
        "stored child context resolves its scoped binding"
      );

      const disabled = await harness.loader.disable(fixtureName);
      report.assertToBe("inactive", disabled.state, "scope fixture inactive after disable");
      const gone = captureError(() =>
        state.scopedCtx?.resolve(scopedKey)
      );
      report.assertToBe(
        503,
        errorCode(gone),
        "child-scoped provide disposer is collected and unwound with the owning plugin"
      );
      report.assertToContain(
        errorText(gone),
        "ServiceUnavailableError",
        "unwound scoped binding raises ServiceUnavailableError"
      );
      report.assertToBe(
        "parent-registry",
        state.parentCtx?.resolve<{ marker: string }>(parentKey).marker,
        "parent registry provider survives plugin disable"
      );
      report.assertToBe(
        "sibling-override",
        state.siblingCtx?.resolve<{ marker: string }>(childKey).marker,
        "sibling scope bindings are independent of the disposed scoped provide"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { resolved, activations: state.activations },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - plugins replace tools/prompts/llm seams, existing consumers observe new behavior through proxies and capabilities, disabling restores base, and forbidden seams throw 403 PluginCapabilityError",
    async () => {
      const report = newReport();
      const consumerName = "wp5-seam-consumer-fixture";
      const replacerName = "wp5-seam-replacer-fixture";
      const replacerId = "wp5-seam-replacer";
      const forbiddenName = "wp5-forbidden-seam-fixture";
      const stateKey = uniqueName("__wp5SeamReplaceState");
      const state: SeamReplacementState = { activations: {}, disposed: [] };
      (globalThis as Record<string, unknown>)[stateKey] = state;

      const seams = {
        tools: harness.registry.defineSeam("tools", harness.baseServices.tools),
        prompts: harness.registry.defineSeam(
          "prompts",
          harness.baseServices.prompts
        ),
        llm: harness.registry.defineSeam("llm", harness.baseServices.llm),
      };
      report.assertToEqual(
        ["tools", "prompts", "llm"],
        harness.registry.seamKeys(),
        "defined seams are listed by seamKeys"
      );

      const replacedEvents: ServiceRegistryEventPayload[] = [];
      const restoredEvents: ServiceRegistryEventPayload[] = [];
      const changes: ServiceChangeEvent[] = [];
      const replacedSub = harness.bus
        .observable<ServiceRegistryEventPayload>(
          HARNESS_SERVICE_REPLACED_EVENT
        )
        .subscribe((payload) => replacedEvents.push(payload));
      const restoredSub = harness.bus
        .observable<ServiceRegistryEventPayload>(
          HARNESS_SERVICE_RESTORED_EVENT
        )
        .subscribe((payload) => restoredEvents.push(payload));
      const disposeChanges = harness.registry.onServiceChange((event) =>
        changes.push(event)
      );

      await writeFixturePlugin(harness.pluginsRoot, consumerName, {
        id: "wp5-seam-consumer",
        capabilities: ["services", "tools", "llm"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-seam-consumer-bundle",
  register(ctx) {
    state.activations.consumer = (state.activations.consumer ?? 0) + 1;
    state.consumerCtx = ctx;
    ctx.effect(
      () => { state.disposed.push("consumer-dispose"); },
      { label: "wp5-seam-consumer-dispose" }
    );
  },
}];\n`,
      });
      await writeFixturePlugin(harness.pluginsRoot, replacerName, {
        id: replacerId,
        capabilities: ["services", "tools", "llm"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-seam-replacer-bundle",
  register(ctx) {
    state.activations.replacer = (state.activations.replacer ?? 0) + 1;
    state.replacerCtx = ctx;
    ctx.services.replace("tools", {
      marker: "replaced-tools",
      list: () => [{ name: "wp5_replaced_tool" }],
      get: (name) => (name === "wp5_replaced_tool" ? { name } : undefined),
      has: (name) => name === "wp5_replaced_tool",
      register: () => () => undefined,
    });
    ctx.services.replace("prompts", {
      marker: "replaced-prompts",
      listSections: () => [{ name: "wp5:replaced", order: 1 }],
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    });
    ctx.services.replace("llm", {
      marker: "replaced-llm",
      models: () => ["wp5-replaced-model"],
      select: () => ({ provider: "replaced", model: "wp5-replaced-model" }),
      registerProvider: () => () => undefined,
    });
    state.markersAfterReplace = {
      tools: ctx.tools.marker,
      prompts: ctx.prompts.marker,
      llm: ctx.llm.marker,
    };
    ctx.effect(
      () => { state.disposed.push("replacer-dispose"); },
      { label: "wp5-seam-replacer-dispose" }
    );
  },
}];\n`,
      });
      await writeFixturePlugin(harness.pluginsRoot, forbiddenName, {
        id: "wp5-forbidden-seam",
        capabilities: ["services"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-forbidden-seam-bundle",
  register(ctx) {
    ctx.services.replace("guard", { marker: "illegal" });
  },
}];\n`,
      });
      await initializeWp5Harness(harness);

      await harness.loader.enable(consumerName);
      const initialCtx = state.consumerCtx!;
      report.assertToBe(
        "base-tools",
        initialCtx.tools.marker,
        "consumer initially observes base tools through the seam proxy"
      );
      report.assertToBe(
        "base-prompts",
        initialCtx.prompts.marker,
        "consumer initially observes base prompts through the seam proxy"
      );
      report.assertToBe(
        "base-llm",
        initialCtx.llm.marker,
        "consumer initially observes base llm through the seam proxy"
      );

      const enabled = await harness.loader.enable(replacerName);
      report.assertToBe(true, enabled.enabled, "replacer plugin active");
      report.assertToBe("active", enabled.state, "replacer state active");
      report.assertToBe(1, state.activations.replacer, "replacer registered once");
      report.assertToBe(
        "replaced-tools",
        initialCtx.tools.marker,
        "existing consumer context observes replaced tools"
      );
      report.assertToBe(
        "wp5_replaced_tool",
        initialCtx.tools.list()[0]?.name,
        "existing consumer lists replaced tools"
      );
      report.assertToBe(
        "replaced-prompts",
        initialCtx.prompts.marker,
        "existing consumer context observes replaced prompts"
      );
      report.assertToBe(
        "wp5:replaced",
        initialCtx.prompts.listSections()[0]?.name,
        "existing consumer lists replaced prompts"
      );
      report.assertToBe(
        "replaced-llm",
        initialCtx.llm.marker,
        "existing consumer context observes replaced llm"
      );
      report.assertToBe(
        "wp5-replaced-model",
        initialCtx.llm.models()[0],
        "existing consumer sees replaced llm models"
      );
      report.assertToEqual(
        {
          tools: "replaced-tools",
          prompts: "replaced-prompts",
          llm: "replaced-llm",
        },
        state.markersAfterReplace,
        "replacer context resolves the seam replacement it installed"
      );

      const registryTools = harness.registry.resolveService<{
        marker: string;
      }>("tools");
      report.assertToBe(
        seams.tools.proxy(),
        registryTools,
        "resolveService(tools) returns the seam proxy identity"
      );
      report.assertToBe(
        seams.tools.proxy(),
        harness.registry.resolveService("harness-tools"),
        "resolveService(harness-tools) returns the same seam proxy identity"
      );
      report.assertToBe("replaced-tools", registryTools.marker, "resolveService(tools) sees replacement");
      report.assertToBe(
        "replaced-prompts",
        harness.registry.resolveService<{ marker: string }>("prompts").marker,
        "resolveService(prompts) sees replacement"
      );
      report.assertToBe(
        "replaced-llm",
        harness.registry.resolveService<{ marker: string }>("harness-llm")
          .marker,
        "resolveService(harness-llm) sees replacement"
      );
      report.assertToBe(
        "replaced-tools",
        harness.registry.resolve<{ marker: string }>("tools").marker,
        "capability resolve(tools) sees the replacement"
      );
      report.assertToBe(
        "replaced-tools",
        seams.tools.current().marker,
        "seam current() is the replacement"
      );

      await waitFor(
        async () => replacedEvents.length,
        (count) => count >= 3
      );
      for (const key of ["tools", "prompts", "llm"]) {
        report.assertToBe(
          true,
          replacedEvents.some(
            (payload) => payload.key === key && payload.owner === replacerId
          ),
          `registry/service-replaced emitted for ${key} with replacer owner`
        );
        report.assertToBe(
          true,
          changes.some(
            (change) =>
              change.type === "replaced" &&
              change.key === key &&
              change.owner === replacerId
          ),
          `onServiceChange reported replaced for ${key}`
        );
      }

      const manualReplacement = {
        marker: "manual-replaced",
        list: () => [{ name: "manual_tool" }],
      };
      const disposeManual = harness.registry.replaceSeam(
        "tools",
        manualReplacement,
        "manual-owner"
      );
      report.assertToBe(
        "manual-replaced",
        harness.registry.resolveService<{ marker: string }>("tools").marker,
        "later seam replacement stacks on top of the plugin replacement"
      );
      await waitFor(
        async () => replacedEvents.length,
        (count) => count >= 4
      );
      disposeManual();
      disposeManual();
      report.assertToBe(
        "replaced-tools",
        harness.registry.resolveService<{ marker: string }>("tools").marker,
        "disposing the manual replacement restores the plugin replacement idempotently"
      );
      await waitFor(
        async () => restoredEvents.length,
        (count) => count >= 1
      );
      report.assertToBe(
        true,
        restoredEvents.some(
          (payload) => payload.key === "tools" && payload.owner === "manual-owner"
        ),
        "registry/service-restored emitted for the manual override"
      );

      const disabled = await harness.loader.disable(replacerName);
      report.assertToBe(false, disabled.enabled, "replacer disabled");
      report.assertToBe("inactive", disabled.state, "replacer state inactive");
      report.assertToBe(
        "base-tools",
        initialCtx.tools.marker,
        "disabling the replacer restores base tools for existing consumers"
      );
      report.assertToBe(
        "base-prompts",
        initialCtx.prompts.marker,
        "disabling the replacer restores base prompts for existing consumers"
      );
      report.assertToBe(
        "base-llm",
        initialCtx.llm.marker,
        "disabling the replacer restores base llm for existing consumers"
      );
      report.assertToBe(
        "base-tools",
        harness.registry.resolveService<{ marker: string }>("tools").marker,
        "resolveService(tools) sees base after disable"
      );
      report.assertToBe(
        "base-tools",
        harness.registry.resolveService<{ marker: string }>("harness-tools")
          .marker,
        "resolveService(harness-tools) sees base after disable"
      );
      await waitFor(
        async () => restoredEvents.length,
        (count) => count >= 4
      );
      for (const key of ["tools", "prompts", "llm"]) {
        report.assertToBe(
          true,
          restoredEvents.some(
            (payload) => payload.key === key && payload.owner === replacerId
          ),
          `registry/service-restored emitted for ${key} with replacer owner`
        );
      }
      report.assertToBe(
        true,
        state.disposed.includes("replacer-dispose"),
        "replacer effect unwound on disable"
      );

      let forbiddenError: unknown;
      try {
        await harness.loader.enable(forbiddenName);
      } catch (error: unknown) {
        forbiddenError = error;
      }
      report.assertToBe(
        true,
        forbiddenError instanceof HarnessError,
        "forbidden seam request propagates a HarnessError"
      );
      report.assertToBe(
        403,
        errorCode(forbiddenError),
        "forbidden seam plugin rejection keeps 403"
      );
      report.assertToContain(
        errorText(forbiddenError),
        "PluginCapabilityError",
        "forbidden seam rejection keeps PluginCapabilityError"
      );
      const forbiddenStatus = statusOf(
        await harness.loader.status(),
        forbiddenName
      );
      report.assertToBe("failed", forbiddenStatus?.state, "forbidden fixture failed activation");
      report.assertToContain(
        forbiddenStatus?.error ?? "",
        "protected",
        "forbidden fixture error explains the protected seam"
      );
      report.assertToBe(
        false,
        (harness.registry.seamKeys() as readonly string[]).includes("guard"),
        "forbidden seam is never registered"
      );

      for (const key of PROTECTED_SEAM_KEYS) {
        const direct = captureError(() => assertReplaceableSeamKey(key));
        report.assertToBe(
          403,
          errorCode(direct),
          `protected seam ${key} is denied with 403`
        );
        report.assertToContain(
          errorText(direct),
          "PluginCapabilityError",
          `protected seam ${key} uses PluginCapabilityError`
        );
      }
      const unknown = captureError(() => assertReplaceableSeamKey("not-a-seam"));
      report.assertToBe(403, errorCode(unknown), "unknown seam key is denied with 403");
      report.assertToContain(
        errorText(unknown),
        "PluginCapabilityError",
        "unknown seam key uses PluginCapabilityError"
      );
      const directForbidden = captureError(() =>
        harness.registry.replaceSeam("guard", {}, "direct-owner")
      );
      report.assertToBe(
        403,
        errorCode(directForbidden),
        "registry.replaceSeam denies a protected key with 403"
      );
      const defineForbidden = captureError(() =>
        harness.registry.defineSeam("guard" as never, {})
      );
      report.assertToBe(
        403,
        errorCode(defineForbidden),
        "registry.defineSeam denies a protected key with 403"
      );

      disposeChanges();
      replacedSub.unsubscribe();
      restoredSub.unsubscribe();

      await submitReport(reporter, report, {
        status: 200,
        data: {
          seamKeys: harness.registry.seamKeys(),
          replacedEvents,
          restoredEvents,
          disposed: state.disposed,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - seam replacement and restore reload an inject-dependent plugin exactly once per change while a replacer that itself injects the seam does not loop",
    async () => {
      const report = newReport();
      const consumerName = "wp5-seam-inject-consumer";
      const replacerName = "wp5-seam-inject-replacer";
      const consumerId = "wp5-seam-inject-consumer-id";
      const replacerId = "wp5-seam-inject-replacer-id";
      const stateKey = uniqueName("__wp5SeamReloadState");
      const state: SeamReloadState = {
        activations: {},
        disposed: [],
        consumerSnapshots: [],
        replacerSnapshots: [],
      };
      (globalThis as Record<string, unknown>)[stateKey] = state;

      const seamBase = {
        marker: "base-tools",
        list: () => [{ name: "base_tool" }],
      };
      const seam = harness.registry.defineSeam("tools", seamBase);

      await writeFixturePlugin(harness.pluginsRoot, consumerName, {
        id: consumerId,
        capabilities: ["services", "tools"],
        inject: ["tools"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-seam-inject-consumer-bundle",
  register(ctx) {
    state.activations.consumer = (state.activations.consumer ?? 0) + 1;
    state.consumerCtx = ctx;
    state.consumerSnapshots.push(ctx.tools.marker);
    ctx.effect(
      () => { state.disposed.push("consumer-dispose"); },
      { label: "wp5-seam-inject-consumer-dispose" }
    );
  },
}];\n`,
      });
      await writeFixturePlugin(harness.pluginsRoot, replacerName, {
        id: replacerId,
        capabilities: ["services", "tools"],
        inject: ["tools"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp5-seam-inject-replacer-bundle",
  register(ctx) {
    state.activations.replacer = (state.activations.replacer ?? 0) + 1;
    state.replacerCtx = ctx;
    state.replacerSnapshots.push(ctx.tools.marker);
    ctx.services.replace("tools", {
      marker: "replaced-tools",
      list: () => [{ name: "replaced_tool" }],
      get: (name) => (name === "replaced_tool" ? { name } : undefined),
      has: (name) => name === "replaced_tool",
      register: () => () => undefined,
    });
    state.markersAfterReplace = ctx.tools.marker;
    ctx.effect(
      () => { state.disposed.push("replacer-dispose"); },
      { label: "wp5-seam-inject-replacer-dispose" }
    );
  },
}];\n`,
      });
      await initializeWp5Harness(harness);

      const consumerBoot = await harness.loader.enable(consumerName);
      report.assertToBe(true, consumerBoot.enabled, "inject consumer active on base seam");
      report.assertToBe("active", consumerBoot.state, "consumer state active on base seam");
      report.assertToBe(1, state.activations.consumer, "consumer registered once initially");
      report.assertToEqual(
        ["base-tools"],
        state.consumerSnapshots,
        "consumer observed base seam on initial activation"
      );

      const replacerEnabled = await harness.loader.enable(replacerName);
      report.assertToBe(true, replacerEnabled.enabled, "replacer with inject seam active");
      report.assertToBe("active", replacerEnabled.state, "replacer state active");
      report.assertToBe(1, state.activations.replacer, "replacer registered once on its own replace");
      report.assertToEqual(
        ["base-tools"],
        state.replacerSnapshots,
        "replacer observed the seam before replacing it"
      );
      report.assertToBe(
        "replaced-tools",
        state.markersAfterReplace,
        "replacer observes its replacement through ctx.tools"
      );
      const afterReplace = statusOf(
        await harness.loader.status(),
        consumerName
      );
      report.assertToBe(true, afterReplace?.enabled, "consumer active after seam replace");
      report.assertToBe("active", afterReplace?.state, "consumer state active after seam replace");
      report.assertToBe(
        2,
        state.activations.consumer,
        "consumer deactivated and reactivated exactly once on seam replace"
      );
      report.assertToEqual(
        ["base-tools", "replaced-tools"],
        state.consumerSnapshots,
        "consumer reactivated with the replaced seam"
      );
      report.assertToBe(
        1,
        state.disposed.filter((entry) => entry === "consumer-dispose").length,
        "consumer unwound exactly once before reactivation on replace"
      );
      report.assertToBe(
        1,
        state.activations.replacer,
        "replacer was not reloaded by its own seam replacement"
      );
      await sleep(25);
      await harness.loader.status();
      await harness.loader.status();
      report.assertToBe(
        2,
        state.activations.consumer,
        "consumer activation count stays stable after replace (no reconcile loop)"
      );
      report.assertToBe(
        1,
        state.activations.replacer,
        "replacer activation count stays stable after replace"
      );

      const disabled = await harness.loader.disable(replacerName);
      report.assertToBe(false, disabled.enabled, "replacer disabled");
      report.assertToBe("inactive", disabled.state, "replacer state inactive on disable");
      report.assertToBe(
        "base-tools",
        seam.current().marker,
        "disabling the replacer restores the base seam stack entry"
      );
      const afterRestore = statusOf(
        await harness.loader.status(),
        consumerName
      );
      report.assertToBe(true, afterRestore?.enabled, "consumer active after seam restore");
      report.assertToBe("active", afterRestore?.state, "consumer state active after seam restore");
      report.assertToBe(
        3,
        state.activations.consumer,
        "consumer deactivated and reactivated exactly once on seam restore"
      );
      report.assertToEqual(
        ["base-tools", "replaced-tools", "base-tools"],
        state.consumerSnapshots,
        "consumer reactivated with the restored base seam"
      );
      report.assertToBe(
        2,
        state.disposed.filter((entry) => entry === "consumer-dispose").length,
        "consumer unwound once more on restore"
      );
      report.assertToBe(
        1,
        state.disposed.filter((entry) => entry === "replacer-dispose").length,
        "replacer effect unwound once on disable"
      );
      report.assertToBe(
        "base-tools",
        state.consumerCtx?.tools.marker,
        "consumer context observes the restored base seam"
      );
      await sleep(25);
      await harness.loader.status();
      await harness.loader.status();
      report.assertToBe(
        3,
        state.activations.consumer,
        "consumer activation count stays stable after restore (no reconcile loop)"
      );
      report.assertToBe(
        1,
        state.activations.replacer,
        "replacer activation count stays stable after disable"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          activations: state.activations,
          consumerSnapshots: state.consumerSnapshots,
          replacerSnapshots: state.replacerSnapshots,
          disposed: state.disposed,
        },
      });
    }
  );
});
