import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe, beforeEach, afterEach } from "vitest";

/**
 * Documented indexed-form overrides (one key per array element) plus the comma
 * form. Every key is removed before and after each step so the real
 * `Environment.buildEnvProxy` lookup only observes what the test sets.
 */
const INDEXED_KEYS = [
  "PLUGINS__ENABLED__0",
  "PLUGINS__ENABLED__1",
  "PLUGINS__DISABLED__0",
  "PLUGINS__ROOTS__0",
  "HARNESS__CORS__ORIGINS__0",
] as const;

const COMMA_KEYS = [
  "PLUGINS__ENABLED",
  "PLUGINS__DISABLED",
  "PLUGINS__ROOTS",
  "HARNESS__CORS__ORIGINS",
] as const;

function clearOverrides(): void {
  for (const key of [...INDEXED_KEYS, ...COMMA_KEYS]) {
    delete process.env[key];
  }
}

describe("envStringArray indexed-form environment overrides (SAA-1848 PoC regression)", () => {
  const reporter = installReporter("unit-env-string-array-indexed");

  beforeEach(clearOverrides);
  afterEach(clearOverrides);

  void itReportsOnFailure(
    "STEP 1 - the real env proxy exposes every documented indexed override and envStringArray unwraps it",
    async () => {
      const report = newReport();
      process.env.PLUGINS__ENABLED__0 = "my-plugin";
      process.env.PLUGINS__ENABLED__1 = "second-plugin";
      process.env.PLUGINS__DISABLED__0 = "disabled-plugin";
      process.env.PLUGINS__ROOTS__0 = "/tmp/harness-roots-0";
      process.env.HARNESS__CORS__ORIGINS__0 = "https://allowed.example";

      const { env, envStringArray } = await import(
        "../../../src/backend/core/config"
      );

      const enabled = envStringArray(env.plugins.enabled);
      const disabled = envStringArray(env.plugins.disabled);
      const roots = envStringArray(env.plugins.roots);
      const origins = envStringArray(env.harness.cors.origins);

      report.assertToEqual(
        ["my-plugin", "second-plugin"],
        enabled,
        "PLUGINS__ENABLED__0/__1 observed through the proxy"
      );
      report.assertToEqual(
        ["disabled-plugin"],
        disabled,
        "PLUGINS__DISABLED__0 observed through the proxy"
      );
      report.assertToEqual(
        ["/tmp/harness-roots-0"],
        roots,
        "PLUGINS__ROOTS__0 observed through the proxy"
      );
      report.assertToEqual(
        ["https://allowed.example"],
        origins,
        "HARNESS__CORS__ORIGINS__0 observed through the proxy"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { enabled, disabled, roots, origins },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - unset indexed overrides stay empty while the comma form and empty inputs keep working",
    async () => {
      const report = newReport();
      const { env, envStringArray } = await import(
        "../../../src/backend/core/config"
      );

      const emptyEnabled = envStringArray(env.plugins.enabled);
      const emptyOrigins = envStringArray(env.harness.cors.origins);
      report.assertToEqual([], emptyEnabled, "unset plugins.enabled is empty");
      report.assertToEqual([], emptyOrigins, "unset cors.origins is empty");

      process.env.PLUGINS__ENABLED = " my-plugin , other-plugin ";
      process.env.PLUGINS__DISABLED = "first, second";
      process.env.PLUGINS__ROOTS = " /one , /two ";
      process.env.HARNESS__CORS__ORIGINS = "https://one.example, https://two.example";

      const enabled = envStringArray(env.plugins.enabled);
      const disabled = envStringArray(env.plugins.disabled);
      const roots = envStringArray(env.plugins.roots);
      const origins = envStringArray(env.harness.cors.origins);
      report.assertToEqual(
        ["my-plugin", "other-plugin"],
        enabled,
        "comma form still splits plugins.enabled"
      );
      report.assertToEqual(
        ["first", "second"],
        disabled,
        "comma form still splits plugins.disabled"
      );
      report.assertToEqual(
        ["/one", "/two"],
        roots,
        "comma form still splits plugins.roots"
      );
      report.assertToEqual(
        ["https://one.example", "https://two.example"],
        origins,
        "comma form still splits cors.origins"
      );

      report.assertToEqual([], envStringArray(undefined), "undefined input");
      report.assertToEqual([], envStringArray(null), "null input");
      report.assertToEqual([], envStringArray(""), "empty string input");

      await submitReport(reporter, report, {
        status: 200,
        data: { enabled, disabled, roots, origins },
      });
    }
  );
});
