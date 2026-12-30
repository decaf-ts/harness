import { ProcessManager } from "@decaf-ts/integrations";
import { SubprocessService } from "../../../src/backend/core/tools/SubprocessService";
import { Tool } from "../../../src/backend/core/tools/Tool";
import type { ToolExecutionContext, ToolOutput } from "../../../src/backend/core/tools/Tool";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

const SEAM_SCRIPT = [
  'process.stdout.write("seam-stdout-0123456789-ABCDEFGHIJ");',
  'process.stderr.write("seam-stderr");',
  "process.exitCode = 3;",
].join("\n");

const MAX_OUTPUT_BYTES = 24;

class SubprocessSeamTool extends Tool {
  override readonly name = "subprocess-seam";
  override readonly description = "Runs an argv through the SubprocessService seam";
  override readonly parameters = { type: "object", properties: {} };

  constructor(private readonly service: SubprocessService) {
    super();
  }

  override async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    return this.service.execute(
      [process.execPath, "-e", SEAM_SCRIPT],
      context,
      { maxOutputBytes: MAX_OUTPUT_BYTES }
    );
  }
}

describe("SubprocessService seam", () => {
  it("executes a tool end-to-end through spawn, bounded output and exit code", async () => {
    const manager = new ProcessManager();
    try {
      const service = new SubprocessService({ runner: manager });
      const tool = new SubprocessSeamTool(service);
      const context: ToolExecutionContext = {
        sessionId: "session-seam-123",
        workspaceRoot: process.cwd(),
        workingDirectory: process.cwd(),
      };

      const output = await tool.execute({}, context);

      expect(output.content).toContain(`$ ${process.execPath} -e`);
      expect(output.content).toContain("exit code: 3");
      expect(output.content).toContain("seam-stdout");
      expect(output.content).toContain("seam-stderr");
      expect(output.content).toContain(
        "stdout truncated by the bounded output ring"
      );

      expect(output.meta?.exitCode).toBe(3);
      expect(output.meta?.owner).toBe(context.sessionId);
      expect(output.meta?.stdoutTruncated).toBe(true);
      expect(output.meta?.stderrTruncated).toBe(false);
      expect(output.meta?.stdoutTotalBytes).toBeGreaterThan(MAX_OUTPUT_BYTES);
      expect(output.meta?.stderrTotalBytes).toBe(Buffer.byteLength("seam-stderr"));
    } finally {
      await manager.dispose();
    }
  });
});
