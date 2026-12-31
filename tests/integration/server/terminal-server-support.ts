import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type {
  HarnessBootstrapOptions,
  HarnessServer,
} from "../../../src/backend/server/bootstrap";

/**
 * Reads the installed terminal plugin's manifest version from its `package.json`.
 *
 * The loader surfaces `package.json#version` verbatim, so deriving the expected
 * value from the same file keeps this suite green across plugin releases
 * instead of pinning a literal that must be bumped by hand.
 */
export function terminalPluginVersion(): string {
  const directory = realpathSync(
    join(process.cwd(), "node_modules", "@decaf-ts", "harness-terminal")
  );
  const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
    version?: string;
  };
  return pkg.version ?? "0.0.0";
}

/**
 * Boots the harness from the built `lib/esm` tree.
 *
 * The terminal plugin is a real ESM package (`"type": "module"`) whose bundle
 * imports Nest/for-nest decorators. Booting the `src` tree through the test
 * transform loads a second copy of those packages, so the plugin controller's DI
 * tokens differ from the harness module's providers. Booting the ESM `lib` tree
 * keeps one module instance for both sides -- the same shape production runs --
 * while still exercising the real plugin loader, server, controllers, and adapters.
 */
export async function bootHarnessFromLib(
  options: HarnessBootstrapOptions
): Promise<HarnessServer> {
  const module = await import("../../../lib/esm/backend/server/bootstrap");
  const server = await module.bootstrapHarnessServer(options);
  return server.listen();
}

/**
 * Resolves a decaf singleton from the same ESM `@decaf-ts/core` instance the
 * `lib` harness booted with. A CJS-era `Service.get` would look at a separate
 * registry and miss the live services.
 */
export async function libService<T = any>(key: string): Promise<T> {
  const { Service } = await import(
    "../../../node_modules/@decaf-ts/core/lib/esm/index"
  );
  return Service.get(key) as T;
}

export interface LibToolRegistry {
  register(tool: any): () => void;
  get(name: string): any;
  list(): Array<{ name: string }>;
  execute(
    sessionId: string,
    batch: Array<{ id: string; name: string; args?: Record<string, any> }>,
    limits?: Record<string, any>
  ): Promise<any[]>;
  configure(config: Record<string, any>): void;
  settings(): Record<string, any>;
}

export interface LibQuestionsService {
  ask(
    sessionId: string,
    request: { questions: Array<Record<string, any>> },
    options?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<{ answers: Array<Record<string, any>> }>;
  registerProvider(provider: any): any;
}

export interface LibSessionsService {
  history(sessionId: string): Promise<Array<Record<string, any>>>;
  createSession(input?: Record<string, any>): Promise<Record<string, any>>;
}
