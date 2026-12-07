/**
 * @module harness-office/backend/tools/office-render.tool
 * @summary `office_render` tool: render document pages, slides or worksheet
 * areas as images and save them in the office output store.
 */
import { basename, extname } from "node:path";
import type {
  OfficeRenderValue,
  OfficeRenderer,
  OfficeRenderedImage,
} from "../../shared/contracts";
import { OfficeValidationError } from "../../shared/errors";
import {
  checkParameterNames,
  checkRenderArguments,
  inputFamily,
} from "../../shared/formats";
import { OfficeToolBase, type OfficeToolOutput } from "./base";

const NAME = "office_render";

const DESCRIPTION =
  "Render document pages, slides, or worksheet areas as PNG images. Supports Word, Excel, PowerPoint, OpenDocument, and PDF input; the source is never modified. Requires an image-capable model to view the rendered files.";

const PARAMETERS = {
  type: "object",
  additionalProperties: false,
  properties: {
    input: {
      type: "string",
      description:
        "Path to doc, docx, odt, xls, xlsx, ods, ppt, pptx, odp, or pdf, inside the workspace; not modified.",
    },
    pages: {
      type: "array",
      items: { type: "integer" },
      description:
        "Distinct one-based pages or slides; omit for all. Spreadsheets use sheet and range instead.",
    },
    sheet: {
      type: "string",
      description: "Exact worksheet name; omit to render every visible sheet.",
    },
    range: {
      type: "string",
      description: "A1 range, such as A1:H40; requires sheet. Omit for the used area.",
    },
    dpi: {
      type: "integer",
      description: "Resolution from 24 to 600; defaults to the plugin default.",
    },
    renderer: {
      type: "string",
      enum: ["libreoffice", "poppler"],
      description:
        "Rendering backend; omit to use the first available for this file type. poppler renders pdf only.",
    },
  },
  required: ["input"],
} as const;

const DECLARED: Readonly<Record<string, readonly string[]>> = {
  office_render: ["input", "pages", "sheet", "range", "dpi", "renderer"],
  office_convert: ["input", "format", "sheet"],
  office_recalculate: ["input", "format"],
};

interface RenderArgs {
  input: string;
  pages?: number[];
  sheet?: string;
  range?: string;
  dpi?: number;
  renderer?: OfficeRenderer;
}

function normalize(args: Record<string, any>): RenderArgs {
  const input = args.input;
  if (typeof input !== "string" || input.trim() === "") {
    throw new OfficeValidationError("office_render requires an input path");
  }
  const pages = args.pages;
  if (
    pages !== undefined &&
    (!Array.isArray(pages) || pages.some((page: unknown) => typeof page !== "number"))
  ) {
    throw new OfficeValidationError("pages must be an array of page numbers");
  }
  const sheet = args.sheet;
  if (sheet !== undefined && typeof sheet !== "string") {
    throw new OfficeValidationError("sheet must be a worksheet name");
  }
  const range = args.range;
  if (range !== undefined && typeof range !== "string") {
    throw new OfficeValidationError("range must be an A1 range string");
  }
  const dpi = args.dpi;
  if (dpi !== undefined && typeof dpi !== "number") {
    throw new OfficeValidationError("dpi must be an integer");
  }
  const renderer = args.renderer;
  if (
    renderer !== undefined &&
    renderer !== "libreoffice" &&
    renderer !== "poppler"
  ) {
    throw new OfficeValidationError(
      "renderer must be libreoffice or poppler"
    );
  }
  return {
    input,
    ...(pages === undefined ? {} : { pages: pages as number[] }),
    ...(sheet === undefined ? {} : { sheet }),
    ...(range === undefined ? {} : { range }),
    ...(dpi === undefined ? {} : { dpi }),
    ...(renderer === undefined ? {} : { renderer }),
  };
}

function stemOf(path: string): string {
  const name = basename(path);
  const extension = extname(name);
  const stem = extension.length > 0 ? name.slice(0, -extension.length) : name;
  return stem.length > 0 ? stem : "document";
}

/**
 * @description Model-facing `office_render` tool.
 * @class OfficeRenderTool
 * @extends OfficeToolBase
 */
export class OfficeRenderTool extends OfficeToolBase {
  readonly name = NAME;
  readonly description = DESCRIPTION;
  readonly parameters = PARAMETERS;

  /**
   * @description Render the requested pages and save them.
   * @param {Record<string, any>} args - decoded tool arguments.
   * @param {object} [execution] - per-call context.
   * @returns {Promise<OfficeToolOutput>} the structured render result.
   */
  async execute(
    args: Record<string, any>,
    execution?: {
      sessionId?: string;
      workspaceRoot?: string;
      workingDirectory?: string;
      signal?: AbortSignal;
    }
  ): Promise<OfficeToolOutput> {
    try {
      checkParameterNames(NAME, args, DECLARED);
      const normalized = normalize(args);
      const family = inputFamily("render", normalized.input);
      checkRenderArguments(normalized, family);
      const workspace = this.workspaceFor(execution);
      const source = await workspace.read(
        normalized.input,
        this.deps.maxInputBytes,
        execution?.signal
      );
      const result = await this.deps.kit.renderImages({
        extension: source.extension,
        bytes: source.bytes,
        ...(normalized.pages === undefined ? {} : { pages: normalized.pages }),
        ...(normalized.sheet === undefined ? {} : { sheet: normalized.sheet }),
        ...(normalized.range === undefined ? {} : { range: normalized.range }),
        ...(normalized.dpi === undefined ? {} : { dpi: normalized.dpi }),
        ...(normalized.renderer === undefined
          ? {}
          : { renderer: normalized.renderer }),
        signal: execution?.signal,
      });
      const owner = this.ownerFor(execution);
      const stem = stemOf(source.path);
      const images: OfficeRenderedImage[] = [];
      for (const [index, image] of result.images.entries()) {
        const saved = await this.deps.outputStore.save(
          owner,
          `${stem}-${index + 1}.png`,
          image.png
        );
        images.push({
          index,
          file: saved.path,
          bytes: saved.bytes,
          width: image.width,
          height: image.height,
          ...(image.page === undefined ? {} : { page: image.page }),
          ...(image.sheet === undefined ? {} : { sheet: image.sheet }),
          ...(image.range === undefined ? {} : { range: image.range }),
        });
      }
      const value: OfficeRenderValue = {
        operation: "render",
        path: source.path,
        pageCount: result.pageCount,
        dpi: result.dpi,
        images,
        missingFonts: result.missingFonts,
        renderer: result.renderer,
      };
      return this.ok(value);
    } catch (error: unknown) {
      return this.fail(error, "render", typeof args?.input === "string" ? args.input : undefined);
    }
  }
}
