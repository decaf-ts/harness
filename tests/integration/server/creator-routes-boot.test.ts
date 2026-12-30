import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessBootstrapOptions } from "../../../src/backend/server/bootstrap";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { postJson, request, serverUrl } from "./server-support";
import { createCreatorWithAiFixture } from "./creator-with-ai-fixture";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-creator-routes-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-creator-routes-home-"));
const patchDirectory = mkdtempSync(
  join(tmpdir(), "harness-creator-routes-patch-")
);
const creatorPatchPath = join(patchDirectory, "harness.patch.json");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

// An ambient ENCRYPTION_KEY (the org secret, exported in developer shells)
// unlocks the gated decaf subset, while STEP 2 asserts the locked default.
// Drop it for this suite and restore it afterwards so the suite behaves the
// same locally and in CI.
const AMBIENT_KEY_ENVS = ["ENCRYPTION_KEY", "CRYPTO__ENCRYPTION_KEY"];
const previousAmbientKeys = new Map(
  AMBIENT_KEY_ENVS.map((name) => [name, process.env[name]])
);
for (const name of AMBIENT_KEY_ENVS) delete process.env[name];

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";
const WITH_AI_KEY_ENV = "CREATOR__WITH_AI__KEY";
const WITH_AI_ENABLED_ENV = "CREATOR__WITH_AI__ENABLED";
const DECAF_SKILL_COUNT = 118;

// The real with-ai key is read at runtime and never printed, logged, or echoed
// into a report. Only key-free status bodies are attached as evidence. When the
// git-ignored `.with-ai` file is absent (a standalone CI checkout) a synthetic
// fixture payload and key exercise the same decrypt + register + status path
// without a real key; see `creator-with-ai-fixture.ts`.
const WITH_AI_KEY_FILE = join(process.cwd(), ".with-ai");
const FORCE_FIXTURE = process.env.HARNESS_CREATOR_ROUTES_FIXTURE === "1";
const REAL_CREATOR_PLUGIN_DIRECTORY = join(
  process.cwd(),
  "node_modules",
  "@decaf-ts",
  "harness-creator"
);

let withAiKey = "";
let expectedSkillCount = DECAF_SKILL_COUNT;
let pluginRoots = [join(process.cwd(), "node_modules")];
let fixtureCleanup: (() => void) | undefined;

const previousKey = process.env[WITH_AI_KEY_ENV];
const previousEnabled = process.env[WITH_AI_ENABLED_ENV];

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

function bootCreator(
  overrides: Partial<HarnessBootstrapOptions> = {}
): ReturnType<typeof bootHarnessFromLib> {
  return bootHarnessFromLib({
    persistence: { adapter: "ram", alias: "saa-3212-creator" },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots,
    // `pluginRoots` is authoritative here. The bootstrap otherwise always
    // prepends the built workspace `plugins/*` packages as compiled-source
    // candidates, which would make the real creator plugin win discovery over
    // the synthetic CI fixture root regardless of root order. Treating only
    // our roots as compiled-source roots keeps the fixture package (with its
    // own synthetic encrypted payload) as the single creator candidate while
    // running in the source loading mode creator mode requires.
    pluginLoadingMode: "source",
    pluginSourceRoots: pluginRoots,
    pluginDirs: [],
    enabledPlugins: [CREATOR_PLUGIN],
    ...overrides,
  });
}

function assertStatusShape(
  report: ReturnType<typeof newReport>,
  status: Record<string, any>,
  label: string
): void {
  report.assertToBe("boolean", typeof status.unlocked, `${label} unlocked type`);
  report.assertToBe(
    "number",
    typeof status.skills,
    `${label} skills type`
  );
  report.assertToBe(
    "number",
    typeof status.revision,
    `${label} revision type`
  );
  report.assertToBeDefined(status.provider, `${label} provider present`);
  report.assertToBeDefined(status.source, `${label} source present`);
}

