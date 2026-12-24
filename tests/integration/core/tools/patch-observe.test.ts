import "reflect-metadata";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { ObservationPolicy } from "../../../../src/backend/core/tools/ObservationPolicy";
import {
  PatchTool,
  describePatchTargets,
} from "../../../../src/backend/core/tools/builtin/patch.tool";
import {
  applyPatchFile,
  parsePatch,
} from "@decaf-ts/integrations";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function structured(lines: string[]): string {
  return [...lines, ""].join("\n");
}

describe("PatchTool + ObservationPolicy patch/observe loop", () => {
  let workspaceRoot: string;
  let policy: ObservationPolicy;
  let tool: PatchTool;
  let context: ToolExecutionContext;
  const sessionId = "session-patch-observe";

  const engine = {
    parse: (patch: string) => parsePatch(patch),
    apply: (
      root: string,
      patch: string,
      options?: { maxBytes?: number; signal?: AbortSignal }
    ) => applyPatchFile(root, patch, options),
  };

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-patch-observe-"));
    await writeFile(
      join(workspaceRoot, "app.txt"),
      "first\nsecond\nthird\n",
      "utf8"
    );
    await writeFile(join(workspaceRoot, "other.txt"), "other\n", "utf8");
    policy = new ObservationPolicy({
      workspaceRoot,
      patchTargetResolver: describePatchTargets,
    });
    tool = new PatchTool({
      workspaceRoot,
      engine,
      observationPolicy: policy,
    });
    context = {
      sessionId,
      workspaceRoot,
      workingDirectory: workspaceRoot,
    };
  });

  afterEach(async () => {
    if (workspaceRoot) await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("enforces observe-then-update, refuses unread/stale edits, and allows add", async () => {
    // a. read then update succeeds and changes the content
    await policy.observe(sessionId, "app.txt");
    const updated = await tool.execute(
      {
        input: structured([
          "*** Begin Patch",
          "*** Update File: app.txt",
          "@@",
          "-second",
          "+second changed",
          "*** End Patch",
        ]),
      },
      context
    );
    expect(updated.isError ?? false).toBe(false);
    expect(updated.meta?.files).toHaveLength(1);
    expect(updated.meta?.files[0].kind).toBe("update");
    expect(await readFile(join(workspaceRoot, "app.txt"), "utf8")).toBe(
      "first\nsecond changed\nthird\n"
    );

    // b. update of a never-read file is refused before applying
    const unread = await tool.execute(
      {
        input: structured([
          "*** Begin Patch",
          "*** Update File: other.txt",
          "@@",
          "-other",
          "+other changed",
          "*** End Patch",
        ]),
      },
      context
    );
    expect(unread.isError).toBe(true);
    expect(unread.error?.code).toBe("FS_NOT_OBSERVED");
    expect(await readFile(join(workspaceRoot, "other.txt"), "utf8")).toBe(
      "other\n"
    );

    // c. external change after observe is refused as stale
    await policy.observe(sessionId, "app.txt");
    await writeFile(
      join(workspaceRoot, "app.txt"),
      "first\nEXTERNAL\nthird\n",
      "utf8"
    );
    const stale = await tool.execute(
      {
        input: structured([
          "*** Begin Patch",
          "*** Update File: app.txt",
          "@@",
          "-second changed",
          "+second twice",
          "*** End Patch",
        ]),
      },
      context
    );
    expect(stale.isError).toBe(true);
    expect(stale.error?.code).toBe("FS_STALE_VERSION");
    expect(await readFile(join(workspaceRoot, "app.txt"), "utf8")).toBe(
      "first\nEXTERNAL\nthird\n"
    );

    // d. adding a brand-new file needs no prior read
    const added = await tool.execute(
      {
        input: structured([
          "*** Begin Patch",
          "*** Add File: fresh/new.txt",
          "+brand",
          "+new",
          "*** End Patch",
        ]),
      },
      context
    );
    expect(added.isError ?? false).toBe(false);
    expect(added.meta?.files).toHaveLength(1);
    expect(added.meta?.files[0].kind).toBe("add");
    expect(await readFile(join(workspaceRoot, "fresh/new.txt"), "utf8")).toBe(
      "brand\nnew\n"
    );
  });
});
