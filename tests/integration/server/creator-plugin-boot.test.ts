import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-creator-boot-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-creator-boot-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
const previousHome = process.env.HOME;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HOME = harnessHome;

// An ambient ENCRYPTION_KEY (the org secret, exported in developer shells)
// unlocks the gated decaf subset at boot, while these steps assert the locked
// default. Drop it for this suite and restore it afterwards so the suite
// behaves the same locally and in CI.
const AMBIENT_KEY_ENVS = ["ENCRYPTION_KEY", "CRYPTO__ENCRYPTION_KEY"];
const previousAmbientKeys = new Map(
  AMBIENT_KEY_ENVS.map((name) => [name, process.env[name]])
);
for (const name of AMBIENT_KEY_ENVS) delete process.env[name];

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";
const CREATOR_PLUGIN_DIRECTORY = realpathSync(
  join(process.cwd(), "node_modules", "@decaf-ts", "harness-creator")
);
const CREATOR_PACKAGE_ROOT = join(process.cwd(), "plugins", "creator");
const CREATOR_SKILLS_DIRECTORY = join(CREATOR_PACKAGE_ROOT, "skills", "creator");
const DECAF_SKILL_COUNT = 118;
const CREATOR_WITH_AI_ENABLED_ENV = "CREATOR__WITH_AI__ENABLED";

const CREATOR_SKILLS = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
].sort();

const REMOVED_SKILLS = ["make-bot-ui", "agent-browser", "harness-plugin-creator"];

interface LibSkillService {
  catalog(): Promise<Array<{ name: string; source?: string }>>;
  load(name: string): Promise<{ name: string; content: string } | undefined>;
}

interface RecordedProvider {
  name: string;
  discover(): Promise<Array<{ name: string; rank?: number }>>;
}

type DecryptedTree = Map<string, string>;

interface CreatorBundleModule {
  createCreatorBundle(options?: {
    creatorSkillsRoot?: string;
    contentRoot?: string;
    environment?: NodeJS.ProcessEnv;
    decryptTree?: (
      contentRoot: string,
      key: string
    ) => Promise<DecryptedTree>;
  }): {
    name: string;
    register(context: Record<string, any>): void | Promise<void>;
  };
}

function makeDecafTree(count = DECAF_SKILL_COUNT): DecryptedTree {
  const tree: DecryptedTree = new Map();
  for (let index = 0; index < count; index += 1) {
    const name = `decaf-skill-${index}`;
    tree.set(
      `${name}/SKILL.md`,
      [
        "---",
        `name: ${name}`,
        `description: synthetic ${name}`,
        "---",
        "",
        `Body ${name}`,
        "",
      ].join("\n")
    );
  }
  return tree;
}

async function resetCreatorUnlock(): Promise<void> {
  const [{ Service }, unlockModule] = await Promise.all([
    import("../../../node_modules/@decaf-ts/core/lib/esm/index"),
    import(
      "../../../plugins/creator/dist/backend/unlock/CreatorUnlockService.js"
    ),
  ]);
  Service.get<{ lock(): unknown }>(
    unlockModule.CREATOR_UNLOCK_SERVICE_KEY
  ).lock();
}

async function libSkills(): Promise<LibSkillService> {
  return libService<LibSkillService>("harness-skills");
}

async function loadCreatorBundleModule(): Promise<CreatorBundleModule> {
  return (await import(
    "../../../plugins/creator/dist/backend/bundle.js"
  )) as unknown as CreatorBundleModule;
}

function createMockContext(providers: RecordedProvider[]) {
  return {
    plugin: { directory: CREATOR_PACKAGE_ROOT },
    effect<T extends () => void>(disposer: T): T {
      return disposer;
    },
    registerSkillProvider(provider: RecordedProvider): () => void {
      providers.push(provider);
      return () => {
        const index = providers.indexOf(provider);
        if (index >= 0) providers.splice(index, 1);
      };
    },
    registerTheme(): () => void {
      return () => undefined;
    },
  };
}

