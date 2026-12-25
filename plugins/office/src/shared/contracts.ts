/**
 * @module harness-office/shared/contracts
 * @summary Domain contracts shared by the office plugin's services, tools and
 * bundle. Everything here is data-only so the module can be imported by the
 * backend without pulling in Node APIs.
 */

/**
 * @description Binary Office and Office Open XML formats accepted by PDF
 * previews, image rendering and format conversion.
 * @typedef {"doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx"} OfficeExtension
 */
export type OfficeExtension = "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx";

/**
 * @description Office and OpenDocument inputs accepted by format conversion.
 */
export type OfficeDocumentExtension = OfficeExtension | "odt" | "ods" | "odp";

/**
 * @description Office, OpenDocument and PDF inputs accepted by image rendering.
 */
export type OfficeImageInputExtension = OfficeDocumentExtension | "pdf";

/**
 * @description Workbook inputs accepted by recalculation.
 */
export type OfficeWorkbookExtension = "xls" | "xlsx" | "ods";

/**
 * @description Format-conversion outputs; the engine accepts only the outputs
 * of the input's document family.
 */
export type OfficeConversionFormat =
  | "pdf"
  | "docx"
  | "odt"
  | "txt"
  | "xlsx"
  | "ods"
  | "csv"
  | "pptx"
  | "odp";

/**
 * @description Recalculated workbook outputs.
 */
export type OfficeRecalculationFormat = "xlsx" | "ods";

/**
 * @description Operation requested by one office tool call.
 */
export type OfficeOperation = "render" | "convert" | "recalculate";

/**
 * @description Image-rendering backend. `libreoffice` renders every image
 * input through the configured office engine; `poppler` renders PDF only.
 */
export type OfficeRenderer = "libreoffice" | "poppler";

/**
 * @description Document family selected by an input extension.
 */
export type OfficeFamily = "text" | "spreadsheet" | "presentation" | "pdf";

/**
 * @description Classified failure reasons the office services surface. The
 * lowercase values are stable wire values; tool failures map them to the
 * `OFFICE_*` codes.
 */
export type OfficeFailureReason =
  | "unavailable"
  | "busy"
  | "input-too-large"
  | "output-too-large"
  | "invalid-document"
  | "unsupported-format"
  | "invalid-request"
  | "invalid-output"
  | "timeout"
  | "cancelled"
  | "source-changed"
  | "sandbox-denied"
  | "failed";

/**
 * @description Bounded input handed to the sandbox runner. The caller reads
 * the source bytes first, so the runner never resolves workspace paths.
 * @interface OfficeSandboxInput
 */
export interface OfficeSandboxInput {
  /** Operation the runner must perform. */
  readonly operation: OfficeOperation;
  /** Input extension, already validated against the operation. */
  readonly extension: OfficeImageInputExtension;
  /** Bounded source bytes; the service enforces the configured input cap. */
  readonly bytes: Uint8Array;
  /** Target format for `convert` and `recalculate`. */
  readonly format?: OfficeConversionFormat | OfficeRecalculationFormat;
  /** Exact worksheet name for CSV conversion. */
  readonly sheet?: string;
  /** Distinct one-based pages or slides for rendering. */
  readonly pages?: readonly number[];
  /** A1 range inside `sheet` for rendering. */
  readonly range?: string;
  /** Raster resolution in DPI for rendering. */
  readonly dpi?: number;
  /** Explicit rendering backend. */
  readonly renderer?: OfficeRenderer;
  /** Caller cancellation; the runner must stop and settle promptly. */
  readonly signal?: AbortSignal;
}

/**
 * @description One rendered PNG and the document location it shows.
 * @interface OfficeSandboxImage
 */
export interface OfficeSandboxImage {
  /** Caller-owned PNG bytes. */
  readonly png: Uint8Array;
  /** Rendered width in pixels. */
  readonly width: number;
  /** Rendered height in pixels. */
  readonly height: number;
  /** One-based page or slide; absent for worksheet areas. */
  readonly page?: number;
  /** Worksheet name for worksheet areas. */
  readonly sheet?: string;
  /** A1 rectangle for worksheet areas. */
  readonly range?: string;
}

/**
 * @description Result of one sandboxed operation.
 * @typedef {object} OfficeSandboxOutput
 */
export type OfficeSandboxOutput =
  | {
      readonly kind: "pdf";
      readonly pdf: Uint8Array;
      readonly missingFonts: readonly string[];
    }
  | {
      readonly kind: "file";
      readonly data: Uint8Array;
      readonly format: string;
      readonly pageCount?: number;
      readonly missingFonts: readonly string[];
    }
  | {
      readonly kind: "images";
      readonly images: readonly OfficeSandboxImage[];
      readonly pageCount: number;
      readonly dpi: number;
      readonly missingFonts: readonly string[];
      readonly renderer: OfficeRenderer;
    };

/**
 * @description Pluggable sandbox that performs the actual document work.
 * @summary The default implementation runs an external office engine under the
 * OS process sandbox; tests and embedders may inject a deterministic runner.
 * @interface OfficeSandboxRunner
 */
