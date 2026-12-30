import "reflect-metadata";
import {
  MemoryNotFoundError,
  MemorySkillConfirmationError,
  MemorySkillEvolutionError,
  MemoryValidationError,
} from "../../../../plugins/memory/src/shared/errors";
import { MemorySkillLedgerService } from "../../../../plugins/memory/src/backend/services/MemorySkillLedgerService";
import { MemorySkillLifecycleService } from "../../../../plugins/memory/src/backend/services/MemorySkillLifecycleService";
import { MemorySkillProvider } from "../../../../plugins/memory/src/backend/skill/MemorySkillProvider";
import { bootMemoryUnit, type MemoryUnit } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const TARGET = "# target skill\n\ntarget body line";
const SOURCE_A = "# source a\n\nsource a body line";
const SOURCE_B = "# source b\n\nsource b body line";

function lifecycleFor(
  unit: MemoryUnit
): { lifecycle: MemorySkillLifecycleService; ledger: MemorySkillLedgerService } {
  const ledger = new MemorySkillLedgerService();
  const lifecycle = new MemorySkillLifecycleService();
  (lifecycle as unknown as { memory: MemoryUnit["memory"] }).memory = unit.memory;
  (lifecycle as unknown as { ledger: MemorySkillLedgerService }).ledger = ledger;
  return { lifecycle, ledger };
}

