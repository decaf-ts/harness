import "reflect-metadata";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import { SkillFsProvider } from "../../../src/backend/core/skills/SkillFsProvider";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
  waitForFsWatch,
  waitForWatchedChange,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: skills self-update through a real filesystem provider", () => {
  const reporter = installReporter("integration-skills-self-update");

  let base: string;
  let projectRoot: string;
  let customRoot: string;
  let userRoot: string;
  let skills: SkillRegistryService;
  let disposeProvider: (() => void) | undefined;

  beforeEach(async () => {
    base = await tempDir("harness-int-skills-");
    projectRoot = join(base, "project");
    customRoot = join(base, "custom");
    userRoot = join(base, "user");
    await mkdir(projectRoot, { recursive: true });
    await mkdir(customRoot, { recursive: true });
    await mkdir(userRoot, { recursive: true });
    skills = new SkillRegistryService();
    disposeProvider = skills.registerProvider(
      new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: false,
      })
    );
  });

  afterEach(async () => {
    disposeProvider?.();
    disposeProvider = undefined;
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - saving a skill to the user layer makes it discoverable and loadable",
    async () => {
      const report = newReport();
      const body = "Self-updated skill body initiated by the agent.\n\nSecond paragraph.";

      await skills.save("self-updated-skill", body, "user");

      const catalog = await skills.catalog();
      const saved = catalog.find(
        (skill) => skill.name === "self-updated-skill"
      );
      report.assertToBeDefined(saved, "catalog entry");
      report.assertToBe("user", saved?.source, "catalog source");
      report.assertToBe(
        "Self-updated skill body initiated by the agent.",
        saved?.description,
        "catalog description"
      );

      const loaded = await skills.load("self-updated-skill");
      report.assertToBe("user", loaded.source, "loaded source");
      report.assertToContain(loaded.content, body, "loaded content");

      const persisted = await readFile(
        join(userRoot, "self-updated-skill", "SKILL.md"),
        "utf8"
      );
      report.assertToBe(body, persisted, "persisted file content");

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a first-time skill directory created after registration refreshes the catalog without save()",
    async () => {
      const report = newReport();
      const lateRoot = join(base, "late-project");
      // The root does not exist yet, so the provider watches its nearest
      // existing ancestor. Confirm the kernel can watch that ancestor before
      // registering; otherwise a degraded watcher turns into an opaque timeout.
      await waitForFsWatch([base]);
      disposeProvider?.();
      disposeProvider = undefined;
      const provider = new SkillFsProvider({
        projectRoots: [lateRoot],
        customRoots: [],
        userRoots: [],
        watch: true,
        debounceMs: 25,
      });
      const disposeLateProvider = skills.registerProvider(provider);

      try {
        const before = await skills.catalog();
        report.assertToBe(0, before.length, "catalog empty before creation");

        const skillDirectory = join(lateRoot, "first-time-skill");
        const skillContent =
          "---\nname: first-time-skill\ndescription: Created after registration\n---\n\nA first-time skill body.\n";
        await mkdir(skillDirectory, { recursive: true });
        await writeFile(
          join(skillDirectory, "SKILL.md"),
          skillContent,
          "utf8"
        );

        // Retriggering both the ancestor directory (so a late-added root still
        // transitions to its recursive watcher) and the skill file (so a write
        // that races the watcher setup is not lost) keeps this deterministic
        // under full-suite load while still relying solely on fs.watch.
        const probe = join(base, ".watch-probe");
        const refreshed = await waitForWatchedChange(
          () => skills.catalog(),
          (catalog) =>
            catalog.some((skill) => skill.name === "first-time-skill"),
          async () => {
            await writeFile(probe, String(Date.now()), "utf8");
            await writeFile(join(skillDirectory, "SKILL.md"), skillContent, "utf8");
          },
          10000,
          50,
          250
        );
        const entry = refreshed.find(
          (skill) => skill.name === "first-time-skill"
        );
        report.assertToBeDefined(entry, "catalog entry after watcher invalidation");
        report.assertToBe("project", entry?.source, "catalog source");
        report.assertToBe(
          "Created after registration",
          entry?.description,
          "catalog description"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { refreshed },
        });
      } finally {
        disposeLateProvider();
      }
    }
  );
});