export interface OfficeSandboxRunner {
  /**
   * @description Perform one operation inside the sandbox.
   * @param {OfficeSandboxInput} request - bounded input and operation options.
   * @returns {Promise<OfficeSandboxOutput>} the operation result.
   */
  run(request: OfficeSandboxInput): Promise<OfficeSandboxOutput>;
  /**
   * @description Release any runner-owned resources.
   * @returns {Promise<void> | void}
   */
  dispose?(): Promise<void> | void;
}

/**
 * @description Source bytes and identity resolved from the workspace.
 * @interface OfficeSource
 */
export interface OfficeSource {
  /** Canonical absolute path of the readable source. */
  readonly path: string;
  /** Workspace-relative path using `/` separators. */
  readonly relative: string;
  /** Input extension derived from the path. */
  readonly extension: OfficeImageInputExtension;
  /** Bounded source bytes. */
  readonly bytes: Uint8Array;
}

/**
 * @description One rendered image saved into the output store.
 * @interface OfficeRenderedImage
 */
export interface OfficeRenderedImage {
  /** Zero-based index in document order. */
  readonly index: number;
  /** Absolute path of the saved PNG. */
  readonly file: string;
  /** Saved PNG bytes. */
  readonly bytes: number;
  /** Rendered width in pixels. */
  readonly width: number;
  /** Rendered height in pixels. */
  readonly height: number;
  /** One-based page or slide; absent for worksheet areas. */
  readonly page?: number;
  /** Worksheet name for worksheet areas. */
  readonly sheet?: string;
  /** A1 rectangle for worksheet areas. */
  readonly range?: string;
}

/**
 * @description Canonical result of `office_render`.
 * @interface OfficeRenderValue
 */
export interface OfficeRenderValue {
  readonly operation: "render";
  /** Canonical absolute input path. */
  readonly path: string;
  /** Pages or slides of a document, or visible worksheets of a workbook. */
  readonly pageCount: number;
  /** Raster resolution used. */
  readonly dpi: number;
  /** Rendered images in document order. */
  readonly images: readonly OfficeRenderedImage[];
  /** Requested font families that were substituted. */
  readonly missingFonts: readonly string[];
  /** Backend that rendered the images. */
  readonly renderer: OfficeRenderer;
}

/**
 * @description Canonical result of `office_convert` and `office_recalculate`.
 * @interface OfficeFileValue
 */
export interface OfficeFileValue {
  readonly operation: "convert" | "recalculate";
  /** Canonical absolute input path. */
  readonly path: string;
  /** Absolute path of the saved output file. */
  readonly file: string;
  /** Output format. */
  readonly format: string;
  /** Complete output bytes. */
  readonly bytes: number;
  /** Page count the converter reports for the output, when available. */
  readonly pageCount?: number;
  /** Requested font families that were substituted. */
  readonly missingFonts: readonly string[];
}

/**
 * @description Bounds applied to one rendered-image set.
 * @interface OfficeImageLimits
 */
export interface OfficeImageLimits {
  /** Maximum number of returned images. */
  readonly maxImages: number;
  /** Maximum pixels of each image. */
  readonly maxImagePixels: number;
  /** Maximum width and height of each image. */
  readonly maxImageDimension: number;
  /** Maximum PNG bytes across all returned images. */
  readonly maxImageBytes: number;
}

/**
 * @description Minimal tool-registry surface consumed by the office bundle.
 * @interface OfficeToolRegistry
 */
export interface OfficeToolRegistry {
  /**
   * @description Register a tool and return its disposer.
   * @param {object} tool - the tool instance.
   * @param {...any} args - trailing contextual arguments.
   * @returns {function} the registration disposer.
   */
  register(tool: any, ...args: any[]): () => void;
  /**
   * @description Read the effective harness tool settings.
   * @param {...any} args - trailing contextual arguments.
   * @returns {{ workspaceRoot: string }} the settings, including the containment root.
   */
  settings(...args: any[]): { workspaceRoot: string };
}

/**
 * @description Harness bundle context slice consumed by the office bundle.
 * @interface OfficeBundleContext
 */
export interface OfficeBundleContext {
  /** Root decaf context used for service calls. */
  readonly context: any;
  /** Harness tool registry. */
  readonly tools: OfficeToolRegistry;
  /** Collect a reversible cleanup effect. */
  effect(disposer: () => void): void;
  /** Metadata of the installed plugin package. */
  readonly plugin: OfficeInstalledPlugin;
  /** Host command environment builders (capability services). */
  readonly commandEnvironment?: {
    readonly isolatedEnvironment: (
      overrides?: Record<string, string | undefined>,
      options?: Record<string, unknown>
    ) => Record<string, string | undefined>;
  };
}

/**
 * @description Metadata of the installed plugin package.
 * @interface OfficeInstalledPlugin
 */
export interface OfficeInstalledPlugin {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
}

/**
 * @description Manifest of a harness plugin bundle.
 * @interface OfficeHarnessBundle
 */
export interface OfficeHarnessBundle {
  readonly name: string;
  register(ctx: OfficeBundleContext): void | Promise<void>;
}