describe("MemorySkillLifecycleService rename", () => {
  let unit: MemoryUnit;
  let lifecycle: MemorySkillLifecycleService;
  let ledger: MemorySkillLedgerService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-rename");
    await unit.memory.saveSkill("old-name", TARGET, "project");
    ({ lifecycle, ledger } = lifecycleFor(unit));
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("previews, rejects stale or missing confirmation, then renames and aliases", async () => {
    const preview = await lifecycle.previewRename("old-name", "new-name");
    expect(preview).toMatchObject({
      from: "old-name",
      to: "new-name",
      layer: "project",
      revision: 1,
      requiresConfirmation: true,
    });
    expect(preview.token).toMatch(/\S+/);

    await expect(
      lifecycle.rename("old-name", "new-name", { token: "not-the-token" })
    ).rejects.toBeInstanceOf(MemorySkillConfirmationError);
    await expect(
      lifecycle.rename("old-name", "new-name", {})
    ).rejects.toBeInstanceOf(MemorySkillConfirmationError);

    const renamed = await lifecycle.rename("old-name", "new-name", {
      token: preview.token,
    });
    expect(renamed.name).toBe("new-name");
    expect(renamed.revision).toBe(2);

    const provider = new MemorySkillProvider(unit.memory);
    const names = (await provider.discover()).map((entry) => entry.name);
    expect(names).toContain("new-name");
    expect(names).not.toContain("old-name");
    await expect(provider.load("new-name")).resolves.toMatchObject({
      name: "new-name",
      content: TARGET,
    });

    expect(await lifecycle.aliases()).toEqual({ "old-name": "new-name" });

    const viaOldName = await lifecycle.snapshot("old-name");
    expect(viaOldName.name).toBe("new-name");
    expect(viaOldName.content).toBe(TARGET);
    const renameVersion = viaOldName.history.find(
      (version) => version.reason === "rename"
    );
    expect(renameVersion).toBeDefined();
    expect(renameVersion?.note).toBe("old-name");
    expect(renameVersion?.content).toBe(TARGET);
    expect(renameVersion?.revision).toBe(1);

    expect(await ledger.versions("new-name")).toEqual(viaOldName.history);
  });

  it("fails a stale token after the skill body changes", async () => {
    const stale = await lifecycle.previewRename("old-name", "new-name");
    await unit.memory.saveSkill("old-name", "# changed\n\nchanged body", "project");

    await expect(
      lifecycle.rename("old-name", "new-name", { token: stale.token })
    ).rejects.toBeInstanceOf(MemorySkillConfirmationError);
  });

  it("rejects renaming onto an existing name and onto itself", async () => {
    await unit.memory.saveSkill("other-name", SOURCE_A, "project");
    await expect(
      lifecycle.previewRename("old-name", "other-name")
    ).rejects.toBeInstanceOf(MemoryValidationError);
    await expect(
      lifecycle.previewRename("old-name", "old-name")
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });
});

describe("MemorySkillLifecycleService merge", () => {
  let unit: MemoryUnit;
  let lifecycle: MemorySkillLifecycleService;
  let ledger: MemorySkillLedgerService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-merge");
    await unit.memory.saveSkill("target-skill", TARGET, "project");
    await unit.memory.saveSkill("source-a", SOURCE_A, "project");
    await unit.memory.saveSkill("source-b", SOURCE_B, "project");
    ({ lifecycle, ledger } = lifecycleFor(unit));
    await ledger.recordVersion("source-a", SOURCE_A, 1, "original");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("previews, rejects a wrong token, then merges bodies, aliases and history", async () => {
    const preview = await lifecycle.previewMerge("target-skill", [
      "source-a",
      "source-b",
    ]);
    expect(preview).toMatchObject({
      target: "target-skill",
      sources: ["source-a", "source-b"],
      layer: "project",
      requiresConfirmation: true,
    });
    expect(preview.mergedContent).toContain("target body line");
    expect(preview.mergedContent).toContain("source a body line");
    expect(preview.mergedContent).toContain("source b body line");

    await expect(
      lifecycle.merge("target-skill", ["source-a", "source-b"], {
        token: "wrong",
      })
    ).rejects.toBeInstanceOf(MemorySkillConfirmationError);

    const merged = await lifecycle.merge(
      "target-skill",
      ["source-a", "source-b"],
      { token: preview.token }
    );
    expect(merged.record.name).toBe("target-skill");
    expect(merged.record.content).toContain("target body line");
    expect(merged.record.content).toContain("source a body line");
    expect(merged.record.content).toContain("source b body line");

    const projectSkills = (await unit.memory.skillEntries("project")).map(
      (entry) => entry.name
    );
    expect(projectSkills).toContain("target-skill");
    expect(projectSkills).not.toContain("source-a");
    expect(projectSkills).not.toContain("source-b");

    expect(await lifecycle.aliases()).toEqual({
      "source-a": "target-skill",
      "source-b": "target-skill",
    });

    const snapshot = await lifecycle.snapshot("target-skill");
    const reasons = snapshot.history.map((version) => version.reason);
    expect(reasons).toContain("merge");
    expect(reasons).toContain("original");
    const migrated = snapshot.history.find(
      (version) => version.note?.includes("migrated from source-a")
    );
    expect(migrated?.reason).toBe("original");
    expect(
      snapshot.history.some(
        (version) => version.note === "merged from source-b"
      )
    ).toBe(true);

    await expect(lifecycle.snapshot("source-a")).resolves.toMatchObject({
      name: "target-skill",
    });
  });

  it("deduplicates repeated source names", async () => {
    const preview = await lifecycle.previewMerge("target-skill", [
      "source-a",
      "source-a",
    ]);
    expect(preview.sources).toEqual(["source-a"]);
  });

  it("rejects an empty source list and a source that is also the target", async () => {
    await expect(
      lifecycle.previewMerge("target-skill", [])
    ).rejects.toBeInstanceOf(MemoryValidationError);
    await expect(
      lifecycle.previewMerge("target-skill", ["target-skill"])
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });

  it("rejects merging across the project and cross-session layers", async () => {
    await unit.memory.saveSkill("cross-skill", SOURCE_B, "cross-session");
    await expect(
      lifecycle.previewMerge("target-skill", ["cross-skill"])
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });
});

describe("MemorySkillLifecycleService lookup and validation", () => {
  let unit: MemoryUnit;
  let lifecycle: MemorySkillLifecycleService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-errors");
    await unit.memory.saveSkill("known-skill", TARGET, "project");
    ({ lifecycle } = lifecycleFor(unit));
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("catalogues skills from both persisted layers, sorted by name", async () => {
    await unit.memory.saveSkill("zzz-skill", SOURCE_A, "cross-session");
    await unit.memory.saveSkill("aaa-skill", SOURCE_B, "project");
    const catalog = await lifecycle.catalog();
    expect(catalog.map((entry) => entry.name)).toEqual([
      "aaa-skill",
      "known-skill",
      "zzz-skill",
    ]);
    const known = catalog.find((entry) => entry.name === "known-skill");
    expect(known).toMatchObject({
      layer: "project",
      revision: 1,
      description: "target body line",
    });
  });

  it("raises MemoryNotFoundError for an unknown skill", async () => {
    await expect(lifecycle.snapshot("missing-skill")).rejects.toBeInstanceOf(
      MemoryNotFoundError
    );
    await expect(
      lifecycle.previewRename("missing-skill", "new-name")
    ).rejects.toBeInstanceOf(MemoryNotFoundError);
    await expect(
      lifecycle.previewMerge("missing-skill", ["known-skill"])
    ).rejects.toBeInstanceOf(MemoryNotFoundError);
    await expect(
      lifecycle.previewMerge("known-skill", ["missing-skill"])
    ).rejects.toBeInstanceOf(MemoryNotFoundError);
  });

  it("raises MemoryValidationError for invalid skill names", async () => {
    await expect(
      lifecycle.snapshot("Not Kebab")
    ).rejects.toBeInstanceOf(MemoryValidationError);
    await expect(
      lifecycle.previewRename("Not Kebab", "new-name")
    ).rejects.toBeInstanceOf(MemoryValidationError);
    await expect(
      lifecycle.previewMerge("known-skill", ["Bad Name"])
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });
});

describe("MemorySkillLifecycleService evolution opt-out", () => {
  let unit: MemoryUnit;
  let lifecycle: MemorySkillLifecycleService;
  let previous: string | undefined;

  beforeEach(async () => {
    previous = process.env.MEMORY__SKILLS__EVOLUTION;
    process.env.MEMORY__SKILLS__EVOLUTION = "false";
    unit = await bootMemoryUnit("memory-skill-evolution-off");
    await unit.memory.saveSkill("alpha-skill", TARGET, "project");
    ({ lifecycle } = lifecycleFor(unit));
  });

  afterEach(async () => {
    if (previous === undefined) delete process.env.MEMORY__SKILLS__EVOLUTION;
    else process.env.MEMORY__SKILLS__EVOLUTION = previous;
    await unit.dispose();
  });

  it("blocks previewRename and previewMerge with a 403 MemorySkillEvolutionError", async () => {
    const renameError = await lifecycle
      .previewRename("alpha-skill", "beta-skill")
      .catch((error: unknown) => error);
    expect(renameError).toBeInstanceOf(MemorySkillEvolutionError);
    expect((renameError as MemorySkillEvolutionError).code).toBe(403);

    const mergeError = await lifecycle
      .previewMerge("alpha-skill", ["beta-skill"])
      .catch((error: unknown) => error);
    expect(mergeError).toBeInstanceOf(MemorySkillEvolutionError);
    expect((mergeError as MemorySkillEvolutionError).code).toBe(403);

    await expect(lifecycle.catalog()).resolves.toHaveLength(1);
  });
});
