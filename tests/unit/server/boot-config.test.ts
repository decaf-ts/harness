import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe } from "vitest";

interface Failure {
  name?: string;
  code?: number;
  message?: string;
  stack?: string;
}

function capture(action: () => unknown): Failure | undefined {
  try {
    action();
  } catch (error) {
    return error as Failure;
  }
  return undefined;
}

async function captureAsync(
  action: () => Promise<unknown>
): Promise<Failure | undefined> {
  try {
    await action();
  } catch (error) {
    return error as Failure;
  }
  return undefined;
}

describe("harness boot configuration: fail-loud resolution and command-line handoff", () => {
  const reporter = installReporter("unit-boot-config");

  void itReportsOnFailure(
    "STEP 1 - valid input resolves to the normalized boot shape and passes unknown args through",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const resolved = resolveHarnessBootConfig({
        profile: "base",
        port: 0,
        host: "127.0.0.1",
        persistence: { adapter: "ram", root: "/tmp/boot-config-root" },
        enabledPlugins: ["plugin-a"],
        disabledPlugins: ["plugin-b"],
        patchPath: "/tmp/boot-config.patch.json",
        commandLine: ["--app-flag", "app-value"],
      });

      report.assertToBe("base", resolved.profile, "profile");
      report.assertToBe(0, resolved.port, "port");
      report.assertToBe("127.0.0.1", resolved.host, "host");
      report.assertToBe("ram", resolved.persistence.adapter, "adapter");
      report.assertToBe(
        "/tmp/boot-config-root",
        resolved.persistence.root,
        "persistence root"
      );
      report.assertToBe("harness", resolved.persistence.alias, "persistence alias");
      report.assertToBe(false, resolved.persistence.watch, "persistence watch");
      report.assertToEqual(["plugin-a"], resolved.enabledPlugins, "enabled plugins");
      report.assertToEqual(
        ["plugin-b"],
        resolved.disabledPlugins,
        "disabled plugins"
      );
      report.assertToBe(
        "/tmp/boot-config.patch.json",
        resolved.patchPath,
        "patch path"
      );
      report.assertToEqual(
        ["--app-flag", "app-value"],
        resolved.rest,
        "pass-through args"
      );

      await submitReport(reporter, report, { status: 200, data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - an unknown profile fails loud with a ConfigurationError",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const failure = capture(() =>
        resolveHarnessBootConfig({ profile: "bogus-profile" })
      );

      report.assertToBeDefined(failure, "unknown profile throws");
      report.assertToBe(400, failure?.code, "error status");
      report.assertToContain(
        String(failure?.message ?? ""),
        "ConfigurationError",
        "error name"
      );
      report.assertToContain(
        String(failure?.message ?? ""),
        "bogus-profile",
        "error names the value"
      );

      await submitReport(reporter, report, { status: 200, data: { failure } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - invalid ports and persistence adapters fail loud instead of falling back",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const fractional = capture(() =>
        resolveHarnessBootConfig({ port: 1.5 })
      );
      report.assertToBeDefined(fractional, "fractional port throws");
      report.assertToBe(400, fractional?.code, "fractional port status");
      report.assertToContain(
        String(fractional?.message ?? ""),
        "ConfigurationError",
        "fractional port name"
      );

      const negative = capture(() =>
        resolveHarnessBootConfig({ port: -1 })
      );
      report.assertToBeDefined(negative, "negative port throws");
      report.assertToContain(
        String(negative?.message ?? ""),
        "ConfigurationError",
        "negative port name"
      );

      const tooLarge = capture(() =>
        resolveHarnessBootConfig({ port: 70000 })
      );
      report.assertToBeDefined(tooLarge, "out-of-range port throws");
      report.assertToContain(
        String(tooLarge?.message ?? ""),
        "ConfigurationError",
        "out-of-range port name"
      );

      const badAdapter = capture(() =>
        resolveHarnessBootConfig({
          persistence: { adapter: "mongo" as unknown as "ram" },
        })
      );
      report.assertToBeDefined(badAdapter, "unknown adapter throws");
      report.assertToContain(
        String(badAdapter?.message ?? ""),
        "ConfigurationError",
        "adapter error name"
      );
      report.assertToContain(
        String(badAdapter?.message ?? ""),
        "mongo",
        "adapter error names the value"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { fractional, negative, tooLarge, badAdapter },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - malformed command-line values fail loud, including missing values",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const badPort = capture(() =>
        resolveHarnessBootConfig({ commandLine: ["--port", "abc"] })
      );
      report.assertToBeDefined(badPort, "non-integer --port throws");
      report.assertToContain(
        String(badPort?.message ?? ""),
        "ConfigurationError",
        "non-integer --port name"
      );

      const badAdapter = capture(() =>
        resolveHarnessBootConfig({
          commandLine: ["--persistence-adapter", "bogus"],
        })
      );
      report.assertToBeDefined(badAdapter, "bad --persistence-adapter throws");
      report.assertToContain(
        String(badAdapter?.message ?? ""),
        "ConfigurationError",
        "bad adapter name"
      );

      const missingValue = capture(() =>
        resolveHarnessBootConfig({ commandLine: ["--profile"] })
      );
      report.assertToBeDefined(missingValue, "missing --profile value throws");
      report.assertToContain(
        String(missingValue?.message ?? ""),
        "requires a value",
        "missing value message"
      );

      const emptyEquals = capture(() =>
        resolveHarnessBootConfig({ commandLine: ["--port="] })
      );
      report.assertToBeDefined(emptyEquals, "empty =value throws");
      report.assertToContain(
        String(emptyEquals?.message ?? ""),
        "requires a value",
        "empty =value message"
      );

      const emptyHost = capture(() =>
        resolveHarnessBootConfig({ commandLine: ["--host", ""] })
      );
      report.assertToBeDefined(emptyHost, "empty host throws");
      report.assertToContain(
        String(emptyHost?.message ?? ""),
        "must not be empty",
        "empty host message"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { badPort, badAdapter, missingValue, emptyEquals, emptyHost },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - parseHarnessCommandLine round-trips every harness flag and preserves unknown args",
    async () => {
      const report = newReport();
      const { parseHarnessCommandLine } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const parsed = parseHarnessCommandLine([
        "--profile",
        "base",
        "--port",
        "0",
        "--host",
        "127.0.0.1",
        "--patch",
        "/tmp/cli.patch.json",
        "--plugin-root",
        "/tmp/plugins-a,/tmp/plugins-b",
        "--enable-plugin",
        "plugin-a, plugin-b",
        "--disable-plugin",
        "plugin-c",
        "--persistence-adapter",
        "ram",
        "--persistence-root",
        "/tmp/cli-data",
        "--workspace-root",
        "/tmp/cli-work",
        "--agent-default-provider",
        "mock",
        "--agent-default-model",
        "mock-model",
        "--app-flag",
        "app-value",
      ]);

      report.assertToBe(false, parsed.help, "help flag");
      report.assertToBe("base", parsed.options.profile, "profile");
      report.assertToBe(0, parsed.options.port, "port");
      report.assertToBe("127.0.0.1", parsed.options.host, "host");
      report.assertToBe(
        "/tmp/cli.patch.json",
        parsed.options.patchPath,
        "patch path"
      );
      report.assertToEqual(
        ["/tmp/plugins-a", "/tmp/plugins-b"],
        parsed.options.pluginRoots,
        "plugin roots"
      );
      report.assertToEqual(
        ["plugin-a", "plugin-b"],
        parsed.options.enabledPlugins,
        "enabled plugins"
      );
      report.assertToEqual(
        ["plugin-c"],
        parsed.options.disabledPlugins,
        "disabled plugins"
      );
      report.assertToEqual(
        { adapter: "ram", root: "/tmp/cli-data" },
        parsed.options.persistence,
        "persistence"
      );
      report.assertToBe(
        "/tmp/cli-work",
        parsed.options.workspaceRoot,
        "workspace root"
      );
      report.assertToEqual(
        { provider: "mock", model: "mock-model" },
        parsed.options.agentDefaultModel,
        "agent default model"
      );
      report.assertToEqual(
        ["--app-flag", "app-value"],
        parsed.rest,
        "unknown args passed through"
      );

      await submitReport(reporter, report, { status: 200, data: { parsed } });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - equals-form flags, aliases, --no-patch and help are all recognized",
    async () => {
      const report = newReport();
      const { parseHarnessCommandLine } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const equals = parseHarnessCommandLine([
        "--profile=base",
        "--port=1234",
        "--host=0.0.0.0",
        "--patch=/tmp/equals.patch.json",
        "--enable=alpha",
        "--disable=beta",
        "--default-provider=mock",
        "--default-model=mock-model",
      ]);
      report.assertToBe("base", equals.options.profile, "equals profile");
      report.assertToBe(1234, equals.options.port, "equals port");
      report.assertToBe("0.0.0.0", equals.options.host, "equals host");
      report.assertToBe(
        "/tmp/equals.patch.json",
        equals.options.patchPath,
        "equals patch path"
      );
      report.assertToEqual(
        ["alpha"],
        equals.options.enabledPlugins,
        "enable alias"
      );
      report.assertToEqual(
        ["beta"],
        equals.options.disabledPlugins,
        "disable alias"
      );
      report.assertToEqual(
        { provider: "mock", model: "mock-model" },
        equals.options.agentDefaultModel,
        "default-model aliases"
      );

      const noPatch = parseHarnessCommandLine(["--no-patch"]);
      report.assertToBe(false, noPatch.options.patchPath, "--no-patch");

      const longHelp = parseHarnessCommandLine(["--help"]);
      report.assertToBe(true, longHelp.help, "--help");
      const shortHelp = parseHarnessCommandLine(["-h"]);
      report.assertToBe(true, shortHelp.help, "-h");

      await submitReport(reporter, report, {
        status: 200,
        data: { equals, noPatch, longHelp: longHelp.help, shortHelp: shortHelp.help },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - unknown harness flags and missing values are rejected, not silently ignored",
    async () => {
      const report = newReport();
      const { parseHarnessCommandLine } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const unknownHarness = capture(() =>
        parseHarnessCommandLine(["--harness-nope"])
      );
      report.assertToBeDefined(unknownHarness, "unknown --harness-* throws");
      report.assertToContain(
        String(unknownHarness?.message ?? ""),
        "ConfigurationError",
        "unknown --harness-* name"
      );

      const unknownDecaf = capture(() =>
        parseHarnessCommandLine(["--decaf-harness-nope=value"])
      );
      report.assertToBeDefined(
        unknownDecaf,
        "unknown --decaf-harness-* throws"
      );
      report.assertToContain(
        String(unknownDecaf?.message ?? ""),
        "ConfigurationError",
        "unknown --decaf-harness-* name"
      );

      const missingPort = capture(() =>
        parseHarnessCommandLine(["--port"])
      );
      report.assertToBeDefined(missingPort, "missing --port value throws");
      report.assertToContain(
        String(missingPort?.message ?? ""),
        "requires a value",
        "missing --port message"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { unknownHarness, unknownDecaf, missingPort },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - explicit options beat the command line for every boot field",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const resolved = resolveHarnessBootConfig({
        profile: "base",
        port: 1234,
        host: "10.0.0.5",
        patchPath: "/tmp/explicit.patch.json",
        persistence: { adapter: "fs", root: "/tmp/explicit-data" },
        commandLine: [
          "--profile",
          "web",
          "--port",
          "9999",
          "--host",
          "0.0.0.0",
          "--patch",
          "/tmp/cli.patch.json",
          "--persistence-adapter",
          "ram",
          "--persistence-root",
          "/tmp/cli-data",
          "--enable-plugin",
          "cli-plugin",
        ],
      });

      report.assertToBe("base", resolved.profile, "explicit profile wins");
      report.assertToBe(1234, resolved.port, "explicit port wins");
      report.assertToBe("10.0.0.5", resolved.host, "explicit host wins");
      report.assertToBe(
        "/tmp/explicit.patch.json",
        resolved.patchPath,
        "explicit patch path wins"
      );
      report.assertToBe("fs", resolved.persistence.adapter, "explicit adapter wins");
      report.assertToBe(
        "/tmp/explicit-data",
        resolved.persistence.root,
        "explicit persistence root wins"
      );
      report.assertToEqual(
        [
          "@decaf-ts/harness-genui",
          "@decaf-ts/harness-open-in-app",
          "@decaf-ts/harness-files",
          "@decaf-ts/harness-git",
          "@decaf-ts/harness-core",
          "@decaf-ts/harness-commands",
          "@decaf-ts/harness-skills",
          "@decaf-ts/harness-providers",
          "@decaf-ts/harness-workspaces",
          "@decaf-ts/harness-usage",
          "@decaf-ts/harness-chat",
          "@decaf-ts/harness-side-panel",
          "@decaf-ts/harness-agents",
          "@decaf-ts/harness-board",
          "@decaf-ts/harness-projects",
          "@decaf-ts/harness-studio-workflows",
          "@decaf-ts/harness-prompt-studio",
          "cli-plugin",
        ],
        resolved.enabledPlugins,
        "command-line plugin lists still apply and keep the default plugins"
      );

      await submitReport(reporter, report, { status: 200, data: { resolved } });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - an explicitly requested help flag is surfaced as a ConfigurationError",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const failure = await captureAsync(async () =>
        resolveHarnessBootConfig({ commandLine: ["--help"] })
      );

      report.assertToBeDefined(failure, "help fails boot");
      report.assertToContain(
        String(failure?.message ?? ""),
        "ConfigurationError",
        "help error name"
      );
      report.assertToContain(
        String(failure?.message ?? ""),
        "help",
        "help error message"
      );

      await submitReport(reporter, report, { status: 200, data: { failure } });
    }
  );

  void itReportsOnFailure(
    "STEP 10 - the env/command-line path always keeps the default plugins",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );
      const previous = process.env.PLUGINS__ENABLED__0;
      try {
        delete process.env.PLUGINS__ENABLED__0;
        const unset = resolveHarnessBootConfig({ commandLine: [] });
        report.assertToEqual(
          [
            "@decaf-ts/harness-genui",
            "@decaf-ts/harness-open-in-app",
            "@decaf-ts/harness-files",
            "@decaf-ts/harness-git",
            "@decaf-ts/harness-core",
            "@decaf-ts/harness-commands",
            "@decaf-ts/harness-skills",
            "@decaf-ts/harness-providers",
            "@decaf-ts/harness-workspaces",
            "@decaf-ts/harness-usage",
            "@decaf-ts/harness-chat",
            "@decaf-ts/harness-side-panel",
            "@decaf-ts/harness-agents",
            "@decaf-ts/harness-board",
            "@decaf-ts/harness-projects",
            "@decaf-ts/harness-studio-workflows",
            "@decaf-ts/harness-prompt-studio",
          ],
          unset.enabledPlugins,
          "default plugins present with no env list"
        );
        const configModule = await import("../../../src/backend/core/config");
        report.assertToBe(
          true,
          configModule.DEFAULT_ENABLED_PLUGINS.includes(
            "@decaf-ts/harness-open-in-app"
          ),
          "DEFAULT_ENABLED_PLUGINS contains the open-in-app plugin"
        );
        report.assertToEqual(
          [
            "@decaf-ts/harness-core",
            "@decaf-ts/harness-workspaces",
            "@decaf-ts/harness-chat",
            "@decaf-ts/harness-side-panel",
            "@decaf-ts/harness-agents",
          ],
          [...configModule.LOCKED_PLUGINS],
          "LOCKED_PLUGINS holds the plugins the screens need"
        );
        report.assertToEqual(
          [
            "@decaf-ts/harness-genui",
            "@decaf-ts/harness-open-in-app",
            "@decaf-ts/harness-files",
            "@decaf-ts/harness-git",
            "@decaf-ts/harness-core",
            "@decaf-ts/harness-commands",
            "@decaf-ts/harness-skills",
            "@decaf-ts/harness-providers",
            "@decaf-ts/harness-workspaces",
            "@decaf-ts/harness-usage",
            "@decaf-ts/harness-chat",
            "@decaf-ts/harness-side-panel",
            "@decaf-ts/harness-agents",
            "@decaf-ts/harness-board",
            "@decaf-ts/harness-projects",
            "@decaf-ts/harness-studio-workflows",
            "@decaf-ts/harness-prompt-studio",
          ],
          configModule.resolveEnabledPlugins([], []),
          "resolveEnabledPlugins returns the defaults"
        );

        process.env.PLUGINS__ENABLED__0 = "my-plugin";
        const withOther = resolveHarnessBootConfig({ commandLine: [] });
        report.assertToEqual(
          [
            "@decaf-ts/harness-genui",
            "@decaf-ts/harness-open-in-app",
            "@decaf-ts/harness-files",
            "@decaf-ts/harness-git",
            "@decaf-ts/harness-core",
            "@decaf-ts/harness-commands",
            "@decaf-ts/harness-skills",
            "@decaf-ts/harness-providers",
            "@decaf-ts/harness-workspaces",
            "@decaf-ts/harness-usage",
            "@decaf-ts/harness-chat",
            "@decaf-ts/harness-side-panel",
            "@decaf-ts/harness-agents",
            "@decaf-ts/harness-board",
            "@decaf-ts/harness-projects",
            "@decaf-ts/harness-studio-workflows",
            "@decaf-ts/harness-prompt-studio",
            "my-plugin",
          ],
          withOther.enabledPlugins,
          "PLUGINS__ENABLED__0 adds to the defaults"
        );

        process.env.PLUGINS__ENABLED__0 = "";
        const emptySlot = resolveHarnessBootConfig({ commandLine: [] });
        report.assertToEqual(
          [
            "@decaf-ts/harness-genui",
            "@decaf-ts/harness-open-in-app",
            "@decaf-ts/harness-files",
            "@decaf-ts/harness-git",
            "@decaf-ts/harness-core",
            "@decaf-ts/harness-commands",
            "@decaf-ts/harness-skills",
            "@decaf-ts/harness-providers",
            "@decaf-ts/harness-workspaces",
            "@decaf-ts/harness-usage",
            "@decaf-ts/harness-chat",
            "@decaf-ts/harness-side-panel",
            "@decaf-ts/harness-agents",
            "@decaf-ts/harness-board",
            "@decaf-ts/harness-projects",
            "@decaf-ts/harness-studio-workflows",
            "@decaf-ts/harness-prompt-studio",
          ],
          emptySlot.enabledPlugins,
          "empty template slot yields exactly the defaults"
        );
      } finally {
        if (previous === undefined) delete process.env.PLUGINS__ENABLED__0;
        else process.env.PLUGINS__ENABLED__0 = previous;
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { resolved: true },
      });
    }
  );

  void itReportsOnFailure(
    "C47 the files plugin is enabled by default",
    async () => {
      const report = newReport();
      const { resolveEnabledPlugins } = await import("../../../src/backend/core/config");
      report.assertToEqual(
        [
          "@decaf-ts/harness-genui",
          "@decaf-ts/harness-open-in-app",
          "@decaf-ts/harness-files",
          "@decaf-ts/harness-git",
          "@decaf-ts/harness-core",
          "@decaf-ts/harness-commands",
          "@decaf-ts/harness-skills",
          "@decaf-ts/harness-providers",
          "@decaf-ts/harness-workspaces",
          "@decaf-ts/harness-usage",
          "@decaf-ts/harness-chat",
          "@decaf-ts/harness-side-panel",
          "@decaf-ts/harness-agents",
          "@decaf-ts/harness-board",
          "@decaf-ts/harness-projects",
          "@decaf-ts/harness-studio-workflows",
          "@decaf-ts/harness-prompt-studio",
        ],
        resolveEnabledPlugins([], []),
        "the default plugins, in order"
      );
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "reads a plugin that changed its name under its old one",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );
      const old = "@decaf-ts/harness-settings";
      const current = "@decaf-ts/harness-core";
      const previous = {
        enabled: process.env.PLUGINS__ENABLED__0,
        disabled: process.env.PLUGINS__DISABLED__0,
      };
      try {
        delete process.env.PLUGINS__ENABLED__0;
        delete process.env.PLUGINS__DISABLED__0;

        process.env.PLUGINS__ENABLED__0 = old;
        const envEnabled = resolveHarnessBootConfig({ commandLine: [] });
        report.assertToBe(
          false,
          envEnabled.enabledPlugins.includes(old),
          "environment: the old enabled name is not kept"
        );
        report.assertToBe(
          1,
          envEnabled.enabledPlugins.filter((name) => name === current).length,
          "environment: the old enabled name gives the new one once"
        );

        delete process.env.PLUGINS__ENABLED__0;
        process.env.PLUGINS__DISABLED__0 = old;
        const envDisabled = resolveHarnessBootConfig({ commandLine: [] });
        report.assertToEqual(
          [current],
          envDisabled.disabledPlugins,
          "environment: the old disabled name gives the new one"
        );

        delete process.env.PLUGINS__DISABLED__0;
        const cliEnabled = resolveHarnessBootConfig({
          commandLine: ["--enable-plugin", old],
        });
        report.assertToBe(
          false,
          cliEnabled.enabledPlugins.includes(old),
          "command line: the old enabled name is not kept"
        );
        report.assertToBe(
          1,
          cliEnabled.enabledPlugins.filter((name) => name === current).length,
          "command line: the old enabled name gives the new one once"
        );

        const cliDisabled = resolveHarnessBootConfig({
          commandLine: ["--disable-plugin", old],
        });
        report.assertToEqual(
          [current],
          cliDisabled.disabledPlugins,
          "command line: the old disabled name gives the new one"
        );

        process.env.PLUGINS__ENABLED__0 = old;
        process.env.PLUGINS__DISABLED__0 = old;
        const together = resolveHarnessBootConfig({
          commandLine: [
            "--enable-plugin",
            current,
            "--disable-plugin",
            `${old},${current}`,
          ],
        });
        report.assertToBe(
          1,
          together.enabledPlugins.filter((name) => name === current).length,
          "old and new enabled names together count once"
        );
        report.assertToEqual(
          [current],
          together.disabledPlugins,
          "old and new disabled names together count once"
        );
      } finally {
        if (previous.enabled === undefined) delete process.env.PLUGINS__ENABLED__0;
        else process.env.PLUGINS__ENABLED__0 = previous.enabled;
        if (previous.disabled === undefined) delete process.env.PLUGINS__DISABLED__0;
        else process.env.PLUGINS__DISABLED__0 = previous.disabled;
      }

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 11 - an explicit enabledPlugins list still replaces the defaults",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );

      const resolved = resolveHarnessBootConfig({
        commandLine: ["--enable-plugin", "cli-plugin"],
        enabledPlugins: [],
      });
      report.assertToEqual(
        [],
        resolved.enabledPlugins,
        "explicit empty list gives no plugins"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { resolved },
      });
    }
  );
});
