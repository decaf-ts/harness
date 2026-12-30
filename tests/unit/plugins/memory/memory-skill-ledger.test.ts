import "reflect-metadata";
import {
  MemoryValidationError,
} from "../../../../plugins/memory/src/shared/errors";
import { MemorySkillLedgerService } from "../../../../plugins/memory/src/backend/services/MemorySkillLedgerService";
import { bootMemoryUnit, type MemoryUnit } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("MemorySkillLedgerService alias ledger", () => {
  let unit: MemoryUnit;
  let ledger: MemorySkillLedgerService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-ledger-alias");
    ledger = new MemorySkillLedgerService();
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("resolves an alias chain to the current name", async () => {
    await ledger.recordAlias("a-skill", "b-skill");
    await ledger.recordAlias("b-skill", "c-skill");

    expect(await ledger.resolveAlias("a-skill")).toBe("c-skill");
    expect(await ledger.resolveAlias("b-skill")).toBe("c-skill");
    expect(await ledger.resolveAlias("c-skill")).toBe("c-skill");
    expect(await ledger.aliases()).toEqual({
      "a-skill": "b-skill",
      "b-skill": "c-skill",
    });
  });

  it("fails closed on an alias cycle", async () => {
    await ledger.recordAlias("x-skill", "y-skill");
    await ledger.recordAlias("y-skill", "x-skill");
    await expect(ledger.resolveAlias("x-skill")).rejects.toBeInstanceOf(
      MemoryValidationError
    );
  });

  it("is idempotent and preserves the original creation time", async () => {
    await ledger.recordAlias("old-skill", "new-skill");
    const [first] = await ledger.listAliases();
    await ledger.recordAlias("old-skill", "newer-skill");
    const [second] = await ledger.listAliases();

    expect(second).toMatchObject({
      alias: "old-skill",
      name: "newer-skill",
      createdAt: first.createdAt,
    });
  });

  it("clears an alias and makes previously-chained names stop resolving", async () => {
    await ledger.recordAlias("a-skill", "b-skill");
    await ledger.recordAlias("b-skill", "c-skill");
    await ledger.clearAlias("b-skill");

    expect(await ledger.resolveAlias("a-skill")).toBe("b-skill");
    await ledger.clearAlias("missing-alias");
    expect(await ledger.aliases()).toEqual({ "a-skill": "b-skill" });
  });

  it("rejects an invalid alias name", async () => {
    await expect(
      ledger.recordAlias("Bad Name", "ok-name")
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });
});

describe("MemorySkillLedgerService version ledger", () => {
  let unit: MemoryUnit;
  let ledger: MemorySkillLedgerService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("memory-skill-ledger-versions");
    ledger = new MemorySkillLedgerService();
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("records versions and returns them oldest first", async () => {
    await ledger.recordVersion("skill-a", "# v1", 1, "original");
    await ledger.recordVersion("skill-a", "# v2", 2, "edit", "second body");
    const versions = await ledger.versions("skill-a");

    expect(versions).toHaveLength(2);
    expect(versions.map((version) => version.revision)).toEqual([1, 2]);
    expect(versions.map((version) => version.reason)).toEqual([
      "original",
      "edit",
    ]);
    expect(versions[1].note).toBe("second body");
    for (let index = 1; index < versions.length; index += 1) {
      expect(versions[index].createdAt).toBeGreaterThanOrEqual(
        versions[index - 1].createdAt
      );
    }
  });

  it("migrates every version row to the survivor with a former-name note", async () => {
    await ledger.recordVersion("source-skill", "# source", 1, "original");
    await ledger.recordVersion("source-skill", "# source two", 2, "edit");
    await ledger.recordVersion("target-skill", "# target", 1, "original");

    const moved = await ledger.migrateVersions("source-skill", "target-skill");
    expect(moved).toBe(2);

    expect(await ledger.versions("source-skill")).toEqual([]);
    const targetVersions = await ledger.versions("target-skill");
    expect(targetVersions).toHaveLength(3);
    expect(
      targetVersions.filter((version) =>
        String(version.note ?? "").startsWith("migrated from source-skill")
      )
    ).toHaveLength(2);
    expect(
      targetVersions
        .filter((version) => version.revision === 2)
        .map((version) => version.skillName)
    ).toEqual(["target-skill"]);

    expect(await ledger.migrateVersions("target-skill", "target-skill")).toBe(0);
  });

  it("rejects non-string version content", async () => {
    await expect(
      ledger.recordVersion(
        "skill-a",
        undefined as unknown as string,
        1,
        "original"
      )
    ).rejects.toBeInstanceOf(MemoryValidationError);
  });

  it("computes stable fingerprints over the same state", async () => {
    const state = ["one", 2, { three: true }];
    expect(ledger.fingerprint(state)).toBe(ledger.fingerprint(state));
    expect(ledger.fingerprint(state)).not.toBe(
      ledger.fingerprint(["one", 2, { three: false }])
    );
  });
});
