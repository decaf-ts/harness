import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { HarnessError } from "../../../src/shared/errors";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  makeContextFactory,
  uniqueName,
  writeFixturePlugin,
  type Wp2Harness,
} from "./wp2-support";
import { describe, beforeEach, afterEach } from "vitest";

interface InjectState {
  activations: Record<string, number>;
  markers: Record<string, string>;
  disposeOrder: string[];
  [key: string]: unknown;
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((entry) => entry.name === name);
}

function resolveFailure(
  harness: Wp2Harness,
  key: string
): unknown {
  try {
    harness.registry.resolveService(key);
    return undefined;
  } catch (error: unknown) {
    return error;
  }
}

function providerBundleSource(options: {
  activationKey: string;
  serviceKey: string;
  marker: string;
  version: string;
  label?: string;
  description?: string;
  toolName?: string;
  sectionName?: string;
}): string {
  const tool = options.toolName
    ? `ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(options.toolName)},
      description: "WP2 provider fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() { return ${JSON.stringify(options.marker)}; },
    }));`
    : "";
  const prompt = options.sectionName
    ? `ctx.effect(ctx.prompts.section({
      name: ${JSON.stringify(options.sectionName)},
      order: -842,
      text: "WP2 PROVIDER PROMPT",
    }));`
    : "";
  return `export const bundles = [{
  name: ${JSON.stringify(`${options.activationKey}-provider-bundle`)},
  register(ctx) {
    state.activations[${JSON.stringify(options.activationKey)}] =
      (state.activations[${JSON.stringify(options.activationKey)}] ?? 0) + 1;
    ctx.effect(() => {
      state.disposeOrder.push(${JSON.stringify(`${options.activationKey}-dispose`)});
    }, { label: ${JSON.stringify(`${options.activationKey}-dispose`)} });
    ctx.registerService(
      ${JSON.stringify(options.serviceKey)},
      { marker: ${JSON.stringify(options.marker)}, version: ${JSON.stringify(options.version)} },
      {
        version: ${JSON.stringify(options.version)},
        label: ${JSON.stringify(options.label ?? "WP2 Fixture Service")},
        description: ${JSON.stringify(options.description ?? "Service provided by the WP2 fixture")},
      }
    );
    ${tool}
    ${prompt}
  },
}];\n`;
}

function consumerBundleSource(options: {
  activationKey: string;
  serviceKey: string;
  toolName: string;
  sectionName: string;
  order?: number;
}): string {
  return `export const bundles = [{
  name: ${JSON.stringify(`${options.activationKey}-consumer-bundle`)},
  register(ctx) {
    state.activations[${JSON.stringify(options.activationKey)}] =
      (state.activations[${JSON.stringify(options.activationKey)}] ?? 0) + 1;
    const resolved = ctx.registry.resolveService(${JSON.stringify(options.serviceKey)});
    state.markers[${JSON.stringify(options.activationKey)}] = resolved.marker;
    ctx.effect(() => {
      state.disposeOrder.push(${JSON.stringify(`${options.activationKey}-dispose`)});
    }, { label: ${JSON.stringify(`${options.activationKey}-dispose`)} });
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(options.toolName)},
      description: "WP2 inject fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() { return ctx.registry.resolveService(${JSON.stringify(options.serviceKey)}).marker; },
    }));
    ctx.effect(ctx.prompts.section({
      name: ${JSON.stringify(options.sectionName)},
      order: ${options.order ?? -840},
      text: "WP2 INJECT CONSUMER PROMPT",
    }));
  },
}];\n`;
}

