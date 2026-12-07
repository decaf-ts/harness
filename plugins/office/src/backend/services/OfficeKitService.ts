/**
 * @module harness-office/backend/services/OfficeKitService
 * @summary Admission-controlled office conversion service.
 * @description Owns the bounded queue, content cache, output store and
 * sandbox runner behind the three office tools. Inputs are already-read bytes,
 * so the service never resolves a workspace path; it only enforces byte,
 * concurrency, image and cache budgets before and after the sandbox runs.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  OfficeConversionFormat,
  OfficeFailureReason,
  OfficeImageInputExtension,
  OfficeRecalculationFormat,
  OfficeRenderer,
  OfficeSandboxInput,
  OfficeSandboxOutput,
  OfficeSandboxRunner,
  OfficeWorkbookExtension,
} from "../../shared/contracts";
import {
  OfficeBusyError,
  OfficeCancelledError,
  OfficeDisabledError,
  OfficeError,
  OfficeInputTooLargeError,
  OfficeOutputTooLargeError,
  OfficeTimeoutError,
  OfficeValidationError,
  asOfficeError,
} from "../../shared/errors";
import { OfficeOutputStore, type OfficeSavedFile } from "./OfficeOutputStore";

/**
 * @description One rendered image returned by the service.
 * @interface OfficeImageResult
 */
export interface OfficeImageResult {
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly page?: number;
  readonly sheet?: string;
  readonly range?: string;
}

/**
 * @description Successful image rendering.
 * @interface OfficeRenderResult
 */
export interface OfficeRenderResult {
  readonly images: readonly OfficeImageResult[];
  readonly pageCount: number;
  readonly dpi: number;
  readonly missingFonts: readonly string[];
  readonly renderer: OfficeRenderer;
}

/**
 * @description Successful PDF conversion.
 * @interface OfficeConvertResult
 */
export interface OfficeConvertResult {
  readonly pdf: Uint8Array;
  readonly missingFonts: readonly string[];
}

/**
 * @description A converted or recalculated file saved in the output store.
 * @interface OfficeFileResult
 */
export interface OfficeFileResult extends OfficeSavedFile {
  readonly pageCount?: number;
  readonly missingFonts: readonly string[];
}

/**
 * @description Dependencies and limits for {@link OfficeKitService}.
 * @interface OfficeKitServiceDeps
 */
export interface OfficeKitServiceDeps {
  readonly runner: OfficeSandboxRunner;
  readonly outputStore: OfficeOutputStore;
  readonly maxInputBytes: number;
  readonly maxOutputBytes: number;
  readonly maxConcurrent: number;
  readonly maxQueued: number;
  readonly timeoutMs: number;
  readonly maxImages: number;
  readonly maxImagePixels: number;
  readonly maxImageDimension: number;
  readonly maxImageBytes: number;
  readonly defaultDpi: number;
  readonly cacheEntries?: number;
  readonly cacheBytes?: number;
}

/** Render request accepted by {@link OfficeKitService.renderImages}. */
export interface OfficeRenderRequest {
  readonly extension: OfficeImageInputExtension;
  readonly bytes: Uint8Array;
  readonly pages?: readonly number[];
  readonly sheet?: string;
  readonly range?: string;
  readonly dpi?: number;
  readonly renderer?: OfficeRenderer;
  readonly signal?: AbortSignal;
}

/** PDF conversion request accepted by {@link OfficeKitService.convert}. */
export interface OfficeConvertRequest {
  readonly extension: OfficeImageInputExtension;
  readonly bytes: Uint8Array;
  readonly signal?: AbortSignal;
}

/** File-producing request accepted by {@link OfficeKitService.convertTo}. */
export interface OfficeConvertToRequest extends OfficeConvertRequest {
  readonly format: OfficeConversionFormat;
  readonly sheet?: string;
  readonly owner: string;
  readonly name: string;
}

/** Recalculation request accepted by {@link OfficeKitService.recalculate}. */
export interface OfficeRecalculateRequest {
  readonly extension: OfficeWorkbookExtension;
  readonly bytes: Uint8Array;
  readonly format: OfficeRecalculationFormat;
  readonly owner: string;
  readonly name: string;
  readonly signal?: AbortSignal;
}