describe("harness server integration: creator boot routes and unlock", () => {
  const reporter = installReporter("integration-server-creator-routes-boot");

  /**
   * Resolves the unlock material for the whole suite.
   *
   * When the git-ignored `.with-ai` key file exists it is used directly; a
   * standalone CI checkout (or `HARNESS_CREATOR_ROUTES_FIXTURE=1`) instead
   * builds a synthetic fixture package via `createCreatorWithAiFixture` and
   * prepends its discovery root, so every test exercises the same decrypt,
   * register, and status path without a real key.
   */
  beforeAll(async () => {
    if (!FORCE_FIXTURE && existsSync(WITH_AI_KEY_FILE)) {
      withAiKey = readFileSync(WITH_AI_KEY_FILE, "utf8").trim();
      expectedSkillCount = DECAF_SKILL_COUNT;
      pluginRoots = [join(process.cwd(), "node_modules")];
      return;
    }
    const fixture = await createCreatorWithAiFixture(
      REAL_CREATOR_PLUGIN_DIRECTORY
    );
    withAiKey = fixture.key;
    expectedSkillCount = fixture.skillCount;
    pluginRoots = [fixture.pluginRoot, join(process.cwd(), "node_modules")];
    fixtureCleanup = fixture.cleanup;
  });

  /**
   * Removes the suite's temporary trees and the optional fixture package, then
   * restores the creator with-ai env vars to their pre-suite values so later
   * suites observe the same process environment.
   */
  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(patchDirectory);
    fixtureCleanup?.();
    if (previousKey === undefined) delete process.env[WITH_AI_KEY_ENV];
    else process.env[WITH_AI_KEY_ENV] = previousKey;
    if (previousEnabled === undefined) delete process.env[WITH_AI_ENABLED_ENV];
    else process.env[WITH_AI_ENABLED_ENV] = previousEnabled;
    for (const [name, value] of previousAmbientKeys) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - an allowlisted creator mounts /creator/status and a boot-time env key unlocks the gated skill set",
    async () => {
      const report = newReport();
      process.env[WITH_AI_KEY_ENV] = withAiKey;
      delete process.env[WITH_AI_ENABLED_ENV];
      const server = await bootCreator({
        persistence: { adapter: "ram", alias: "saa-3212-creator-env" },
      });
      const baseUrl = serverUrl(server);
      try {
        const status = await request<Record<string, any>>(
          `${baseUrl}/creator/status`
        );
        report.assertToBe(200, status.status, "creator status mounted");
        assertStatusShape(report, status.body, "env status");
        report.assertToBe(true, status.body.unlocked, "env unlock active");
        report.assertToBe("env", status.body.source, "env unlock source");
        report.assertToBe(
          expectedSkillCount,
          status.body.skills,
          "env unlock skill count"
        );
        report.assertToBe(
          false,
          status.text.includes(withAiKey),
          "status response never echoes the key"
        );

        const wrong = await postJson<Record<string, any>>(
          `${baseUrl}/creator/unlock`,
          { key: "definitely-wrong" }
        );
        report.assertToBe(400, wrong.status, "wrong key status");
        report.assertToEqual(
          { code: "WRONG_KEY" },
          wrong.body,
          "wrong key body"
        );
        report.assertToBe(
          false,
          wrong.text.includes("definitely-wrong"),
          "wrong key response never echoes the attempted key"
        );
        report.assertToBe(
          false,
          wrong.text.includes(withAiKey),
          "wrong key response never echoes the real key"
        );

        const stillUnlocked = await request<Record<string, any>>(
          `${baseUrl}/creator/status`
        );
        report.assertToBe(
          true,
          stillUnlocked.body.unlocked,
          "a wrong key preserves the previous unlocked state"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { status: status.body },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 2 - with no env key the creator boots locked and a UI unlock registers the gated skill set from source ui",
    async () => {
      const report = newReport();
      delete process.env[WITH_AI_KEY_ENV];
      delete process.env[WITH_AI_ENABLED_ENV];
      const server = await bootCreator({
        persistence: { adapter: "ram", alias: "saa-3212-creator-ui" },
      });
      const baseUrl = serverUrl(server);
      try {
        const locked = await request<Record<string, any>>(
          `${baseUrl}/creator/status`
        );
        report.assertToBe(200, locked.status, "creator status mounted");
        assertStatusShape(report, locked.body, "locked status");
        report.assertToBe(false, locked.body.unlocked, "boots locked without a key");
        report.assertToBe(null, locked.body.source, "locked source");
        report.assertToBe(0, locked.body.skills, "locked skill count");
        report.assertToBe(null, locked.body.provider, "locked provider");

        const explicitLock = await postJson<Record<string, any>>(
          `${baseUrl}/creator/lock`,
          {}
        );
        report.assertToBe(201, explicitLock.status, "lock status");
        report.assertToBe(false, explicitLock.body.unlocked, "lock report");

        const unlocked = await postJson<Record<string, any>>(
          `${baseUrl}/creator/unlock`,
          { key: withAiKey }
        );
        report.assertToBe(200, unlocked.status, "ui unlock status");
        assertStatusShape(report, unlocked.body, "ui status");
        report.assertToBe(true, unlocked.body.unlocked, "ui unlock active");
        report.assertToBe("ui", unlocked.body.source, "ui unlock source");
        report.assertToBe(
          expectedSkillCount,
          unlocked.body.skills,
          "ui unlock skill count"
        );
        report.assertToBe(
          false,
          unlocked.text.includes(withAiKey),
          "ui unlock response never echoes the key"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { locked: locked.body, unlocked: unlocked.body },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a patch overlay plugins.enable mounts the creator routes without an explicit allowlist",
    async () => {
      const report = newReport();
      delete process.env[WITH_AI_KEY_ENV];
      delete process.env[WITH_AI_ENABLED_ENV];
      writeFileSync(
        creatorPatchPath,
        JSON.stringify({ plugins: { enable: [CREATOR_PLUGIN] } }, null, 2),
        "utf8"
      );
      const server = await bootCreator({
        persistence: { adapter: "ram", alias: "saa-3212-creator-patch" },
        enabledPlugins: [],
        patchPath: creatorPatchPath,
      });
      const baseUrl = serverUrl(server);
      try {
        const status = await request<Record<string, any>>(
          `${baseUrl}/creator/status`
        );
        report.assertToBe(
          200,
          status.status,
          "patch-enabled creator mounts /creator/status"
        );
        assertStatusShape(report, status.body, "patch status");

        await submitReport(reporter, report, {
          status: 200,
          data: { status: status.body },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 4 - with the creator absent from the allowlist the /creator/status route stays unmounted",
    async () => {
      const report = newReport();
      delete process.env[WITH_AI_KEY_ENV];
      delete process.env[WITH_AI_ENABLED_ENV];
      const server = await bootCreator({
        persistence: { adapter: "ram", alias: "saa-3212-creator-absent" },
        enabledPlugins: [],
      });
      const baseUrl = serverUrl(server);
      try {
        const status = await request<Record<string, any>>(
          `${baseUrl}/creator/status`
        );
        report.assertToBe(
          404,
          status.status,
          "creator routes unmounted when the plugin is inactive"
        );

        await submitReport(reporter, report, {
          status: 404,
          data: { status: status.status },
        });
      } finally {
        await server.close();
      }
    }
  );
});
