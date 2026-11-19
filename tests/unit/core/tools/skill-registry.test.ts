import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  SkillError,
  SkillRegistryService,
  type SkillProvider,
  type SkillSummary,
} from "../../../../src/core/skills/SkillRegistryService";
import { SkillFsProvider } from "../../../../src/core/skills/SkillFsProvider";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  tempDir,
  waitFor,
} from "./support";

interface SkillFileOptions {
  name?: string;
  description: string;
  body: string;
}

async function writeSkill(
  root: string,
  directory: string,
  options: SkillFileOptions
): Promise<void> {
  const name = options.name ?? directory;
  const content = [
    "---",
    `name: ${name}`,
    `description: ${options.description}`,
    "---",
    "",
    options.body,
    "",
  ].join("\n");
  await mkdir(join(root, directory), { recursive: true });
  await writeFile(join(root, directory, "SKILL.md"), content, "utf8");
}

function findSkill(
  catalog: readonly SkillSummary[],
  name: string
): SkillSummary | undefined {
  return catalog.find((skill) => skill.name === name);
}

describe("SkillRegistryService and SkillFsProvider over real skill roots", () => {
  const reporter = installReporter("unit-skill-registry");
  let base: string;
  let projectRoot: string;
  let customRoot: string;
  let userRoot: string;
  let service: SkillRegistryService;
  const disposers: Array<() => void> = [];

  const track = <T extends () => void>(dispose: T): T => {
    disposers.push(dispose);
    return dispose;
  };

  beforeEach(async () => {
    base = await tempDir("harness-skills-");
    projectRoot = join(base, "project");
    customRoot = join(base, "custom");
    userRoot = join(base, "user");
    await mkdir(projectRoot, { recursive: true });
    await mkdir(customRoot, { recursive: true });
    await mkdir(userRoot, { recursive: true });
    service = new SkillRegistryService();
  });

  afterEach(async () => {
    while (disposers.length) disposers.pop()!();
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - catalog priority is project over custom over user for the same name",
    async () => {
      const report = newReport();
      await writeSkill(projectRoot, "shared-skill", {
        description: "project shared",
        body: "PROJECT BODY",
      });
      await writeSkill(customRoot, "shared-skill", {
        description: "custom shared",
        body: "CUSTOM BODY",
      });
      await writeSkill(userRoot, "shared-skill", {
        description: "user shared",
        body: "USER BODY",
      });
      await writeSkill(customRoot, "custom-only", {
        description: "custom only",
        body: "CUSTOM ONLY BODY",
      });
      await writeSkill(userRoot, "user-only", {
        description: "user only",
        body: "USER ONLY BODY",
      });

      const provider = new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: false,
      });
      track(service.registerProvider(provider));

      const catalog = await service.catalog();
      const shared = findSkill(catalog, "shared-skill");
      const customOnly = findSkill(catalog, "custom-only");
      const userOnly = findSkill(catalog, "user-only");

      report.assertToBe(3, catalog.length, "catalog size");
      report.assertToBe("project", shared?.source, "shared skill source");
      report.assertToBe(
        "project shared",
        shared?.description,
        "shared skill description"
      );
      report.assertToBe("custom", customOnly?.source, "custom-only source");
      report.assertToBe("user", userOnly?.source, "user-only source");

      const loaded = await service.load("shared-skill");
      report.assertToBe("project", loaded.source, "loaded source");
      report.assertToContain(loaded.content, "PROJECT BODY", "loaded body");

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - invalid skill names, layers and providers are rejected",
    async () => {
      const report = newReport();
      const provider = new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: false,
      });
      track(service.registerProvider(provider));

      const badLoad = await captureRejection(service.load("Bad_Name"));
      const badSave = await captureRejection(
        service.save("Bad Name", "content", "user")
      );
      const badLayer = await captureRejection(
        service.save("good-name", "content", "bogus" as never)
      );
      const badProvider = await captureRejection(
        Promise.resolve().then(() =>
          service.registerProvider({ name: "broken" } as SkillProvider)
        )
      );

      report.assertToBe(true, badLoad instanceof SkillError, "bad load");
      report.assertToContain(
        (badLoad as Error).message,
        "expected kebab-case",
        "bad load message"
      );
      report.assertToBe(true, badSave instanceof SkillError, "bad save");
      report.assertToBe(true, badLayer instanceof SkillError, "bad layer");
      report.assertToContain(
        (badLayer as Error).message,
        "Unknown skill layer",
        "bad layer message"
      );
      report.assertToBe(
        true,
        badProvider instanceof SkillError,
        "bad provider"
      );
      report.assertToContain(
        (badProvider as Error).message,
        "must implement discover()",
        "bad provider message"
      );

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - disposing a provider removes its skills and is idempotent",
    async () => {
      const report = newReport();
      await writeSkill(projectRoot, "disposable-skill", {
        description: "goes away",
        body: "DISPOSABLE BODY",
      });
      const provider = new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: false,
      });
      const dispose = service.registerProvider(provider);

      const before = await service.catalog();
      report.assertToBe(1, before.length, "catalog before dispose");

      dispose();
      const after = await service.catalog();
      report.assertToBe(0, after.length, "catalog after dispose");

      dispose();
      const again = await service.catalog();
      report.assertToBe(0, again.length, "catalog after second dispose");

      const missing = await captureRejection(service.load("disposable-skill"));
      report.assertToBe(
        true,
        missing instanceof SkillError,
        "missing skill is SkillError"
      );
      report.assertToContain(
        (missing as Error).message,
        "SKILL_NOT_FOUND",
        "missing skill identity"
      );
      report.assertToBe(404, (missing as any).code, "missing skill code");

      await submitReport(reporter, report, { status: 200, data: { after } });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - save to the user layer makes a fresh skill visible in catalog and load",
    async () => {
      const report = newReport();
      const provider = new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: false,
      });
      track(service.registerProvider(provider));

      await service.save(
        "fresh-skill",
        "Fresh skill body paragraph\n\nmore detail",
        "user"
      );

      const catalog = await service.catalog();
      const saved = findSkill(catalog, "fresh-skill");
      report.assertToBe("user", saved?.source, "saved source");
      report.assertToBe(
        "Fresh skill body paragraph",
        saved?.description,
        "saved description"
      );

      const loaded = await service.load("fresh-skill");
      report.assertToContain(
        loaded.content,
        "Fresh skill body paragraph",
        "loaded body"
      );
      report.assertToBe("user", loaded.source, "loaded source");

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a real fs.watch reload reflects an added and edited SKILL.md without re-registering the provider",
    async () => {
      const report = newReport();
      const provider = new SkillFsProvider({
        projectRoots: [projectRoot],
        customRoots: [customRoot],
        userRoots: [userRoot],
        watch: true,
        debounceMs: 15,
      });
      track(service.registerProvider(provider));
      await sleep(80);

      const initial = await service.catalog();
      report.assertToBe(0, initial.length, "initial catalog");

      await writeSkill(projectRoot, "watched-skill", {
        description: "first version",
        body: "WATCH BODY ONE",
      });

      const added = await waitFor(
        () => service.catalog(),
        (catalog) =>
          catalog.some((skill) => skill.name === "watched-skill"),
        4000,
        30
      );
      const addedSkill = findSkill(added, "watched-skill");
      report.assertToBe("first version", addedSkill?.description, "added version");
      report.assertToBe("project", addedSkill?.source, "added source");

      await writeSkill(projectRoot, "watched-skill", {
        description: "second version",
        body: "WATCH BODY TWO",
      });

      const edited = await waitFor(
        () => service.catalog(),
        (catalog) =>
          findSkill(catalog, "watched-skill")?.description === "second version",
        4000,
        30
      );
      const editedSkill = findSkill(edited, "watched-skill");
      report.assertToBe(
        "second version",
        editedSkill?.description,
        "edited version"
      );

      const loaded = await service.load("watched-skill");
      report.assertToContain(loaded.content, "WATCH BODY TWO", "edited body");

      await submitReport(reporter, report, {
        status: 200,
        data: { edited },
      });
    }
  );
});
