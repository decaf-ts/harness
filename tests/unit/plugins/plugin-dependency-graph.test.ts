import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PluginLoadError } from "../../../src/shared/errors";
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
  errorText,
  makeContextFactory,
  rejectionOf,
  uniqueName,
  writeFixturePlugin,
  type Wp2Harness,
} from "./wp2-support";
import { describe, beforeEach, afterEach } from "vitest";

interface DepState {
  order: string[];
  disposeOrder: string[];
  activations: Record<string, number>;
  [key: string]: unknown;
}

function cyclePath(error: unknown): string[] {
  const match = /Plugin dependency cycle:\s*(.+)$/m.exec(errorText(error));
  return match ? match[1].split(/\s*->\s*/) : [];
}

function effectsSnippet(
  toolName: string,
  sectionName: string,
  marker: string
): string {
  return `
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description: "WP2 dependency fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() { return ${JSON.stringify(marker)}; },
    }));
    ctx.effect(ctx.prompts.section({
      name: ${JSON.stringify(sectionName)},
      order: -850,
      text: ${JSON.stringify(`${marker} PROMPT`)}
    }));
  `;
}

function lifecycleBundleSource(
  kind: string,
  toolName: string,
  sectionName: string
): string {
  return `export const bundles = [{
  name: "${kind}-bundle",
  register(ctx) {
    state.activations["${kind}"] = (state.activations["${kind}"] ?? 0) + 1;
    state.order.push("${kind}-activate");
    ctx.effect(() => { state.disposeOrder.push("${kind}-dispose"); }, { label: "${kind}-dispose" });
    ${effectsSnippet(toolName, sectionName, `${kind} tool ok`)}
  },
}];\n`;
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((entry) => entry.name === name);
}

