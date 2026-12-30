import "reflect-metadata";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { OfficeConvertTool } from "../../../../plugins/office/src/backend/tools/office-convert.tool";
import { OfficeRecalculateTool } from "../../../../plugins/office/src/backend/tools/office-recalculate.tool";
import { OfficeRenderTool } from "../../../../plugins/office/src/backend/tools/office-render.tool";
import {
  createKitHarness,
  deferred,
  destroyKitHarness,
  fixtureBytes,
  fileResult,
  outputBytes,
  parseToolContent,
  pngOf,
  renderResult,
  RecordingRunner,
  OFFICE_FIXTURES_ROOT,
} from "./support";
import { describe, it, expect } from "vitest";

async function fileBytes(path: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(path));
}

describe("office tools (deterministic fake runner)", () => {
  it("office_render returns ok, saves each PNG, and reports the render metadata", async () => {
    const png = pngOf(64, 48);
    const runner = new RecordingRunner(() =>
      renderResult([{ png, width: 64, height: 48, page: 1 }], {
        dpi: 144,
        renderer: "libreoffice",
      })
    );
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
    });
    try {
      const tool = new OfficeRenderTool(harness.tools());
      const output = await tool.execute(
        { input: "sample.docx" },
        { sessionId: "render-session" }
      );

      expect(output.isError).toBeUndefined();
      const body = parseToolContent(output);
      expect(body.ok).toBe(true);
      const value = body.value;
      expect(value.operation).toBe("render");
      expect(value.renderer).toBe("libreoffice");
      expect(value.dpi).toBe(144);
      expect(value.pageCount).toBe(1);
      expect(value.images).toHaveLength(1);
      expect(existsSync(value.images[0].file)).toBe(true);
      const saved = await fileBytes(value.images[0].file);
      expect(Buffer.from(saved).equals(Buffer.from(png))).toBe(true);
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("office_convert returns ok for pdf and a second family-valid format, saving equal bytes", async () => {
    const runner = new RecordingRunner((request) =>
      fileResult(outputBytes(String(request.format)), String(request.format))
    );
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
    });
    try {
      const tool = new OfficeConvertTool(harness.tools());

      for (const format of ["pdf", "txt"] as const) {
        const output = await tool.execute(
          { input: "sample.docx", format },
          { sessionId: "convert-session" }
        );
        expect(output.isError).toBeUndefined();
        const body = parseToolContent(output);
        expect(body.ok).toBe(true);
        expect(body.value.operation).toBe("convert");
        expect(body.value.format).toBe(format);
        expect(existsSync(body.value.file)).toBe(true);
        const saved = await fileBytes(body.value.file);
        expect(
          Buffer.from(saved).equals(
            Buffer.from(outputBytes(format))
          )
        ).toBe(true);
      }
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("office_recalculate returns ok and a saved workbook for xlsx and ods", async () => {
    const runner = new RecordingRunner((request) =>
      fileResult(outputBytes(String(request.format)), String(request.format), 1)
    );
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
    });
    try {
      const tool = new OfficeRecalculateTool(harness.tools());

      for (const format of ["xlsx", "ods"] as const) {
        const output = await tool.execute(
          { input: "sample.xlsx", format },
          { sessionId: "recalc-session" }
        );
        expect(output.isError).toBeUndefined();
        const body = parseToolContent(output);
        expect(body.ok).toBe(true);
        expect(body.value.operation).toBe("recalculate");
        expect(body.value.format).toBe(format);
        expect(existsSync(body.value.file)).toBe(true);
        const saved = await fileBytes(body.value.file);
        expect(
          Buffer.from(saved).equals(
            Buffer.from(outputBytes(format))
          )
        ).toBe(true);
      }
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("office_recalculate refuses a non-spreadsheet input as invalid-request", async () => {
    const runner = new RecordingRunner(() => renderResult([]));
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
    });
    try {
      const tool = new OfficeRecalculateTool(harness.tools());
      const output = await tool.execute({
        input: "sample.docx",
        format: "xlsx",
      });

      expect(output.isError).toBe(true);
      const body = parseToolContent(output);
      expect(body.ok).toBe(false);
      expect(body.error.reason).toBe("invalid-request");
      expect(body.error.code).toBe(400);
      expect(body.error.name).toBe("OfficeValidationError");
      expect(runner.calls).toHaveLength(0);
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("a throwing runner maps to a failed structured envelope", async () => {
    const runner = new RecordingRunner(() => {
      throw new Error("engine exploded");
    });
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
    });
    try {
      const tool = new OfficeRenderTool(harness.tools());
      const output = await tool.execute({ input: "sample.docx" });

      expect(output.isError).toBe(true);
      const body = parseToolContent(output);
      expect(body.ok).toBe(false);
      expect(body.error.reason).toBe("failed");
      expect(body.error.code).toBe(500);
      expect(body.error.name).toBe("OfficeError");
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("a blocked runner maps to a busy structured envelope", async () => {
    const gate = deferred();
    const runner = new RecordingRunner(async () => {
      await gate.promise;
      return renderResult([{ png: pngOf(10, 10), width: 10, height: 10, page: 1 }]);
    });
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
      overrides: { maxConcurrent: 1, maxQueued: 1 },
    });
    try {
      const held = harness.kit.renderImages({
        extension: "pptx",
        bytes: await fixtureBytes("sample.pptx"),
      });
      const waiting = harness.kit.renderImages({
        extension: "xlsx",
        bytes: await fixtureBytes("sample.xlsx"),
      });

      const tool = new OfficeRenderTool(harness.tools());
      const output = await tool.execute(
        { input: "sample.docx" },
        { sessionId: "busy-session" }
      );

      expect(output.isError).toBe(true);
      const body = parseToolContent(output);
      expect(body.ok).toBe(false);
      expect(body.error.reason).toBe("busy");
      expect(body.error.code).toBe(429);

      gate.resolve();
      await Promise.all([held, waiting]);
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("a runner that exceeds the deadline maps to a timeout structured envelope", async () => {
    const runner = new RecordingRunner(
      () => new Promise(() => undefined)
    );
    const harness = await createKitHarness({
      runner,
      workspaceRoot: OFFICE_FIXTURES_ROOT,
      overrides: { timeoutMs: 20 },
    });
    try {
      const tool = new OfficeRenderTool(harness.tools());
      const output = await tool.execute({ input: "sample.docx" });

      expect(output.isError).toBe(true);
      const body = parseToolContent(output);
      expect(body.ok).toBe(false);
      expect(body.error.reason).toBe("timeout");
      expect(body.error.code).toBe(504);
      expect(body.error.name).toBe("OfficeTimeoutError");
    } finally {
      await destroyKitHarness(harness);
    }
  });
});