interface CacheEntry {
  readonly output: OfficeSandboxOutput;
  readonly bytes: number;
}

interface Waiter {
  resolve(): void;
  reject(error: unknown): void;
  signal?: AbortSignal;
  onAbort?: () => void;
}

/**
 * @description Bounded FIFO admission queue with cancellation.
 * @class OfficeQueue
 */
class OfficeQueue {
  private active = 0;
  private readonly waiters: Waiter[] = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueued: number
  ) {}

  async acquire(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new OfficeCancelledError();
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }
    if (this.waiters.length >= this.maxQueued) {
      throw new OfficeBusyError(
        `the office queue is full (${this.maxQueued} waiting); retry after other document operations finish`
      );
    }
    await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject };
      if (signal) {
        waiter.signal = signal;
        waiter.onAbort = () => {
          const index = this.waiters.indexOf(waiter);
          if (index >= 0) this.waiters.splice(index, 1);
          reject(new OfficeCancelledError());
        };
        signal.addEventListener("abort", waiter.onAbort, { once: true });
      }
      this.waiters.push(waiter);
    });
  }

  release(): void {
    const next = this.waiters.shift();
    if (!next) {
      this.active = Math.max(0, this.active - 1);
      return;
    }
    if (next.onAbort && next.signal) {
      next.signal.removeEventListener("abort", next.onAbort);
    }
    next.resolve();
  }
}

function digestOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new OfficeCancelledError());
      return;
    }
    const timer = setTimeout(() => {
      reject(new OfficeTimeoutError(`the office operation exceeded ${timeoutMs}ms`));
    }, timeoutMs);
    timer.unref?.();
    const cleanup = (): void => {
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    };
    const onAbort = (): void => {
      cleanup();
      reject(new OfficeCancelledError());
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      }
    );
  });
}

function cloneOutput(output: OfficeSandboxOutput): OfficeSandboxOutput {
  switch (output.kind) {
    case "pdf":
      return {
        kind: "pdf",
        pdf: new Uint8Array(output.pdf),
        missingFonts: [...output.missingFonts],
      };
    case "file":
      return {
        kind: "file",
        data: new Uint8Array(output.data),
        format: output.format,
        ...(output.pageCount === undefined ? {} : { pageCount: output.pageCount }),
        missingFonts: [...output.missingFonts],
      };
    case "images":
      return {
        kind: "images",
        images: output.images.map((image) => ({
          png: new Uint8Array(image.png),
          width: image.width,
          height: image.height,
          ...(image.page === undefined ? {} : { page: image.page }),
          ...(image.sheet === undefined ? {} : { sheet: image.sheet }),
          ...(image.range === undefined ? {} : { range: image.range }),
        })),
        pageCount: output.pageCount,
        dpi: output.dpi,
        missingFonts: [...output.missingFonts],
        renderer: output.renderer,
      };
  }
}

function positive(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new OfficeValidationError(`office ${name} must be a positive number`);
  }
  return value;
}

function positiveInteger(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new OfficeValidationError(`office ${name} must be a positive integer`);
  }
  return value;
}

/**
 * @description Admission-controlled office conversion service registered as
 * `harness-office-kit`.
 * @class OfficeKitService
 * @extends Service
 */
@service("harness-office-kit")
export class OfficeKitService extends Service {
  private deps?: OfficeKitServiceDeps;
  private queue?: OfficeQueue;
  private readonly cache = new Map<string, CacheEntry>();
  private cacheBytes = 0;
  private disposed = false;

  constructor() {
    super();
  }

