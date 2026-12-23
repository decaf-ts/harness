/**
 * Shared fixtures for the terminal PTY parity/integration suites.
 *
 * The harness and terminal services load the packaged `@decaf-ts/integrations`
 * PTY registry lazily through a seam. Because the working-tree PTY source is not
 * yet in the installed package, tests install the working-tree registry through
 * that seam exactly as the implementation documents.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolExecutionContext } from "../../../src/backend/core/tools/Tool";
import { HarnessPtyService } from "../../../src/backend/core/tools/builtin/pty.service";
import { TerminalPtyService } from "../../../plugins/terminal/src/backend/pty/TerminalPtyService";
import {
  PtySessionService,
  createShellPtyBackend,
} from "@decaf-ts/integrations";

export const POSIX = process.platform !== "win32";
export const describePosix = POSIX ? describe : describe.skip;

interface HarnessPtySeam {
  loader: () => Promise<PtySessionService>;
  runtimePromise: unknown;
}

interface TerminalPtySeam {
  loader: () => Promise<PtySessionService>;
  runtimePromise: unknown;
}

/** Build a HarnessPtyService backed by the working-tree PTY registry. */
export function createHarnessPty(): HarnessPtyService {
  const service = new HarnessPtyService();
  const seam = service as unknown as HarnessPtySeam;
  seam.loader = async () => new PtySessionService(createShellPtyBackend());
  seam.runtimePromise = undefined;
  return service;
}

/** Build a TerminalPtyService backed by the working-tree PTY registry. */
export function createTerminalPty(): TerminalPtyService {
  const service = new TerminalPtyService();
  const seam = service as unknown as TerminalPtySeam;
  seam.loader = async () => new PtySessionService(createShellPtyBackend());
  seam.runtimePromise = undefined;
  return service;
}

/** Create a throwaway workspace root plus a per-session working directory. */
export async function createWorkspace(
  prefix: string,
  sessionId: string
): Promise<{ workspaceRoot: string; workingDirectory: string; cleanup: () => Promise<void> }> {
  const workspaceRoot = await mkdtemp(join(tmpdir(), prefix));
  const workingDirectory = join(workspaceRoot, ".harness", "sessions", sessionId);
  return {
    workspaceRoot,
    workingDirectory,
    cleanup: () => rm(workspaceRoot, { recursive: true, force: true }),
  };
}

/** Build the tool execution context scoped to one session/workspace. */
export function toolContext(
  workspaceRoot: string,
  workingDirectory: string,
  sessionId: string
): ToolExecutionContext {
  return { sessionId, workspaceRoot, workingDirectory };
}

export const delay = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Poll a predicate until it resolves truthy or the deadline expires. */
export async function pollUntil(
  predicate: () => boolean | Promise<boolean>,
  description: string,
  timeoutMs = 8000,
  intervalMs = 25
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return;
    if (Date.now() >= deadline) {
      throw new Error(`timed out after ${timeoutMs}ms waiting for ${description}`);
    }
    await delay(intervalMs);
  }
}
