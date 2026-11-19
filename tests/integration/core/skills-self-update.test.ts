import "reflect-metadata";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SkillRegistryService } from "../../../src/core/skills/SkillRegistryService";
import { SkillFsProvider } from "../../../src/core/skills/SkillFsProvider";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../unit/core/tools/support";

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
});
