/**
 * @module harness/tests/unit/core/studio/instructions-folder.test
 * @summary The instructions folder reads only SOUL.md and the named file inside it, in order, and cuts the text at the limit without splitting a pair of code units.
 */
import "reflect-metadata";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentProfileError } from "../../../../src/backend/core/studio/errors";
import {
  INSTRUCTIONS_MAX_CHARACTERS,
  composeInstructions,
  cutInstructionsText,
  readInstructionsFolder,
} from "../../../../src/backend/core/studio/instructionsFolder";
import { removeDir } from "../tools/support";

describe("the instructions folder", () => {
  let root: string;
  let folder: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-instructions-"));
    folder = join(root, "rules");
    await mkdir(folder, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(root);
  });

  async function rejection(promise: Promise<unknown>): Promise<unknown> {
    try {
      await promise;
    } catch (error: unknown) {
      return error;
    }
    throw new Error("expected the promise to reject, but it resolved");
  }

  it("reads the two files in their order and cuts the end", async () => {
    await writeFile(join(folder, "SOUL.md"), "Soul text\n", "utf8");
    await writeFile(join(folder, "AGENTS.md"), "Entry text\n", "utf8");
    await writeFile(join(folder, "RULES.md"), "Rules text\n", "utf8");
    await expect(readInstructionsFolder(folder)).resolves.toEqual({
      soul: "Soul text",
      entry: "Entry text",
    });
    await expect(readInstructionsFolder(folder, "RULES.md")).resolves.toEqual({
      soul: "Soul text",
      entry: "Rules text",
    });
    expect(
      composeInstructions("Soul text", "Form text", "Entry text")
    ).toBe("Soul text\n\nForm text\n\nEntry text");
    expect(composeInstructions(undefined, "Form text", undefined)).toBe(
      "Form text"
    );
    const long = composeInstructions(
      "s".repeat(30_000),
      "Form text",
      "e".repeat(30_000)
    );
    expect(long.length).toBe(INSTRUCTIONS_MAX_CHARACTERS);
    expect(long.startsWith("s".repeat(30_000))).toBe(true);
    expect(long.endsWith("e".repeat(19_987))).toBe(true);

    const pair = "a".repeat(49_999) + "😀";
    const cut = cutInstructionsText(pair, 50_000);
    expect(cut.length).toBe(49_999);
    expect(/[\uD800-\uDBFF]$/.test(cut)).toBe(false);
    expect(cutInstructionsText("short", 50_000)).toBe("short");
  });

  it("never reads out of the folder", async () => {
    const outside = join(root, "outside-secret.md");
    await writeFile(outside, "SECRET\n", "utf8");

    await writeFile(join(folder, "SOUL.md"), "Soul only\n", "utf8");
    const parent = await readInstructionsFolder(folder, "../outside-secret.md");
    expect(parent.soul).toBe("Soul only");
    expect(parent.entry).toBeUndefined();
    expect(JSON.stringify(parent)).not.toContain("SECRET");
    const absolute = await readInstructionsFolder(folder, outside);
    expect(absolute.entry).toBeUndefined();
    expect(JSON.stringify(absolute)).not.toContain("SECRET");

    const bare = join(root, "bare");
    await mkdir(bare, { recursive: true });
    const escape = await rejection(
      readInstructionsFolder(bare, "../outside-secret.md", "Worker")
    );
    expect(escape).toBeInstanceOf(AgentProfileError);
    expect((escape as Error).message).toContain(
      'The instructions folder of "Worker" has neither SOUL.md nor outside-secret.md'
    );
    expect((escape as Error).message).not.toContain(root);
    expect((escape as Error).message).not.toContain("SECRET");
    const absoluteEscape = await rejection(
      readInstructionsFolder(bare, outside, "Worker")
    );
    expect(absoluteEscape).toBeInstanceOf(AgentProfileError);
    expect((absoluteEscape as Error).message).toContain(
      'The instructions folder of "Worker" has neither SOUL.md nor outside-secret.md'
    );

    const linked = join(root, "linked");
    await mkdir(linked, { recursive: true });
    await symlink(outside, join(linked, "SOUL.md"));
    const link = await rejection(readInstructionsFolder(linked, undefined, "Worker"));
    expect(link).toBeInstanceOf(AgentProfileError);
    expect((link as Error).message).toContain(
      'The instructions folder of "Worker" has neither SOUL.md nor AGENTS.md'
    );

    const forbidden = await rejection(
      readInstructionsFolder("/etc", "hostname", "Worker")
    );
    expect(forbidden).toBeInstanceOf(AgentProfileError);
    expect((forbidden as Error).message).not.toContain("/etc");
    expect((forbidden as Error).message).toContain(
      "has neither SOUL.md nor hostname"
    );

    const missing = await rejection(
      readInstructionsFolder(join(root, "nope"), undefined, "Worker")
    );
    expect(missing).toBeInstanceOf(AgentProfileError);
    expect((missing as Error).message).not.toContain(root);
  });
});