describe("PluginLoaderService reactive inject coeffects (WP2)", () => {
  const reporter = installReporter("unit-wp2-inject-coeffects");
  let base: string;
  let pluginsRoot: string;
  let installRoot: string;
  let harness: Wp2Harness;
  let stateKey: string;
  let state: InjectState;

  beforeEach(async () => {
    base = await tempDir("harness-wp2-inject-");
    pluginsRoot = join(base, "plugins");
    installRoot = join(base, "install");
    await mkdir(pluginsRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });
    harness = createWp2Harness();
    stateKey = uniqueName("__wp2InjectState");
    state = { activations: {}, markers: {}, disposeOrder: [] };
    (globalThis as Record<string, unknown>)[stateKey] = state;
  });

  afterEach(async () => {
    await cleanupWp2Harness(harness);
    delete (globalThis as Record<string, unknown>)[stateKey];
    await removeDir(base);
  });

  async function initialize(enabled: string[]): Promise<void> {
    harness.loader.initialize(
      {
        roots: [pluginsRoot],
        installRoot,
        enabled,
        contributions: harness.contributions,
      },
      makeContextFactory(harness),
      harness.registry
    );
    await harness.loader.status();
  }

  void itReportsOnFailure(
    "STEP 1a - array inject requires every key, lists only missing keys, and registers nothing while pending",
    async () => {
      const report = newReport();
      const toolName = uniqueName("wp2_inject_array_tool");
      const sectionName = uniqueName("wp2_inject_array_section");
      const keyA = uniqueName("wp2-array-key-a");
      const keyB = uniqueName("wp2-array-key-b");
      await writeFixturePlugin(pluginsRoot, "wp2-inject-array", {
        version: "1.0.0",
        capabilities: ["services", "tools"],
        inject: [keyA, keyB],
        stateKey,
        bundleSource: consumerBundleSource({
          activationKey: "array",
          serviceKey: keyA,
          toolName,
          sectionName,
        }),
      });

      await initialize([]);
      const pending = await harness.loader.enable("wp2-inject-array");
      report.assertToBe(false, pending.enabled, "plugin pending while services absent");
      report.assertToBe("pending", pending.state, "state pending while services absent");
      report.assertToEqual(
        [keyA, keyB],
        pending.missingServices ?? [],
        "missingServices lists both array keys"
      );
      report.assertToBe(undefined, pending.effects, "pending plugin reports no active effects");
      report.assertToBe(undefined, harness.tools.get(toolName), "tool absent while pending");
      const sectionsPending = harness.prompts
        .listSections()
        .map((entry) => entry.name);
      report.assertToBe(false, sectionsPending.includes(sectionName), "prompt absent while pending");
      report.assertToBe(undefined, state.activations.array, "bundle never ran while pending");

      const disposeA = harness.registry.provide(keyA, { marker: "a" }, "external-a");
      await harness.loader.status();
      const half = statusOf(
        await harness.loader.status(),
        "wp2-inject-array"
      );
      report.assertToBe(false, half?.enabled, "still pending with one service missing");
      report.assertToEqual(
        [keyB],
        half?.missingServices ?? [],
        "missingServices lists only the remaining missing key"
      );
      report.assertToBe(undefined, harness.tools.get(toolName), "tool absent with one service missing");

      const disposeB = harness.registry.provide(keyB, { marker: "b" }, "external-b");
      await harness.loader.status();
      const active = statusOf(await harness.loader.status(), "wp2-inject-array");
      report.assertToBe(true, active?.enabled, "plugin activates once all services exist");
      report.assertToBe("active", active?.state, "state active once services exist");
      report.assertToBe(undefined, active?.missingServices, "missingServices cleared");
      report.assertToBe(1, state.activations.array, "bundle ran exactly once");
      report.assertToBeDefined(harness.tools.get(toolName), "tool registered after activation");
      const sectionsActive = harness.prompts
        .listSections()
        .map((entry) => entry.name);
      report.assertToBe(true, sectionsActive.includes(sectionName), "prompt registered after activation");

      disposeB();
      disposeA();
      await submitReport(reporter, report, {
        status: 200,
        data: { pending, active },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 1b - inject record form requires keys whose value is not false, including {key:true}, and activates reactively",
    async () => {
      const report = newReport();
      const requiredKey = uniqueName("wp2-form-required");
      const optionalKey = uniqueName("wp2-form-optional");
      const singleKey = uniqueName("wp2-form-single");
      await writeFixturePlugin(pluginsRoot, "wp2-inject-record", {
        version: "1.0.0",
        capabilities: [],
        inject: { [requiredKey]: true, [optionalKey]: false },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "record-inject-bundle",
  register() { state.recordActivated = true; },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-inject-single", {
        version: "1.0.0",
        capabilities: [],
        inject: { [singleKey]: true },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "single-inject-bundle",
  register() { state.singleActivated = true; },
}];\n`,
      });

      await initialize([]);
      const recordPending = await harness.loader.enable("wp2-inject-record");
      const singlePending = await harness.loader.enable("wp2-inject-single");
      report.assertToEqual(
        [requiredKey],
        recordPending.missingServices ?? [],
        "record inject ignores false-valued optional key"
      );
      report.assertToEqual(
        [singleKey],
        singlePending.missingServices ?? [],
        "record {key:true} requires the key"
      );
      report.assertToBe(undefined, state.recordActivated, "record plugin did not activate");
      report.assertToBe(undefined, state.singleActivated, "single plugin did not activate");

      const disposeOptional = harness.registry.provide(
        optionalKey,
        { marker: "optional" },
        "external-optional"
      );
      await harness.loader.status();
      const recordAfterOptional = statusOf(
        await harness.loader.status(),
        "wp2-inject-record"
      );
      report.assertToBe(false, recordAfterOptional?.enabled, "record plugin still pending with optional provided");
      report.assertToEqual(
        [requiredKey],
        recordAfterOptional?.missingServices ?? [],
        "missingServices still names only the required key"
      );
      report.assertToBe(undefined, state.recordActivated, "record plugin still inactive");

      const disposeSingle = harness.registry.provide(
        singleKey,
        { marker: "single" },
        "external-single"
      );
      await harness.loader.status();
      const singleActive = statusOf(
        await harness.loader.status(),
        "wp2-inject-single"
      );
      report.assertToBe(true, singleActive?.enabled, "single record plugin activated by provide");
      report.assertToBe(true, state.singleActivated, "single plugin bundle ran");

      const disposeRequired = harness.registry.provide(
        requiredKey,
        { marker: "required" },
        "external-required"
      );
      await harness.loader.status();
      const recordActive = statusOf(
        await harness.loader.status(),
        "wp2-inject-record"
      );
      report.assertToBe(true, recordActive?.enabled, "record plugin activated when required key appears");
      report.assertToBe(true, state.recordActivated, "record plugin bundle ran");

      disposeRequired();
      disposeSingle();
      disposeOptional();
      await submitReport(reporter, report, {
        status: 200,
        data: { recordActive, singleActive },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2a - a pending inject plugin activates when a provider plugin registers its service, with provider owner and metadata recorded",
    async () => {
      const report = newReport();
      const serviceKey = uniqueName("wp2-svc");
      const providerTool = uniqueName("wp2_svc_provider_tool");
      const providerSection = uniqueName("wp2_svc_provider_section");
      const consumerTool = uniqueName("wp2_svc_consumer_tool");
      const consumerSection = uniqueName("wp2_svc_consumer_section");
      const providerId = "wp2-svc-provider-id";
      await writeFixturePlugin(pluginsRoot, "wp2-svc-provider", {
        version: "1.2.3",
        id: providerId,
        capabilities: ["services", "tools"],
        stateKey,
        bundleSource: providerBundleSource({
          activationKey: "provider",
          serviceKey,
          marker: "provider-v1",
          version: "1.2.3",
          label: "WP2 Fixture Service",
          description: "Service provided by the WP2 fixture",
          toolName: providerTool,
          sectionName: providerSection,
        }),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-svc-consumer", {
        version: "1.0.0",
        id: "wp2-svc-consumer-id",
        capabilities: ["services", "tools"],
        inject: [serviceKey],
        stateKey,
        bundleSource: consumerBundleSource({
          activationKey: "consumer",
          serviceKey,
          toolName: consumerTool,
          sectionName: consumerSection,
        }),
      });

      await initialize([]);
      const pending = await harness.loader.enable("wp2-svc-consumer");
      report.assertToBe(false, pending.enabled, "consumer pending before provider service exists");
      report.assertToEqual(
        [serviceKey],
        pending.missingServices ?? [],
        "consumer missingServices names the absent service"
      );
      report.assertToBe(undefined, harness.tools.get(consumerTool), "consumer tool absent while pending");

      const providerStatus = await harness.loader.enable("wp2-svc-provider");
      report.assertToBe(true, providerStatus.enabled, "provider active");
      const statuses = await harness.loader.status();
      const consumerStatus = statusOf(statuses, "wp2-svc-consumer");
      report.assertToBe(true, consumerStatus?.enabled, "pending consumer activated reactively");
      report.assertToBe("active", consumerStatus?.state, "consumer state active");
      report.assertToBe(undefined, consumerStatus?.missingServices, "consumer missingServices cleared");
      report.assertToBe(1, state.activations.consumer, "consumer bundle ran exactly once");
      report.assertToBe("provider-v1", state.markers.consumer, "consumer resolved the provider service value");
      report.assertToBeDefined(harness.tools.get(providerTool), "provider tool registered");
      report.assertToBeDefined(harness.tools.get(consumerTool), "consumer tool registered");
      const sectionNames = harness.prompts.listSections().map((entry) => entry.name);
      report.assertToBe(true, sectionNames.includes(providerSection), "provider prompt registered");
      report.assertToBe(true, sectionNames.includes(consumerSection), "consumer prompt registered");

      const records = harness.registry.serviceProviders(serviceKey);
      report.assertToBe(1, records.length, "one service provider record");
      report.assertToBe(serviceKey, records[0]?.key, "record key matches");
      report.assertToBe(providerId, records[0]?.owner, "record owner is the provider manifest id");
      report.assertToBe("1.2.3", records[0]?.version, "record version matches metadata.version");
      report.assertToBe("provider-v1", records[0]?.value?.marker, "record value is the provider service value");
      report.assertToBe(
        "provider-v1",
        harness.registry.resolveService<{ marker: string }>(serviceKey).marker,
        "registry.resolveService returns the provider value"
      );

      const surfaces = harness.loader.contributionRegistry.surfaces(providerId);
      const serviceSurface = surfaces.find(
        (entry) => entry.surface === "service" && entry.id === serviceKey
      );
      report.assertToBeDefined(serviceSurface, "service metadata surface recorded");
      report.assertToBe("WP2 Fixture Service", serviceSurface?.label, "surface label recorded");
      report.assertToBe(
        "Service provided by the WP2 fixture",
        serviceSurface?.description,
        "surface description recorded"
      );
      report.assertToBe("service", serviceSurface?.type, "surface type recorded");

      await submitReport(reporter, report, {
        status: 200,
        data: { consumerStatus, records, surfaces },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2b - direct registry.provide activates a pending inject plugin and disposing/re-providing flips it pending and back once",
    async () => {
      const report = newReport();
      const serviceKey = uniqueName("wp2-direct-svc");
      const toolName = uniqueName("wp2_direct_tool");
      const sectionName = uniqueName("wp2_direct_section");
      await writeFixturePlugin(pluginsRoot, "wp2-direct-inject", {
        version: "1.0.0",
        capabilities: ["services", "tools"],
        inject: [serviceKey],
        stateKey,
        bundleSource: consumerBundleSource({
          activationKey: "direct",
          serviceKey,
          toolName,
          sectionName,
        }),
      });

      await initialize([]);
      const pending = await harness.loader.enable("wp2-direct-inject");
      report.assertToBe("pending", pending.state, "direct plugin pending while service absent");
      report.assertToEqual([serviceKey], pending.missingServices ?? [], "missing service reported");

      const dispose = harness.registry.provide(
        serviceKey,
        { marker: "direct-v1" },
        "external-owner",
        "3.0.0"
      );
      await harness.loader.status();
      let status = statusOf(await harness.loader.status(), "wp2-direct-inject");
      report.assertToBe(true, status?.enabled, "direct provide activated pending plugin");
      report.assertToBe("active", status?.state, "state active after direct provide");
      report.assertToBe("direct-v1", state.markers.direct, "bundle resolved the directly provided value");
      report.assertToBe(1, state.activations.direct, "bundle ran once after direct provide");
      report.assertToBeDefined(harness.tools.get(toolName), "tool registered after direct provide");
      const directRecord = harness.registry.serviceProviders(serviceKey)[0];
      report.assertToBe("external-owner", directRecord?.owner, "service provider owner recorded");
      report.assertToBe("3.0.0", directRecord?.version, "service provider version recorded");

      dispose();
      await harness.loader.status();
      status = statusOf(await harness.loader.status(), "wp2-direct-inject");
      report.assertToBe(false, status?.enabled, "disposing provider unwinds active plugin");
      report.assertToBe("pending", status?.state, "disposing provider leaves plugin pending");
      report.assertToEqual(
        [serviceKey],
        status?.missingServices ?? [],
        "disposing provider repopulates missingServices"
      );
      report.assertToBe(undefined, harness.tools.get(toolName), "tool unwound on provider dispose");
      const sectionsAfterDispose = harness.prompts
        .listSections()
        .map((entry) => entry.name);
      report.assertToBe(false, sectionsAfterDispose.includes(sectionName), "prompt unwound on provider dispose");
      const goneAfterDispose = resolveFailure(harness, serviceKey);
      report.assertToBe(true, goneAfterDispose instanceof HarnessError, "service absent after dispose");
      report.assertToBe(503, (goneAfterDispose as HarnessError | undefined)?.code, "absent service error code is 503");

      const disposeAgain = harness.registry.provide(
        serviceKey,
        { marker: "direct-v2" },
        "external-owner"
      );
      await harness.loader.status();
      status = statusOf(await harness.loader.status(), "wp2-direct-inject");
      report.assertToBe(true, status?.enabled, "re-provide reactivates pending plugin");
      report.assertToBe("direct-v2", state.markers.direct, "reactivation resolves the new service value");
      report.assertToBe(2, state.activations.direct, "reactivation registered exactly once more");
      report.assertToBeDefined(harness.tools.get(toolName), "tool restored after re-provide");
      report.assertToBe(
        1,
        harness.prompts
          .listSections()
          .filter((entry) => entry.name === sectionName).length,
        "prompt restored exactly once after re-provide"
      );

      disposeAgain();
      await submitReport(reporter, report, {
        status: 200,
        data: { status, activations: state.activations },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - disabling a provider plugin unwinds its active inject-dependent first, then re-enable reactivates it; a disabled dependent stays down",
    async () => {
      const report = newReport();
      const serviceKey = uniqueName("wp2-flip-svc");
      const providerTool = uniqueName("wp2_flip_provider_tool");
      const providerSection = uniqueName("wp2_flip_provider_section");
      const consumerTool = uniqueName("wp2_flip_consumer_tool");
      const consumerSection = uniqueName("wp2_flip_consumer_section");
      await writeFixturePlugin(pluginsRoot, "wp2-flip-provider", {
        version: "1.0.0",
        id: "wp2-flip-provider-id",
        capabilities: ["services", "tools"],
        stateKey,
        bundleSource: providerBundleSource({
          activationKey: "provider",
          serviceKey,
          marker: "flip-v1",
          version: "1.0.0",
          toolName: providerTool,
          sectionName: providerSection,
        }),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-flip-consumer", {
        version: "1.0.0",
        capabilities: ["services", "tools"],
        inject: [serviceKey],
        stateKey,
        bundleSource: consumerBundleSource({
          activationKey: "consumer",
          serviceKey,
          toolName: consumerTool,
          sectionName: consumerSection,
        }),
      });

      await initialize([]);
      await harness.loader.enable("wp2-flip-provider");
      await harness.loader.enable("wp2-flip-consumer");
      let statuses = await harness.loader.status();
      report.assertToBe(true, statusOf(statuses, "wp2-flip-provider")?.enabled, "provider active before disable");
      report.assertToBe(true, statusOf(statuses, "wp2-flip-consumer")?.enabled, "consumer active before disable");
      report.assertToBe(1, state.activations.consumer, "consumer activated once before disable");

      const disabledProvider = await harness.loader.disable("wp2-flip-provider");
      report.assertToBe(false, disabledProvider.enabled, "provider disabled");
      report.assertToBe("inactive", disabledProvider.state, "provider state inactive");
      statuses = await harness.loader.status();
      const pendingConsumer = statusOf(statuses, "wp2-flip-consumer");
      report.assertToBe(false, pendingConsumer?.enabled, "consumer not enabled after provider disable");
      report.assertToBe("pending", pendingConsumer?.state, "consumer pending after provider disable");
      report.assertToEqual(
        [serviceKey],
        pendingConsumer?.missingServices ?? [],
        "consumer missingServices populated after provider disable"
      );
      report.assertToBe(1, state.activations.consumer, "consumer was not re-registered during disable");
      report.assertToBe(1, state.activations.provider, "provider was not re-registered during disable");
      const consumerDisposeIndex = state.disposeOrder.indexOf("consumer-dispose");
      const providerDisposeIndex = state.disposeOrder.indexOf("provider-dispose");
      report.assertToBe(
        true,
        consumerDisposeIndex >= 0 &&
          providerDisposeIndex >= 0 &&
          consumerDisposeIndex < providerDisposeIndex,
        "consumer effect disposer ran before provider effect disposer"
      );
      report.assertToBe(undefined, harness.tools.get(consumerTool), "consumer tool unwound on provider disable");
      report.assertToBe(undefined, harness.tools.get(providerTool), "provider tool unwound on provider disable");
      const sectionsDisabled = harness.prompts
        .listSections()
        .map((entry) => entry.name);
      report.assertToBe(false, sectionsDisabled.includes(consumerSection), "consumer prompt unwound");
      report.assertToBe(false, sectionsDisabled.includes(providerSection), "provider prompt unwound");
      report.assertToEqual([], harness.registry.serviceProviders(serviceKey), "service provider stack empty after disable");
      const gone = resolveFailure(harness, serviceKey);
      report.assertToBe(true, gone instanceof HarnessError, "withdrawn service throws HarnessError");
      report.assertToBe(503, (gone as HarnessError | undefined)?.code, "withdrawn service is 503");
      report.assertToContain(String(gone), "ServiceUnavailableError", "withdrawn service error name");

      const reenabled = await harness.loader.enable("wp2-flip-provider");
      report.assertToBe(true, reenabled.enabled, "provider re-enabled");
      statuses = await harness.loader.status();
      const reactivatedConsumer = statusOf(statuses, "wp2-flip-consumer");
      report.assertToBe(true, reactivatedConsumer?.enabled, "consumer reactivated by provider re-enable");
      report.assertToBe("active", reactivatedConsumer?.state, "consumer active after provider re-enable");
      report.assertToBe(undefined, reactivatedConsumer?.missingServices, "missingServices cleared after reactivation");
      report.assertToBe(2, state.activations.consumer, "consumer reactivated exactly once");
      report.assertToBe(2, state.activations.provider, "provider activated exactly twice");
      report.assertToBe("flip-v1", state.markers.consumer, "consumer resolved provider service again");
      report.assertToBeDefined(harness.tools.get(consumerTool), "consumer tool restored once");
      report.assertToBe(
        1,
        harness.prompts
          .listSections()
          .filter((entry) => entry.name === consumerSection).length,
        "consumer prompt present exactly once after reactivation"
      );

      await harness.loader.setEnabled("wp2-flip-consumer", false);
      report.assertToBe(undefined, harness.tools.get(consumerTool), "explicitly disabled consumer tool unwound");
      await harness.loader.disable("wp2-flip-provider");
      await harness.loader.enable("wp2-flip-provider");
      statuses = await harness.loader.status();
      const stayDown = statusOf(statuses, "wp2-flip-consumer");
      report.assertToBe(false, stayDown?.enabled, "explicitly disabled consumer stays down after provider re-enable");
      report.assertToBe("inactive", stayDown?.state, "explicitly disabled consumer stays inactive");
      report.assertToBe(2, state.activations.consumer, "explicitly disabled consumer did not reactivate");
      report.assertToBe(undefined, harness.tools.get(consumerTool), "explicitly disabled consumer tool stays absent");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          pendingConsumer,
          reactivatedConsumer,
          stayDown,
          disposeOrder: state.disposeOrder,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - withdrawing only the top of two providers restores the lower provider and keeps the dependent active",
    async () => {
      const report = newReport();
      const serviceKey = uniqueName("wp2-prec-svc");
      const consumerTool = uniqueName("wp2_prec_consumer_tool");
      const consumerSection = uniqueName("wp2_prec_consumer_section");
      const lowerId = "wp2-prec-lower-id";
      const topId = "wp2-prec-top-id";
      await writeFixturePlugin(pluginsRoot, "wp2-prec-lower", {
        version: "1.0.0",
        id: lowerId,
        capabilities: ["services"],
        stateKey,
        bundleSource: providerBundleSource({
          activationKey: "lower",
          serviceKey,
          marker: "lower-v1",
          version: "1.0.0",
        }),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-prec-top", {
        version: "2.0.0",
        id: topId,
        capabilities: ["services"],
        stateKey,
        bundleSource: providerBundleSource({
          activationKey: "top",
          serviceKey,
          marker: "top-v2",
          version: "2.0.0",
        }),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-prec-consumer", {
        version: "1.0.0",
        capabilities: ["services", "tools"],
        inject: [serviceKey],
        stateKey,
        bundleSource: consumerBundleSource({
          activationKey: "consumer",
          serviceKey,
          toolName: consumerTool,
          sectionName: consumerSection,
          order: -839,
        }),
      });

      await initialize([]);
      await harness.loader.enable("wp2-prec-lower");
      await harness.loader.enable("wp2-prec-top");
      await harness.loader.enable("wp2-prec-consumer");
      let statuses = await harness.loader.status();
      let consumerStatus = statusOf(statuses, "wp2-prec-consumer");
      report.assertToBe(true, consumerStatus?.enabled, "consumer active with two providers");
      report.assertToBe("top-v2", state.markers.consumer, "consumer resolves the top provider");
      report.assertToEqual(
        [lowerId, topId],
        harness.registry.serviceProviders(serviceKey).map((record) => record.owner),
        "provider stack lists lower then top"
      );

      await harness.loader.disable("wp2-prec-top");
      statuses = await harness.loader.status();
      consumerStatus = statusOf(statuses, "wp2-prec-consumer");
      report.assertToBe(true, consumerStatus?.enabled, "consumer stays active when only top provider is withdrawn");
      report.assertToBe("active", consumerStatus?.state, "consumer state stays active");
      report.assertToBe(1, state.activations.consumer, "consumer was not restarted when top withdrew");
      report.assertToBe("top-v2", state.markers.consumer, "consumer registration kept the top value");
      report.assertToBe("lower-v1", harness.registry.resolveService<{ marker: string }>(serviceKey).marker, "lower provider restored");
      report.assertToEqual(
        [lowerId],
        harness.registry.serviceProviders(serviceKey).map((record) => record.owner),
        "provider stack contains only the lower provider"
      );
      report.assertToBeDefined(harness.tools.get(consumerTool), "consumer tool stays registered");

      await harness.loader.disable("wp2-prec-lower");
      statuses = await harness.loader.status();
      consumerStatus = statusOf(statuses, "wp2-prec-consumer");
      report.assertToBe(false, consumerStatus?.enabled, "consumer pending after the last provider is withdrawn");
      report.assertToBe("pending", consumerStatus?.state, "consumer state pending after last provider withdrawn");
      report.assertToEqual(
        [serviceKey],
        consumerStatus?.missingServices ?? [],
        "missingServices populated after last provider withdrawn"
      );
      report.assertToBe(1, state.activations.consumer, "consumer was not re-registered during withdrawal");
      report.assertToBe(undefined, harness.tools.get(consumerTool), "consumer tool unwound when last provider withdrew");
      const gone = resolveFailure(harness, serviceKey);
      report.assertToBe(true, gone instanceof HarnessError, "no provider left throws HarnessError");
      report.assertToBe(503, (gone as HarnessError | undefined)?.code, "no provider error code is 503");

      await submitReport(reporter, report, {
        status: 200,
        data: { consumerStatus, disposeOrder: state.disposeOrder },
      });
    }
  );
});