describe("PluginLoaderService dependsOn dependency graph (WP2)", () => {
  const reporter = installReporter("unit-wp2-dependency-graph");
  let base: string;
  let pluginsRoot: string;
  let installRoot: string;
  let harness: Wp2Harness;
  let stateKey: string;
  let state: DepState;

  beforeEach(async () => {
    base = await tempDir("harness-wp2-dep-");
    pluginsRoot = join(base, "plugins");
    installRoot = join(base, "install");
    await mkdir(pluginsRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });
    harness = createWp2Harness();
    stateKey = uniqueName("__wp2DepState");
    state = { order: [], disposeOrder: [], activations: {} };
    (globalThis as Record<string, unknown>)[stateKey] = state;
  });

  afterEach(async () => {
    await cleanupWp2Harness(harness);
    delete (globalThis as Record<string, unknown>)[stateKey];
    await removeDir(base);
  });

  function initialize(enabled: string[]): void {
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
  }

  void itReportsOnFailure(
    "STEP 1 - boot activation orders a provider before a dependent for both package-name and manifest-id dependency keys",
    async () => {
      const report = newReport();
      const pkgProviderTool = uniqueName("wp2_pkg_provider_tool");
      const idProviderTool = uniqueName("wp2_id_provider_tool");
      const depPkgTool = uniqueName("wp2_dep_pkg_tool");
      const depIdTool = uniqueName("wp2_dep_id_tool");
      const depPkgSection = uniqueName("wp2_dep_pkg_section");
      const depIdSection = uniqueName("wp2_dep_id_section");

      await writeFixturePlugin(pluginsRoot, "wp2-z-provider", {
        version: "1.0.0",
        id: "wp2-z-provider-id",
        capabilities: ["tools"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-z-provider-bundle",
  register(ctx) {
    state.order.push("provider-pkg");
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(pkgProviderTool)},
      description: "provider tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() { return "provider"; },
    }));
  },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-a-dependent", {
        version: "1.0.0",
        id: "wp2-a-dependent-id",
        capabilities: ["tools", "services"],
        dependsOn: { "wp2-z-provider": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-a-dependent-bundle",
  register(ctx) {
    state.order.push("dependent-pkg");
    state.providerEnabledPkg = ctx.plugins.isEnabled("wp2-z-provider");
    state.providerToolVisiblePkg = ctx.tools.has(${JSON.stringify(pkgProviderTool)});
    ${effectsSnippet(depPkgTool, depPkgSection, "dependent-pkg")}
  },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-id-provider-pkg", {
        version: "1.0.0",
        id: "wp2-id-provider-id",
        capabilities: ["tools"],
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-id-provider-bundle",
  register(ctx) {
    state.order.push("provider-id");
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(idProviderTool)},
      description: "provider id tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() { return "provider-id"; },
    }));
  },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-id-dependent-pkg", {
        version: "1.0.0",
        id: "wp2-id-dependent-id",
        capabilities: ["tools", "services"],
        dependsOn: { "wp2-id-provider-id": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-id-dependent-bundle",
  register(ctx) {
    state.order.push("dependent-id");
    state.providerEnabledId = ctx.plugins.isEnabled("wp2-id-provider-pkg");
    state.providerToolVisibleId = ctx.tools.has(${JSON.stringify(idProviderTool)});
    ${effectsSnippet(depIdTool, depIdSection, "dependent-id")}
  },
}];\n`,
      });

      initialize([
        "wp2-a-dependent",
        "wp2-id-dependent-pkg",
        "wp2-z-provider",
        "wp2-id-provider-pkg",
      ]);
      const statuses = await harness.loader.activateAll();
      for (const name of [
        "wp2-z-provider",
        "wp2-a-dependent",
        "wp2-id-provider-pkg",
        "wp2-id-dependent-pkg",
      ]) {
        const status = statusOf(statuses, name);
        report.assertToBeDefined(status, `${name} discovered`);
        report.assertToBe(true, status?.enabled, `${name} active`);
        report.assertToBe("active", status?.state, `${name} state active`);
      }
      const providerPkgIndex = state.order.indexOf("provider-pkg");
      const dependentPkgIndex = state.order.indexOf("dependent-pkg");
      const providerIdIndex = state.order.indexOf("provider-id");
      const dependentIdIndex = state.order.indexOf("dependent-id");
      report.assertToBe(
        true,
        providerPkgIndex >= 0 && providerPkgIndex < dependentPkgIndex,
        "provider registered before dependent for package-name key"
      );
      report.assertToBe(
        true,
        providerIdIndex >= 0 && providerIdIndex < dependentIdIndex,
        "provider registered before dependent for manifest-id key"
      );
      report.assertToBe(
        true,
        state.providerEnabledPkg === true,
        "dependent saw package-name provider enabled"
      );
      report.assertToBe(
        true,
        state.providerToolVisiblePkg === true,
        "dependent saw package-name provider tool registered"
      );
      report.assertToBe(
        true,
        state.providerEnabledId === true,
        "dependent saw manifest-id provider enabled"
      );
      report.assertToBe(
        true,
        state.providerToolVisibleId === true,
        "dependent saw manifest-id provider tool registered"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a missing provider leaves the allowlisted dependent pending with no effects, and explicit enable/activate reject with PluginLoadError",
    async () => {
      const report = newReport();
      const installedTool = uniqueName("wp2_missing_tool");
      const installedSection = uniqueName("wp2_missing_section");
      const absentTool = uniqueName("wp2_absent_tool");
      const absentSection = uniqueName("wp2_absent_section");

      await writeFixturePlugin(pluginsRoot, "wp2-missing-provider", {
        version: "1.0.0",
        capabilities: [],
        stateKey,
        bundleSource: `export const bundles = [{ name: "unused-provider", register() {} }];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-missing-dependent", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-missing-provider": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-missing-dependent-bundle",
  register(ctx) {
    state.activatedMissing = true;
    ${effectsSnippet(installedTool, installedSection, "missing")}
  },
}];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-absent-dependent", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-absent-provider": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "wp2-absent-dependent-bundle",
  register(ctx) {
    state.activatedAbsent = true;
    ${effectsSnippet(absentTool, absentSection, "absent")}
  },
}];\n`,
      });

      initialize(["wp2-missing-dependent", "wp2-absent-dependent"]);
      const statuses = await harness.loader.activateAll();
      const installedDependent = statusOf(statuses, "wp2-missing-dependent");
      const absentDependent = statusOf(statuses, "wp2-absent-dependent");
      report.assertToBe(false, installedDependent?.enabled, "installed-but-disabled provider dependent stays disabled");
      report.assertToBe("pending", installedDependent?.state, "installed-but-disabled provider dependent is pending");
      report.assertToContain(
        installedDependent?.missingDependencies ?? [],
        "wp2-missing-provider",
        "missingDependencies names the disabled provider"
      );
      report.assertToBe(false, absentDependent?.enabled, "absent provider dependent stays disabled");
      report.assertToBe("pending", absentDependent?.state, "absent provider dependent is pending");
      report.assertToContain(
        absentDependent?.missingDependencies ?? [],
        "wp2-absent-provider",
        "missingDependencies names the absent provider"
      );

      report.assertToBe(undefined, harness.tools.get(installedTool), "installed-provider dependent tool not registered");
      report.assertToBe(undefined, harness.tools.get(absentTool), "absent-provider dependent tool not registered");
      const sectionNames = harness.prompts.listSections().map((entry) => entry.name);
      report.assertToBe(false, sectionNames.includes(installedSection), "installed-provider dependent prompt not registered");
      report.assertToBe(false, sectionNames.includes(absentSection), "absent-provider dependent prompt not registered");
      report.assertToBe(undefined, state.activatedMissing, "no partial activation for installed-provider dependent");
      report.assertToBe(undefined, state.activatedAbsent, "no partial activation for absent-provider dependent");

      const explicitEnableFailure = await rejectionOf(() =>
        harness.loader.enable("wp2-missing-dependent")
      );
      report.assertToBe(true, explicitEnableFailure instanceof PluginLoadError, "explicit enable rejects with PluginLoadError");
      report.assertToContain(errorText(explicitEnableFailure), "wp2-missing-provider", "enable error names missing dependency");

      const explicitActivateFailure = await rejectionOf(() =>
        harness.loader.activate("wp2-absent-dependent")
      );
      report.assertToBe(true, explicitActivateFailure instanceof PluginLoadError, "explicit activate rejects with PluginLoadError");
      report.assertToContain(errorText(explicitActivateFailure), "wp2-absent-provider", "activate error names absent dependency");
      report.assertToBe(undefined, harness.tools.get(installedTool), "tool still absent after rejected enable");
      report.assertToBe(undefined, harness.tools.get(absentTool), "tool still absent after rejected activate");

      await submitReport(reporter, report, {
        status: 200,
        data: { installedDependent, absentDependent },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - an invalid dependsOn semver range rejects explicit enable with PluginLoadError mentioning the invalid range",
    async () => {
      const report = newReport();
      await writeFixturePlugin(pluginsRoot, "wp2-range-provider", {
        version: "1.0.0",
        capabilities: [],
        stateKey,
        bundleSource: `export const bundles = [{ name: "range-provider", register() {} }];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-range-dependent", {
        version: "1.0.0",
        capabilities: [],
        dependsOn: { "wp2-range-provider": "not-a-version-range" },
        stateKey,
        bundleSource: `export const bundles = [{ name: "range-dependent", register() {} }];\n`,
      });

      initialize([]);
      await harness.loader.status();
      await harness.loader.enable("wp2-range-provider");
      const failure = await rejectionOf(() =>
        harness.loader.enable("wp2-range-dependent")
      );
      report.assertToBe(true, failure instanceof PluginLoadError, "invalid range rejects with PluginLoadError");
      report.assertToContain(errorText(failure), "invalid dependsOn range", "error mentions invalid range");
      report.assertToContain(errorText(failure), "not-a-version-range", "error carries the bad range");

      await submitReport(reporter, report, {
        status: 200,
        data: { failure: errorText(failure) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - semver mismatch keeps a boot dependent pending with the installed-version description, and explicit enable rejects naming range and installed version",
    async () => {
      const report = newReport();
      const toolName = uniqueName("wp2_semver_tool");
      const sectionName = uniqueName("wp2_semver_section");
      await writeFixturePlugin(pluginsRoot, "wp2-semver-provider", {
        version: "1.0.0",
        id: "wp2-semver-provider-id",
        capabilities: [],
        stateKey,
        bundleSource: `export const bundles = [{ name: "semver-provider", register() {} }];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-semver-dependent", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-semver-provider-id": "^2.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{
  name: "semver-dependent",
  register(ctx) {
    state.semverActivated = true;
    ${effectsSnippet(toolName, sectionName, "semver")}
  },
}];\n`,
      });

      initialize(["wp2-semver-provider", "wp2-semver-dependent"]);
      const statuses = await harness.loader.activateAll();
      const provider = statusOf(statuses, "wp2-semver-provider");
      const dependent = statusOf(statuses, "wp2-semver-dependent");
      report.assertToBe(true, provider?.enabled, "provider active at boot");
      report.assertToBe(false, dependent?.enabled, "mismatched dependent not enabled at boot");
      report.assertToBe("pending", dependent?.state, "mismatched dependent is pending at boot");
      report.assertToEqual(
        ["wp2-semver-provider-id@^2.0.0 (installed 1.0.0)"],
        dependent?.missingDependencies ?? [],
        "missingDependencies carries the declared key, range, and installed version"
      );
      report.assertToBe(undefined, harness.tools.get(toolName), "mismatched dependent tool not registered");
      report.assertToBe(undefined, state.semverActivated, "mismatched dependent bundle never ran");

      const failure = await rejectionOf(() =>
        harness.loader.enable("wp2-semver-dependent")
      );
      report.assertToBe(true, failure instanceof PluginLoadError, "explicit enable rejects with PluginLoadError");
      report.assertToContain(errorText(failure), "^2.0.0", "error names the required range");
      report.assertToContain(errorText(failure), "installed 1.0.0", "error names the installed version");

      await submitReport(reporter, report, {
        status: 200,
        data: { dependent, failure: errorText(failure) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5a - boot activation rejects a dependency cycle with a clear path",
    async () => {
      const report = newReport();
      await writeFixturePlugin(pluginsRoot, "wp2-cycle-a", {
        version: "1.0.0",
        capabilities: [],
        dependsOn: { "wp2-cycle-b": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{ name: "cycle-a", register() {} }];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-cycle-b", {
        version: "1.0.0",
        capabilities: [],
        dependsOn: { "wp2-cycle-a": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{ name: "cycle-b", register() {} }];\n`,
      });

      initialize(["wp2-cycle-a", "wp2-cycle-b"]);
      const failure = await rejectionOf(() => harness.loader.activateAll());
      report.assertToBe(true, failure instanceof PluginLoadError, "boot cycle rejects with PluginLoadError");
      const path = cyclePath(failure);
      report.assertToBe(3, path.length, "cycle path has three nodes");
      report.assertToBe(path[0], path[path.length - 1], "cycle path closes on its start");
      report.assertToBe(true, path.includes("wp2-cycle-a") && path.includes("wp2-cycle-b"), "cycle path names both plugins");
      report.assertToContain(errorText(failure), " -> ", "cycle error renders an arrow path");

      await submitReport(reporter, report, {
        status: 200,
        data: { failure: errorText(failure), path },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5b - explicit enable of a plugin in a cycle rejects with the path",
    async () => {
      const report = newReport();
      await writeFixturePlugin(pluginsRoot, "wp2-cycle-a", {
        version: "1.0.0",
        capabilities: [],
        dependsOn: { "wp2-cycle-b": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{ name: "cycle-a", register() {} }];\n`,
      });
      await writeFixturePlugin(pluginsRoot, "wp2-cycle-b", {
        version: "1.0.0",
        capabilities: [],
        dependsOn: { "wp2-cycle-a": "^1.0.0" },
        stateKey,
        bundleSource: `export const bundles = [{ name: "cycle-b", register() {} }];\n`,
      });

      initialize([]);
      await harness.loader.status();
      const failure = await rejectionOf(() =>
        harness.loader.enable("wp2-cycle-a")
      );
      report.assertToBe(true, failure instanceof PluginLoadError, "explicit cycle enable rejects with PluginLoadError");
      const path = cyclePath(failure);
      report.assertToEqual(
        ["wp2-cycle-a", "wp2-cycle-b", "wp2-cycle-a"],
        path,
        "explicit enable cycle path starts at the requested plugin"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { failure: errorText(failure), path },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6a - disabling a provider unwinds the active dependent first, keeps it pending, and re-enabling reactivates it once",
    async () => {
      const report = newReport();
      const providerTool = uniqueName("wp2_life_provider_tool");
      const providerSection = uniqueName("wp2_life_provider_section");
      const dependentTool = uniqueName("wp2_life_dependent_tool");
      const dependentSection = uniqueName("wp2_life_dependent_section");
      await writeFixturePlugin(pluginsRoot, "wp2-life-provider", {
        version: "1.0.0",
        capabilities: ["tools"],
        stateKey,
        bundleSource: lifecycleBundleSource(
          "provider",
          providerTool,
          providerSection
        ),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-life-dependent", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-life-provider": "^1.0.0" },
        stateKey,
        bundleSource: lifecycleBundleSource(
          "dependent",
          dependentTool,
          dependentSection
        ),
      });

      initialize(["wp2-life-provider"]);
      await harness.loader.activateAll();
      const explicit = await harness.loader.enable("wp2-life-dependent");
      report.assertToBe(true, explicit.enabled, "provider active then dependent enabled explicitly");
      report.assertToBe("active", explicit.state, "dependent state active");
      report.assertToBeDefined(harness.tools.get(providerTool), "provider tool registered");
      report.assertToBeDefined(harness.tools.get(dependentTool), "dependent tool registered");

      const disabledProvider = await harness.loader.disable("wp2-life-provider");
      report.assertToBe(false, disabledProvider.enabled, "provider disabled");
      report.assertToBe("inactive", disabledProvider.state, "provider state inactive");
      const afterDisable = await harness.loader.status();
      const pendingDependent = statusOf(afterDisable, "wp2-life-dependent");
      report.assertToBe(false, pendingDependent?.enabled, "dependent not enabled after provider disable");
      report.assertToBe("pending", pendingDependent?.state, "dependent is pending after provider disable");
      report.assertToContain(
        pendingDependent?.missingDependencies ?? [],
        "wp2-life-provider",
        "dependent missingDependencies populated"
      );
      report.assertToEqual(
        ["dependent-dispose", "provider-dispose"],
        state.disposeOrder,
        "dependent effect unwound before provider effect"
      );
      report.assertToBe(undefined, harness.tools.get(dependentTool), "dependent tool unwound");
      report.assertToBe(undefined, harness.tools.get(providerTool), "provider tool unwound");
      const sectionNamesAfterDisable = harness.prompts
        .listSections()
        .map((entry) => entry.name);
      report.assertToBe(false, sectionNamesAfterDisable.includes(dependentSection), "dependent prompt unwound");
      report.assertToBe(false, sectionNamesAfterDisable.includes(providerSection), "provider prompt unwound");

      const reenabled = await harness.loader.enable("wp2-life-provider");
      report.assertToBe(true, reenabled.enabled, "provider re-enabled");
      const afterReenable = await harness.loader.status();
      const activeDependent = statusOf(afterReenable, "wp2-life-dependent");
      report.assertToBe(true, activeDependent?.enabled, "pending dependent reactivated");
      report.assertToBe("active", activeDependent?.state, "reactivated dependent state active");
      report.assertToBe(undefined, activeDependent?.missingDependencies, "reactivated dependent clears missingDependencies");
      report.assertToBe(2, state.activations.dependent, "dependent registered exactly twice across disable/re-enable");
      report.assertToBe(2, state.activations.provider, "provider registered exactly twice across disable/re-enable");
      report.assertToBeDefined(harness.tools.get(dependentTool), "dependent tool restored");
      report.assertToBeDefined(harness.tools.get(providerTool), "provider tool restored");
      report.assertToBe(1, harness.prompts.listSections().filter((entry) => entry.name === dependentSection).length, "dependent prompt present exactly once");
      report.assertToBe(1, harness.prompts.listSections().filter((entry) => entry.name === providerSection).length, "provider prompt present exactly once");

      await submitReport(reporter, report, {
        status: 200,
        data: { pendingDependent, activeDependent, disposeOrder: state.disposeOrder },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6b - an explicitly disabled dependent stays down after the provider is re-enabled",
    async () => {
      const report = newReport();
      const providerTool = uniqueName("wp2_down_provider_tool");
      const providerSection = uniqueName("wp2_down_provider_section");
      const dependentTool = uniqueName("wp2_down_dependent_tool");
      const dependentSection = uniqueName("wp2_down_dependent_section");
      await writeFixturePlugin(pluginsRoot, "wp2-down-provider", {
        version: "1.0.0",
        capabilities: ["tools"],
        stateKey,
        bundleSource: lifecycleBundleSource(
          "provider",
          providerTool,
          providerSection
        ),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-down-dependent", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-down-provider": "^1.0.0" },
        stateKey,
        bundleSource: lifecycleBundleSource(
          "dependent",
          dependentTool,
          dependentSection
        ),
      });

      initialize(["wp2-down-provider", "wp2-down-dependent"]);
      await harness.loader.activateAll();
      report.assertToBe(1, state.activations.dependent, "dependent activated at boot");

      await harness.loader.disable("wp2-down-dependent");
      report.assertToBe(undefined, harness.tools.get(dependentTool), "disabled dependent tool unwound");
      await harness.loader.disable("wp2-down-provider");
      await harness.loader.enable("wp2-down-provider");
      let statuses = await harness.loader.status();
      let dependentStatus = statusOf(statuses, "wp2-down-dependent");
      report.assertToBe(false, dependentStatus?.enabled, "explicitly disabled dependent stays disabled after provider re-enable");
      report.assertToBe("inactive", dependentStatus?.state, "explicitly disabled dependent state inactive");
      report.assertToBe(1, state.activations.dependent, "explicitly disabled dependent did not reactivate");
      report.assertToBe(undefined, harness.tools.get(dependentTool), "disabled dependent tool stays unwound");

      await harness.loader.enable("wp2-down-dependent");
      report.assertToBe(2, state.activations.dependent, "dependent can be explicitly re-enabled");
      await harness.loader.setEnabled("wp2-down-dependent", false);
      report.assertToBe(false, harness.loader.isAllowlisted("wp2-down-dependent"), "setEnabled false removes dependent from allowlist");
      report.assertToContain(harness.loader.configSnapshot().disabled, "wp2-down-dependent", "disabled kill-switch contains dependent");
      await harness.loader.disable("wp2-down-provider");
      await harness.loader.enable("wp2-down-provider");
      statuses = await harness.loader.status();
      dependentStatus = statusOf(statuses, "wp2-down-dependent");
      report.assertToBe(false, dependentStatus?.enabled, "kill-switched dependent stays disabled after provider re-enable");
      report.assertToBe(2, state.activations.dependent, "kill-switched dependent did not reactivate");
      report.assertToBe(undefined, harness.tools.get(dependentTool), "kill-switched dependent tool stays unwound");

      await submitReport(reporter, report, {
        status: 200,
        data: { dependentStatus },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6c - disabling the root of a transitive chain A<-B<-C unwinds C then B then A",
    async () => {
      const report = newReport();
      const toolA = uniqueName("wp2_chain_a_tool");
      const toolB = uniqueName("wp2_chain_b_tool");
      const toolC = uniqueName("wp2_chain_c_tool");
      await writeFixturePlugin(pluginsRoot, "wp2-chain-a", {
        version: "1.0.0",
        capabilities: ["tools"],
        stateKey,
        bundleSource: lifecycleBundleSource("a", toolA, uniqueName("wp2_a_sec")),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-chain-b", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-chain-a": "^1.0.0" },
        stateKey,
        bundleSource: lifecycleBundleSource("b", toolB, uniqueName("wp2_b_sec")),
      });
      await writeFixturePlugin(pluginsRoot, "wp2-chain-c", {
        version: "1.0.0",
        capabilities: ["tools"],
        dependsOn: { "wp2-chain-b": "^1.0.0" },
        stateKey,
        bundleSource: lifecycleBundleSource("c", toolC, uniqueName("wp2_c_sec")),
      });

      initialize(["wp2-chain-a", "wp2-chain-b", "wp2-chain-c"]);
      const statuses = await harness.loader.activateAll();
      for (const name of ["wp2-chain-a", "wp2-chain-b", "wp2-chain-c"]) {
        report.assertToBe(true, statusOf(statuses, name)?.enabled, `${name} active`);
      }
      report.assertToBeDefined(harness.tools.get(toolA), "A tool registered");
      report.assertToBeDefined(harness.tools.get(toolB), "B tool registered");
      report.assertToBeDefined(harness.tools.get(toolC), "C tool registered");

      await harness.loader.disable("wp2-chain-a");
      report.assertToEqual(
        ["c-dispose", "b-dispose", "a-dispose"],
        state.disposeOrder,
        "transitive dependents unwind from leaves to root"
      );
      const afterDisable = await harness.loader.status();
      const statusB = statusOf(afterDisable, "wp2-chain-b");
      const statusC = statusOf(afterDisable, "wp2-chain-c");
      report.assertToBe(false, statusB?.enabled, "B not enabled after A disabled");
      report.assertToBe("pending", statusB?.state, "B pending after A disabled");
      report.assertToContain(statusB?.missingDependencies ?? [], "wp2-chain-a", "B missingDependencies names A");
      report.assertToBe(false, statusC?.enabled, "C not enabled after A disabled");
      report.assertToBe("pending", statusC?.state, "C pending after A disabled");
      report.assertToContain(statusC?.missingDependencies ?? [], "wp2-chain-b", "C missingDependencies names B");
      report.assertToBe(undefined, harness.tools.get(toolA), "A tool unwound");
      report.assertToBe(undefined, harness.tools.get(toolB), "B tool unwound");
      report.assertToBe(undefined, harness.tools.get(toolC), "C tool unwound");

      await submitReport(reporter, report, {
        status: 200,
        data: { statusB, statusC, disposeOrder: state.disposeOrder },
      });
    }
  );
});