  /**
   * @description Configure the service with its runner, store and limits.
   * @param {OfficeKitServiceDeps} deps - runner, store and budgets.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @returns {function} disposer that releases the runner and cache.
   * @throws {OfficeValidationError} when a dependency or budget is invalid.
   */
  initialize(
    deps: OfficeKitServiceDeps,
    ...args: MaybeContextualArg<any>
  ): () => void {
    void args;
    if (!deps || typeof deps !== "object") {
      throw new OfficeValidationError("office kit dependencies are required");
    }
    if (!deps.runner || typeof deps.runner.run !== "function") {
      throw new OfficeValidationError("office kit requires a sandbox runner");
    }
    if (!(deps.outputStore instanceof OfficeOutputStore)) {
      throw new OfficeValidationError("office kit requires an output store");
    }
    positive(deps.maxInputBytes, "maxInputBytes");
    positive(deps.maxOutputBytes, "maxOutputBytes");
    positiveInteger(deps.maxConcurrent, "maxConcurrent");
    positiveInteger(deps.maxQueued, "maxQueued");
    positive(deps.timeoutMs, "timeoutMs");
    positiveInteger(deps.maxImages, "maxImages");
    positiveInteger(deps.maxImagePixels, "maxImagePixels");
    positiveInteger(deps.maxImageDimension, "maxImageDimension");
    positive(deps.maxImageBytes, "maxImageBytes");
    positiveInteger(deps.defaultDpi, "defaultDpi");
    this.disposed = false;
    this.deps = deps;
    this.queue = new OfficeQueue(deps.maxConcurrent, deps.maxQueued);
    return () => {
      void this.dispose();
    };
  }

