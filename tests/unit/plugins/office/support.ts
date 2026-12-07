import "reflect-metadata";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  OfficeSandboxImage,
  OfficeSandboxInput,
  OfficeSandboxOutput,
  OfficeSandboxRunner,
} from "../../../../plugins/office/src/shared/contracts";
import { OfficeKitService } from "../../../../plugins/office/src/backend/services/OfficeKitService";
import type { OfficeKitServiceDeps } from "../../../../plugins/office/src/backend/services/OfficeKitService";
import { OfficeOutputStore } from "../../../../plugins/office/src/backend/services/OfficeOutputStore";
import { OfficeWorkspace } from "../../../../plugins/office/src/backend/services/OfficeWorkspace";
import type { OfficeToolDeps } from "../../../../plugins/office/src/backend/tools/base";
import { removeDir } from "../../core/tools/support";

/**
 * Absolute root of the office plugin's deterministic fixtures. The fixtures are
 * read-only inputs; the tests never write into this directory.
 */
export const OFFICE_FIXTURES_ROOT = join(
  process.cwd(),
  "plugins/office/tests/fixtures"
);

/** Absolute path of one office fixture. */
export function fixturePath(name: string): string {
  return join(OFFICE_FIXTURES_ROOT, name);
}

/** Reads one fixture as raw bytes. */
export async function fixtureBytes(name: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(fixturePath(name)));
}

/**
 * Builds a deterministic, structurally valid PNG header whose IHDR width and
 * height match the requested dimensions, so a fake runner result satisfies the
 * documented "at least a 24-byte PNG signature + IHDR" contract.
 */
export function pngOf(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  bytes[24] = 8;
  bytes[25] = 6;
  return bytes;
}

/** Deterministic opaque output bytes for a file-producing operation. */
export function outputBytes(label: string): Uint8Array {
  return new TextEncoder().encode(`office-fake-output:${label}`);
}

/** A `kind:"images"` sandbox result. */
export function renderResult(
  images: readonly OfficeSandboxImage[],
  options: { dpi?: number; renderer?: "libreoffice" | "poppler" } = {}
): OfficeSandboxOutput {
  return {
    kind: "images",
    images,
    pageCount: images.length,
    dpi: options.dpi ?? 144,
    missingFonts: [],
    renderer: options.renderer ?? "libreoffice",
  };
}

/** A `kind:"file"` sandbox result. */
export function fileResult(
  data: Uint8Array,
  format: string,
  pageCount?: number
): OfficeSandboxOutput {
  return {
    kind: "file",
    data,
    format,
    missingFonts: [],
    ...(pageCount === undefined ? {} : { pageCount }),
  };
}

/** A `kind:"pdf"` sandbox result. */
export function pdfResult(pdf: Uint8Array): OfficeSandboxOutput {
  return { kind: "pdf", pdf, missingFonts: [] };
}

/** Fake runner that records every request and delegates to a handler. */
export class RecordingRunner implements OfficeSandboxRunner {
  readonly calls: OfficeSandboxInput[] = [];

  constructor(
    private readonly handler: (
      request: OfficeSandboxInput
    ) => OfficeSandboxOutput | Promise<OfficeSandboxOutput>
  ) {}

  async run(request: OfficeSandboxInput): Promise<OfficeSandboxOutput> {
    this.calls.push(request);
    return this.handler(request);
  }
}

const BASE_LIMITS = {
  maxInputBytes: 2 * 1024 * 1024,
  maxOutputBytes: 8 * 1024 * 1024,
  maxConcurrent: 1,
  maxQueued: 8,
  timeoutMs: 5000,
  maxImages: 20,
  maxImagePixels: 16 * 1024 * 1024,
  maxImageDimension: 8192,
  maxImageBytes: 32 * 1024 * 1024,
  defaultDpi: 144,
} as const;

export interface KitHarnessOptions {
  runner: OfficeSandboxRunner;
  outputRoot?: string;
  workspaceRoot?: string;
  overrides?: Partial<OfficeKitServiceDeps>;
}

export interface KitHarness {
  kit: OfficeKitService;
  store: OfficeOutputStore;
  workspace: OfficeWorkspace;
  deps: OfficeKitServiceDeps;
  outputRoot: string;
  workspaceRoot: string;
  ownsOutputRoot: boolean;
  ownsWorkspaceRoot: boolean;
  /** Tool dependencies wired to this harness, ready for a tool instance. */
  tools(): OfficeToolDeps;
}

/**
 * Builds an initialized {@link OfficeKitService} with a fake runner. The
 * output root is always a fresh temp directory; the workspace root defaults to
 * a fresh temp directory but may be overridden (for example with the read-only
 * fixtures root).
 */
export async function createKitHarness(
  options: KitHarnessOptions
): Promise<KitHarness> {
  const ownsOutputRoot = options.outputRoot === undefined;
  const ownsWorkspaceRoot = options.workspaceRoot === undefined;
  const outputRoot =
    options.outputRoot ?? (await mkdtemp(join(tmpdir(), "office-unit-out-")));
  const workspaceRoot =
    options.workspaceRoot ??
    (await mkdtemp(join(tmpdir(), "office-unit-ws-")));
  const store = new OfficeOutputStore({ root: outputRoot });
  await store.initialize();
  const workspace = new OfficeWorkspace(workspaceRoot);
  const deps: OfficeKitServiceDeps = {
    runner: options.runner,
    outputStore: store,
    ...BASE_LIMITS,
    ...options.overrides,
  };
  const kit = new OfficeKitService();
  kit.initialize(deps);
  const harness: KitHarness = {
    kit,
    store,
    workspace,
    deps,
    outputRoot,
    workspaceRoot,
    ownsOutputRoot,
    ownsWorkspaceRoot,
    tools(): OfficeToolDeps {
      return {
        kit,
        workspace,
        outputStore: store,
        maxInputBytes: deps.maxInputBytes,
        defaultDpi: deps.defaultDpi,
      };
    },
  };
  return harness;
}

/** Releases the kit/store and removes only the temp roots the harness owns. */
export async function destroyKitHarness(harness: KitHarness): Promise<void> {
  await harness.kit.dispose();
  await harness.store.dispose();
  if (harness.ownsOutputRoot) await removeDir(harness.outputRoot);
  if (harness.ownsWorkspaceRoot) await removeDir(harness.workspaceRoot);
}

/** Parses a tool output's JSON content. */
export function parseToolContent(output: {
  content: string;
  isError?: boolean;
}): Record<string, any> {
  return JSON.parse(output.content) as Record<string, any>;
}

/** A promise resolver pair used to hold a runner until the test releases it. */
export function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}
