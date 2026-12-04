import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-creator-boot-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-creator-boot-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

jest.setTimeout(60000);

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";
const CREATOR_FULL_PLUGIN = "@decaf-ts/harness-creator-full";
const CREATOR_PLUGIN_DIRECTORY = join(
  process.cwd(),
  "node_modules",
  "@decaf-ts",
  "harness-creator"
);
const CREATOR_FULL_DIRECTORY = join(process.cwd(), "plugins", "creator-full");

const CREATOR_SKILLS = [
  "creator-mode",
  "harness-plugin-publish",
  "harness-provider",
  "harness-theme",
  "harness-ui-contrib",
].sort();

interface LibSkillService {
  catalog(): Promise<Array<{ name: string; source?: string }>>;
  load(name: string): Promise<{ name: string; content: string } | undefined>;
}

async function libSkills(): Promise<LibSkillService> {
  return libService<LibSkillService>("harness-skills");
}

describe("harness server integration: creator plugin boot and lean fallback", () => {
  const reporter = installReporter("integration-server-creator-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2320-creator-boot" },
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
    "STEP 2 - creator enabled: exactly the five creator skills register and creator-full stays absent",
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

      const fullStatus = (await server.loader.status()).find(
        (entry) => entry.name === CREATOR_FULL_PLUGIN
      );
      report.assertToBe(false, fullStatus?.enabled, "creator-full absent");
      report.assertToBe(
        false,
        names.some((name) =>
          ["make-bot-ui", "agent-browser"].includes(name)
        ),
        "removed skills stay gone"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { activated, fullStatus, catalog: names },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - creator-full with a missing skills/decaf root falls back to the lean five skills without throwing (bundle-level mock context)",
    async () => {
      const report = newReport();

      const module = (await import(
        "../../../plugins/creator-full/dist/backend/bundle.js"
      )) as unknown as {
        createCreatorFullBundle(options?: {
          creatorSkillsRoot?: string;
          decafSkillsRoot?: string;
        }): {
          register(context: Record<string, any>): void;
        };
      };

      const providers: Array<{
        name: string;
        discover(): Promise<Array<{ name: string }>>;
      }> = [];
      const context = {
        plugin: { directory: CREATOR_FULL_DIRECTORY },
        effect<T extends () => void>(disposer: T): T {
          return disposer;
        },
        registerSkillProvider(provider: (typeof providers)[number]): () => void {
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

      let thrown: unknown;
      try {
        module
          .createCreatorFullBundle({
            creatorSkillsRoot: join(
              CREATOR_FULL_DIRECTORY,
              "skills",
              "creator"
            ),
            decafSkillsRoot: join(
              CREATOR_FULL_DIRECTORY,
              "skills",
              "decaf-does-not-exist"
            ),
          })
          .register(context);
      } catch (error: unknown) {
        thrown = error;
      }

      report.assertToBe(undefined, thrown, "register does not throw");
      report.assertToBe(1, providers.length, "only one provider registers");
      report.assertToBe("harness-creator", providers[0]?.name, "lean provider name");
      report.assertToBe(
        false,
        providers.some((provider) => provider.name === "harness-creator-decaf"),
        "decaf provider absent"
      );

      const candidates = await providers[0]?.discover();
      report.assertToBe(5, candidates?.length, "lean five-skill catalog");
      report.assertToEqual(
        CREATOR_SKILLS,
        (candidates ?? []).map((candidate) => candidate.name).sort(),
        "lean skill names"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          providers: providers.map((provider) => provider.name),
          candidates: (candidates ?? []).map((candidate) => candidate.name),
        },
      });
    }
  );
});