  /**
   * @description Release the runner and clear the cache.
   * @returns {Promise<void>}
   */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.cache.clear();
    this.cacheBytes = 0;
    await this.deps?.runner.dispose?.();
    this.deps = undefined;
    this.queue = undefined;
  }

  /**
   * @description Render selected pages, slides or worksheet areas as PNGs.
   * @param {OfficeRenderRequest} request - source bytes and selection.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @returns {Promise<OfficeRenderResult>} images in document order.
   * @throws {OfficeError} classified validation, queue, timeout or output failure.
   */
  async renderImages(
    request: OfficeRenderRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<OfficeRenderResult> {
    const deps = this.requireReady();
    const { log } = (await this.logCtx(args, "renderImages", true)).for(
      this.renderImages
    );
    this.assertInput(request.bytes, deps);
    const dpi = request.dpi ?? deps.defaultDpi;
    const key = this.cacheKey("render", request.bytes, {
      extension: request.extension,
      pages: request.pages,
      sheet: request.sheet,
      range: request.range,
      dpi,
      renderer: request.renderer,
    });
    const cached = this.cached(key);
    if (cached && cached.kind === "images") {
      log.debug("office render served from cache");
      return this.toRenderResult(cached);
    }
    const output = await this.run({
      operation: "render",
      extension: request.extension,
      bytes: request.bytes,
      pages: request.pages,
      sheet: request.sheet,
      range: request.range,
      dpi,
      renderer: request.renderer,
      signal: request.signal,
    });
    if (output.kind !== "images") {
      throw new OfficeError(
        `the office engine returned ${output.kind}, expected images`,
        "invalid-output"
      );
    }
    this.assertImages(output.images, deps);
    this.remember(key, output);
    return this.toRenderResult(output);
  }

  /**
   * @description Convert one document to PDF bytes.
   * @param {OfficeConvertRequest} request - source bytes.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @returns {Promise<OfficeConvertResult>} complete PDF and substituted fonts.
   */
  async convert(
    request: OfficeConvertRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<OfficeConvertResult> {
    const deps = this.requireReady();
    void args;
    this.assertInput(request.bytes, deps);
    const key = this.cacheKey("convert", request.bytes, {
      extension: request.extension,
    });
    const cached = this.cached(key);
    if (cached && cached.kind === "pdf") {
      return { pdf: new Uint8Array(cached.pdf), missingFonts: [...cached.missingFonts] };
    }
    const output = await this.run({
      operation: "convert",
      extension: request.extension,
      bytes: request.bytes,
      format: "pdf",
      signal: request.signal,
    });
    const pdf =
      output.kind === "pdf"
        ? output.pdf
        : output.kind === "file" && output.format === "pdf"
          ? output.data
          : undefined;
    if (!pdf) {
      throw new OfficeError(
        `the office engine returned ${output.kind}, expected a pdf`,
        "invalid-output"
      );
    }
    const normalized: OfficeSandboxOutput = {
      kind: "pdf",
      pdf: new Uint8Array(pdf),
      missingFonts: [...output.missingFonts],
    };
    this.remember(key, normalized);
    return {
      pdf: new Uint8Array(normalized.pdf),
      missingFonts: [...normalized.missingFonts],
    };
  }

  /**
   * @description Convert one document and save the result for an owner.
   * @param {OfficeConvertToRequest} request - source bytes, format and output owner.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @returns {Promise<OfficeFileResult>} the saved path and metadata.
   */
  async convertTo(
    request: OfficeConvertToRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<OfficeFileResult> {
    const deps = this.requireReady();
    void args;
    this.assertInput(request.bytes, deps);
    const key = this.cacheKey("convert", request.bytes, {
      extension: request.extension,
      format: request.format,
      sheet: request.sheet,
    });
    const cached = this.cached(key);
    const output =
      cached && cached.kind === "file"
        ? cached
        : await this.run({
            operation: "convert",
            extension: request.extension,
            bytes: request.bytes,
            format: request.format,
            sheet: request.sheet,
            signal: request.signal,
          });
    if (output.kind !== "file") {
      throw new OfficeError(
        `the office engine returned ${output.kind}, expected a file`,
        "invalid-output"
      );
    }
    if (!cached) this.remember(key, output);
    this.assertOutput(output.data, deps);
    const saved = await deps.outputStore.save(request.owner, request.name, output.data);
    return {
      ...saved,
      ...(output.pageCount === undefined ? {} : { pageCount: output.pageCount }),
      missingFonts: [...output.missingFonts],
    };
  }

  /**
   * @description Recalculate every formula of one workbook and save the result.
   * @param {OfficeRecalculateRequest} request - workbook bytes, output format and owner.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @returns {Promise<OfficeFileResult>} the saved path and metadata.
   */
  async recalculate(
    request: OfficeRecalculateRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<OfficeFileResult> {
    const deps = this.requireReady();
    void args;
    this.assertInput(request.bytes, deps);
    const key = this.cacheKey("recalculate", request.bytes, {
      extension: request.extension,
      format: request.format,
    });
    const cached = this.cached(key);
    const output =
      cached && cached.kind === "file"
        ? cached
        : await this.run({
            operation: "recalculate",
            extension: request.extension,
            bytes: request.bytes,
            format: request.format,
            signal: request.signal,
          });
    if (output.kind !== "file") {
      throw new OfficeError(
        `the office engine returned ${output.kind}, expected a file`,
        "invalid-output"
      );
    }
    if (!cached) this.remember(key, output);
    this.assertOutput(output.data, deps);
    const saved = await deps.outputStore.save(request.owner, request.name, output.data);
    return {
      ...saved,
      ...(output.pageCount === undefined ? {} : { pageCount: output.pageCount }),
      missingFonts: [...output.missingFonts],
    };
  }

  private requireReady(): OfficeKitServiceDeps {
    if (this.disposed || !this.deps || !this.queue) {
      throw new OfficeDisabledError("the office kit service is not initialized");
    }
    return this.deps;
  }

  private assertInput(bytes: unknown, deps: OfficeKitServiceDeps): void {
    if (!(bytes instanceof Uint8Array)) {
      throw new OfficeValidationError("office input must be bytes");
    }
    if (bytes.byteLength === 0) {
      throw new OfficeValidationError("office input is empty");
    }
    if (bytes.byteLength > deps.maxInputBytes) {
      throw new OfficeInputTooLargeError(
        `office input is ${bytes.byteLength} bytes, above the ${deps.maxInputBytes}-byte limit`
      );
    }
  }

  private assertOutput(bytes: Uint8Array, deps: OfficeKitServiceDeps): void {
    if (bytes.byteLength === 0) {
      throw new OfficeError("the office engine produced an empty output", "invalid-output");
    }
    if (bytes.byteLength > deps.maxOutputBytes) {
      throw new OfficeOutputTooLargeError(
        `office output is ${bytes.byteLength} bytes, above the ${deps.maxOutputBytes}-byte limit`
      );
    }
  }

  private assertImages(images: readonly OfficeImageResult[], deps: OfficeKitServiceDeps): void {
    if (images.length === 0) {
      throw new OfficeError("the office engine produced no images", "invalid-output");
    }
    if (images.length > deps.maxImages) {
      throw new OfficeOutputTooLargeError(
        `the office engine produced ${images.length} images, above the ${deps.maxImages}-image limit`
      );
    }
    let total = 0;
    for (const image of images) {
      if (!(image.png instanceof Uint8Array) || image.png.byteLength === 0) {
        throw new OfficeError("the office engine produced an empty image", "invalid-output");
      }
      if (
        image.width <= 0 ||
        image.height <= 0 ||
        image.width > deps.maxImageDimension ||
        image.height > deps.maxImageDimension ||
        image.width * image.height > deps.maxImagePixels
      ) {
        throw new OfficeOutputTooLargeError(
          `a rendered image is ${image.width}x${image.height}, above the configured image limits`
        );
      }
      total += image.png.byteLength;
    }
    if (total > deps.maxImageBytes) {
      throw new OfficeOutputTooLargeError(
        `the rendered images total ${total} bytes, above the ${deps.maxImageBytes}-byte limit`
      );
    }
  }

  private async run(input: OfficeSandboxInput): Promise<OfficeSandboxOutput> {
    const deps = this.requireReady();
    input.signal?.throwIfAborted();
    await this.queue?.acquire(input.signal);
    try {
      const output = await withDeadline(
        deps.runner.run(input),
        deps.timeoutMs,
        input.signal
      );
      if (!output || typeof output !== "object" || !("kind" in output)) {
        throw new OfficeError(
          "the office engine returned an invalid result",
          "invalid-output"
        );
      }
      return output;
    } catch (error: unknown) {
      if (error instanceof OfficeError) throw error;
      if (input.signal?.aborted) throw new OfficeCancelledError();
      throw asOfficeError(error, "the office operation failed", this.reasonOf(error));
    } finally {
      this.queue?.release();
    }
  }

  private reasonOf(error: unknown): OfficeFailureReason {
    const reason =
      typeof error === "object" && error !== null && "reason" in error
        ? (error as { reason?: unknown }).reason
        : undefined;
    return typeof reason === "string" ? (reason as OfficeFailureReason) : "failed";
  }

  private cacheKey(
    operation: string,
    bytes: Uint8Array,
    extra: Record<string, unknown>
  ): string {
    return JSON.stringify({ operation, digest: digestOf(bytes), ...extra });
  }

  private cached(key: string): OfficeSandboxOutput | undefined {
    const entry = this.cache.get(key);
    return entry ? entry.output : undefined;
  }

  private remember(key: string, output: OfficeSandboxOutput): void {
    const deps = this.requireReady();
    const maxEntries = deps.cacheEntries ?? 8;
    const maxBytes = deps.cacheBytes ?? 128 * 1024 * 1024;
    const size = this.sizeOf(output);
    if (size <= 0 || size > maxBytes) return;
    if (this.cache.has(key)) return;
    while (
      (this.cache.size >= maxEntries || this.cacheBytes + size > maxBytes) &&
      this.cache.size > 0
    ) {
      const oldestKey = this.cache.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      const removed = this.cache.get(oldestKey);
      if (removed) this.cacheBytes -= removed.bytes;
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, { output: cloneOutput(output), bytes: size });
    this.cacheBytes += size;
  }

  private sizeOf(output: OfficeSandboxOutput): number {
    switch (output.kind) {
      case "pdf":
        return output.pdf.byteLength;
      case "file":
        return output.data.byteLength;
      case "images":
        return output.images.reduce((sum, image) => sum + image.png.byteLength, 0);
    }
  }

  private toRenderResult(
    output: Extract<OfficeSandboxOutput, { kind: "images" }>
  ): OfficeRenderResult {
    return {
      images: output.images.map((image) => ({
        png: new Uint8Array(image.png),
        width: image.width,
        height: image.height,
        ...(image.page === undefined ? {} : { page: image.page }),
        ...(image.sheet === undefined ? {} : { sheet: image.sheet }),
        ...(image.range === undefined ? {} : { range: image.range }),
      })),
      pageCount: output.pageCount,
      dpi: output.dpi,
      missingFonts: [...output.missingFonts],
      renderer: output.renderer,
    };
  }
}