describe("harness server integration: creator plugin boot and gated decaf subset", () => {
  const reporter = installReporter("integration-server-creator-plugin-boot");
  const previousWithAiEnabled = process.env[CREATOR_WITH_AI_ENABLED_ENV];
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    process.env[CREATOR_WITH_AI_ENABLED_ENV] = "true";
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2461-creator-boot" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    if (previousWithAiEnabled === undefined) {
      delete process.env[CREATOR_WITH_AI_ENABLED_ENV];
    } else {
      process.env[CREATOR_WITH_AI_ENABLED_ENV] = previousWithAiEnabled;
    }
    for (const [name, value] of previousAmbientKeys) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - creator absent: boot succeeds, no creator skills in the catalog, base plugin tools remain registered",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBeDefined(
        discovered.find((entry) => entry.name === CREATOR_PLUGIN),
        "creator plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === CREATOR_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "creator plugin disabled");
      report.assertToBe(false, Boolean(status?.error), "creator plugin has no error");

      const skills = await libSkills();
      const catalog = await skills.catalog();
      const names = catalog.map((entry) => entry.name);
      for (const name of CREATOR_SKILLS) {
        report.assertToBe(false, names.includes(name), `${name} absent`);
      }

      const registry = await libService<LibToolRegistry>("harness-tools");
      report.assertToBeDefined(registry.get("harness_plugins"), "harness_plugins tool registered");
      report.assertToBeDefined(registry.get("harness_inspect"), "harness_inspect tool registered");

      await submitReport(reporter, report, {
        status: 200,
        data: { status, catalog: names },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - creator enabled: exactly the five first-party creator skills register and the decaf subset stays locked",
    async () => {
      const report = newReport();

      const activated = await server.loader.activate(CREATOR_PLUGIN);
      report.assertToBe(true, activated.enabled, "creator plugin enabled");
      report.assertToBe(undefined, activated.error, "creator plugin has no error");
      report.assertToEqual(
        CREATOR_PLUGIN_DIRECTORY,
        activated.directory,
        "creator plugin resolved through the workspace symlink"
      );
      report.assertToEqual(
        ["creator"],
        activated.bundles,
        "creator bundle resolved"
      );

      const skills = await libSkills();
      const catalog = await skills.catalog();
      const names = catalog.map((entry) => entry.name).sort();

      report.assertToBe(
        CREATOR_SKILLS.length,
        catalog.length,
        "creator catalog count"
      );
      report.assertToEqual(
        CREATOR_SKILLS,
        names,
        "creator catalog name set"
      );

      for (const name of CREATOR_SKILLS) {
        const loaded = await skills.load(name);
        report.assertToBeDefined(loaded, `${name} loads`);
        report.assertToBe(name, loaded?.name, `${name} has a matching name`);
        report.assertToBe(
          true,
          (loaded?.content ?? "").trim().length > 0,
          `${name} has content`
        );
      }

      report.assertToBe(
        false,
        names.some((name) => REMOVED_SKILLS.includes(name)),
        "removed skills stay gone"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { activated, catalog: names },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - bundle-level mock context: an explicit decaf content root registers five creator plus 118 decaf providers without throwing",
    async () => {
      const report = newReport();
      const module = await loadCreatorBundleModule();
      await resetCreatorUnlock();
      const providers: RecordedProvider[] = [];
      const context = createMockContext(providers);

      const testKey = `SENTINEL_STEP3_${Date.now()}`;
      let thrown: unknown;
      try {
        await module
          .createCreatorBundle({
            creatorSkillsRoot: CREATOR_SKILLS_DIRECTORY,
            contentRoot: join(CREATOR_PACKAGE_ROOT, "content", "decaf"),
            environment: { CREATOR__WITH_AI__KEY: testKey },
            decryptTree: async (_contentRoot, key) => {
              if (key !== testKey) throw new Error("cannot decrypt");
              return makeDecafTree();
            },
          })
          .register(context);
      } catch (error: unknown) {
        thrown = error;
      }

      report.assertToBe(undefined, thrown, "register does not throw");
      report.assertToBe(2, providers.length, "two providers register");
      report.assertToEqual(
        ["harness-creator", "harness-creator-decaf"],
        providers.map((provider) => provider.name).sort(),
        "creator and decaf provider names"
      );

      const creator = providers.find(
        (provider) => provider.name === "harness-creator"
      );
      const decaf = providers.find(
        (provider) => provider.name === "harness-creator-decaf"
      );
      report.assertToBeDefined(creator, "creator provider present");
      report.assertToBeDefined(decaf, "decaf provider present");

      const creatorCandidates = (await creator!.discover()) ?? [];
      const decafCandidates = (await decaf!.discover()) ?? [];

      report.assertToBe(5, creatorCandidates.length, "creator catalog count");
      report.assertToEqual(
        CREATOR_SKILLS,
        creatorCandidates.map((candidate) => candidate.name).sort(),
        "creator skill names"
      );
      report.assertToBe(
        DECAF_SKILL_COUNT,
        decafCandidates.length,
        "decaf catalog count"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          providers: providers.map((provider) => provider.name),
          creator: creatorCandidates.length,
          decaf: decafCandidates.length,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - bundle-level mock context: a missing decaf root keeps only the five creator skills without throwing",
    async () => {
      const report = newReport();
      const module = await loadCreatorBundleModule();
      await resetCreatorUnlock();
      const providers: RecordedProvider[] = [];
      const context = createMockContext(providers);

      let thrown: unknown;
      try {
        await module
          .createCreatorBundle({
            creatorSkillsRoot: CREATOR_SKILLS_DIRECTORY,
            contentRoot: join(
              CREATOR_PACKAGE_ROOT,
              "skills",
              "decaf-does-not-exist"
            ),
            environment: {},
          })
          .register(context);
      } catch (error: unknown) {
        thrown = error;
      }

      report.assertToBe(undefined, thrown, "register does not throw");
      report.assertToBe(1, providers.length, "only one provider registers");
      report.assertToBe(
        "harness-creator",
        providers[0]?.name,
        "creator provider name"
      );
      report.assertToBe(
        false,
        providers.some((provider) => provider.name === "harness-creator-decaf"),
        "decaf provider absent"
      );

      const candidates = (await providers[0]?.discover()) ?? [];
      report.assertToBe(5, candidates.length, "creator five-skill catalog");
      report.assertToEqual(
        CREATOR_SKILLS,
        candidates.map((candidate) => candidate.name).sort(),
        "creator skill names"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          providers: providers.map((provider) => provider.name),
          candidates: candidates.map((candidate) => candidate.name),
        },
      });
    }
  );
});
