import "reflect-metadata";
import { readFile } from "node:fs/promises";
import { OfficeOutputTooLargeError } from "../../../../plugins/office/src/shared/errors";
import type { OfficeSandboxOutput } from "../../../../plugins/office/src/shared/contracts";
import {
  createKitHarness,
  destroyKitHarness,
  fixtureBytes,
  fileResult,
  outputBytes,
  pdfResult,
  pngOf,
  renderResult,
  RecordingRunner,
} from "./support";
import { describe, it, expect } from "vitest";

describe("office kit service (deterministic fake runner)", () => {
  it("renderImages returns exactly the runner's image count and bytes", async () => {
    const png = pngOf(48, 32);
    const runner = new RecordingRunner(() =>
      renderResult([{ png, width: 48, height: 32, page: 1 }], {
        dpi: 144,
        renderer: "libreoffice",
      })
    );
    const harness = await createKitHarness({ runner });
    try {
      const bytes = await fixtureBytes("sample.docx");
      const result = await harness.kit.renderImages({
        extension: "docx",
        bytes,
      });

      expect(result.images).toHaveLength(1);
      expect(Buffer.from(result.images[0].png).equals(Buffer.from(png))).toBe(
        true
      );
      expect(result.images[0].page).toBe(1);
      expect(result.pageCount).toBe(1);
      expect(result.dpi).toBe(144);
      expect(result.renderer).toBe("libreoffice");
      expect(runner.calls).toHaveLength(1);
      expect(runner.calls[0].operation).toBe("render");
      expect(runner.calls[0].extension).toBe("docx");
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("convert accepts a kind:pdf result", async () => {
    const pdf = outputBytes("pdf-kind");
    const runner = new RecordingRunner(() => pdfResult(pdf));
    const harness = await createKitHarness({ runner });
    try {
      const result = await harness.kit.convert({
        extension: "docx",
        bytes: await fixtureBytes("sample.docx"),
      });
      expect(Buffer.from(result.pdf).equals(Buffer.from(pdf))).toBe(true);
      expect(runner.calls[0].format).toBe("pdf");
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("convert accepts a kind:file result whose format is pdf", async () => {
    const pdf = outputBytes("pdf-file-kind");
    const runner = new RecordingRunner(() => fileResult(pdf, "pdf"));
    const harness = await createKitHarness({ runner });
    try {
      const result = await harness.kit.convert({
        extension: "pptx",
        bytes: await fixtureBytes("sample.pptx"),
      });
      expect(Buffer.from(result.pdf).equals(Buffer.from(pdf))).toBe(true);
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("recalculate saves the runner workbook bytes for the owner", async () => {
    const data = outputBytes("recalculated");
    const runner = new RecordingRunner((request) =>
      fileResult(data, String(request.format), 2)
    );
    const harness = await createKitHarness({ runner });
    try {
      const result = await harness.kit.recalculate({
        extension: "xlsx",
        bytes: await fixtureBytes("sample.xlsx"),
        format: "xlsx",
        owner: "unit-owner",
        name: "recalculated.xlsx",
      });
      expect(result.bytes).toBe(data.byteLength);
      expect(result.pageCount).toBe(2);
      expect(result.path).toBe(
        `${harness.outputRoot}/unit-owner/recalculated.xlsx`
      );
      const saved = new Uint8Array(await readFile(result.path));
      expect(Buffer.from(saved).equals(Buffer.from(data))).toBe(true);
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("rejects a render whose image count exceeds maxImages as output-too-large", async () => {
    const runner = new RecordingRunner((): OfficeSandboxOutput =>
      renderResult([
        { png: pngOf(10, 10), width: 10, height: 10, page: 1 },
        { png: pngOf(10, 10), width: 10, height: 10, page: 2 },
      ])
    );
    const harness = await createKitHarness({
      runner,
      overrides: { maxImages: 1 },
    });
    try {
      const failure = await harness.kit
        .renderImages({
          extension: "docx",
          bytes: await fixtureBytes("sample.docx"),
        })
        .catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(OfficeOutputTooLargeError);
      expect((failure as OfficeOutputTooLargeError).reason).toBe(
        "output-too-large"
      );
    } finally {
      await destroyKitHarness(harness);
    }
  });

  it("rejects a render whose image dimensions exceed the configured limit", async () => {
    const runner = new RecordingRunner(() =>
      renderResult([{ png: pngOf(10, 10), width: 900, height: 900, page: 1 }])
    );
    const harness = await createKitHarness({
      runner,
      overrides: { maxImageDimension: 512 },
    });
    try {
      const failure = await harness.kit
        .renderImages({
          extension: "docx",
          bytes: await fixtureBytes("sample.docx"),
        })
        .catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(OfficeOutputTooLargeError);
      expect((failure as OfficeOutputTooLargeError).reason).toBe(
        "output-too-large"
      );
    } finally {
      await destroyKitHarness(harness);
    }
  });
});
