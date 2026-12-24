import "reflect-metadata";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { officeBundle } from "../../../../plugins/office/src/backend/bundle";
import { ProcessOfficeSandboxRunner } from "../../../../plugins/office/src/backend/services/OfficeSandbox";
import type { OfficeBundleContext } from "../../../../plugins/office/src/shared/contracts";
import { removeDir } from "../../core/tools/support";
import { describe, it, expect, vi } from "vitest";

interface Registration {
  name: string;
  tool: unknown;
}

function fakeContext(workspaceRoot: string): {
  ctx: OfficeBundleContext;
  registrations: Registration[];
  disposers: Array<() => void>;
} {
  const registrations: Registration[] = [];
  const disposers: Array<() => void> = [];
  const ctx = {
    context: {},
    plugin: {
      name: "@decaf-ts/harness-office",
      version: "0.1.0",
      directory: join(process.cwd(), "plugins/office"),
    },
    tools: {
      register(tool: { name: string }): () => void {
        registrations.push({ name: tool.name, tool });
        return () => {
          const index = registrations.findIndex(
            (entry) => entry.tool === tool
          );
          if (index >= 0) registrations.splice(index, 1);
        };
      },
      settings(): { workspaceRoot: string } {
        return { workspaceRoot };
      },
    },
    effect(disposer: () => void): void {
      disposers.push(disposer);
    },
  };
  return {
    ctx: ctx as unknown as OfficeBundleContext,
    registrations,
    disposers,
  };
}

describe("office bundle registration", () => {
  it("registers exactly the three office tools without an engine probe and unwinds them", async () => {
    const workspaceRoot = await mkdtemp(join(tmpdir(), "office-unit-bundle-"));
    const runSpy = vi.spyOn(ProcessOfficeSandboxRunner.prototype, "run");
    try {
      const { ctx, registrations, disposers } = fakeContext(workspaceRoot);

      await officeBundle.register(ctx);

      expect(officeBundle.name).toBe("office");
      expect(runSpy).not.toHaveBeenCalled();
      expect(registrations.map((entry) => entry.name).sort()).toEqual([
        "office_convert",
        "office_recalculate",
        "office_render",
      ]);

      for (const disposer of [...disposers].reverse()) disposer();
      expect(registrations).toHaveLength(0);
    } finally {
      runSpy.mockRestore();
      await removeDir(workspaceRoot);
    }
  });
});
