import "reflect-metadata";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { DecafCoreModule } from "@decaf-ts/for-nest";
import { DecorationKeys, Metadata } from "@decaf-ts/decoration";
import { Injectables } from "@decaf-ts/injectable-decorators";
import type {
  HarnessBootstrapOptions,
  HarnessServer,
} from "../../../src/backend/server/bootstrap";
import { setResolvedHarnessHome } from "../../../src/backend/core/home/locations";
import { waitFor } from "../../unit/core/tools/support";

/**
 * Absolute root of the server integration fixtures.
 */
export const SERVER_FIXTURES_ROOT = join(
  process.cwd(),
  "tests/integration/server/fixtures"
);

/**
 * Every plugin folder of the repository, for `pluginDirs`. The server does not find `plugins/dummy` by itself,
 * as it is marked `decaf.plugin.reference`; giving `pluginDirs` replaces its own search, so all of them go.
 */
export function allPluginDirs(): string[] {
  const root = join(process.cwd(), "plugins");
  return readdirSync(root).map((name) => join(root, name));
}

/**
 * Root scanned by the plugin loader; every fixture package lives one level in.
 */
export const PLUGIN_FIXTURES_ROOT = join(SERVER_FIXTURES_ROOT, "plugins");

/**
 * Plugin package that ships the decorated model, tool, and prompt section.
 */
export const FIXTURE_PLUGIN = "harness-fixture-plugin";

/**
 * Plain-ESM plugin package used to prove the patch `plugins.enable` key.
 */
export const EXTRA_PLUGIN = "harness-fixture-plugin-extra";

/**
 * Plugin whose manifest points at an entrypoint that does not exist.
 */
export const BROKEN_MANIFEST_PLUGIN = "harness-broken-manifest";

/**
 * Plugin whose bundle resolves but throws during registration.
 */
export const BROKEN_BUNDLE_PLUGIN = "harness-broken-bundle";

/**
 * Transitive-dependency style plugin discovered from the plugin root but not
 * allowlisted by default.
 */
export const UNLISTED_PLUGIN = "harness-fixture-plugin-unlisted";

/**
 * Plugin whose bundle registers real effects and then throws.
 */
export const PARTIAL_BROKEN_BUNDLE_PLUGIN = "harness-partial-broken-bundle";

/**
 * Creates the project skill layer under a workspace root and returns its path.
 */
export function seedWorkspaceSkill(
  workspaceRoot: string,
  name: string,
  body: string,
  description = "Fixture skill loaded from the project layer"
): string {
  const directory = join(workspaceRoot, ".harness", "skills", name);
  mkdirSync(directory, { recursive: true });
  const content = `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
  writeFileSync(join(directory, "SKILL.md"), content, "utf8");
  return content;
}

/**
 * Clears the live service instances, the adapter and repository caches, the
 * cached persistence boot and the model flavour buckets so the next bootstrap
 * builds a fresh process-like graph. Service registrations stay in place; only
 * runtime instances, adapters and previous boots' model flavour entries are
 * discarded.
 */
export function resetHarnessProcessState(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  for (const key of Reflect.ownKeys(registry.cache ?? {})) {
    const entry = (registry.cache as Record<PropertyKey, { instance?: unknown }>)[key];
    if (entry && typeof entry === "object") entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) delete repositories[key];
  const adapters = (Adapter as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(adapters ?? {})) delete adapters[key];
  (DecafCoreModule as unknown as { _persistence?: unknown })._persistence =
    undefined;
  const flavourBuckets = (
    Metadata as unknown as {
      _metadata?: Record<symbol, Record<string, unknown>>;
    }
  )._metadata?.[Symbol.for(DecorationKeys.FLAVOUR)];
  for (const flavour of Object.keys(flavourBuckets ?? {})) {
    Metadata.set(DecorationKeys.FLAVOUR, flavour, []);
  }
  setResolvedHarnessHome(undefined);
}

/**
 * Boots and listens with the harness bootstrap module imported after the
 * caller has installed the immutable environment variables.
 */
export async function bootHarness(
  options: HarnessBootstrapOptions
): Promise<HarnessServer> {
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  const server = await bootstrapHarnessServer(options);
  return server.listen();
}

/**
 * Resolves the ephemeral port a listening Nest application bound to.
 */
export function boundPort(server: HarnessServer): number {
  const address = server.app.getHttpServer().address();
  if (!address || typeof address === "string") {
    throw new Error("Harness server did not bind a TCP address");
  }
  return address.port;
}

/**
 * Base loopback URL for a listening server.
 */
export function serverUrl(server: HarnessServer): string {
  return `http://127.0.0.1:${boundPort(server)}`;
}

export interface SessionsApiLike {
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
}

/**
 * The request-facing session facade as Nest resolves it.
 */
export async function sessionsApi(
  server: HarnessServer
): Promise<SessionsApiLike> {
  const { SessionsApiService } = await import(
    "../../../src/backend/server/services/SessionsApiService"
  );
  return server.app.get(SessionsApiService) as unknown as SessionsApiLike;
}

export interface ToolsLike {
  get(name: string): unknown;
  list(): Array<{ name: string }>;
}

export interface PromptsLike {
  assemble(context?: Record<string, any>): Promise<{
    system: string;
    tools: Array<{ name: string }>;
    sections: Array<{ name: string; text: string }>;
  }>;
}

/**
 * The live tool registry singleton used by the running server.
 */
export function toolsOf(): ToolsLike {
  return Service.get("harness-tools") as unknown as ToolsLike;
}

/**
 * The live prompt service singleton used by the running server.
 */
export function promptsOf(): PromptsLike {
  return Service.get("harness-prompts") as unknown as PromptsLike;
}

export interface JsonResponse<T = any> {
  status: number;
  body: T;
  text: string;
}

/**
 * Performs one HTTP request and parses a JSON body when possible.
 */
export async function request<T = any>(
  url: string,
  init: RequestInit = {}
): Promise<JsonResponse<T>> {
  const response = await fetch(url, init);
  const text = await response.text();
  let body: unknown;
  try {
    body = text.length ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  return { status: response.status, body: body as T, text };
}

/**
 * Posts a JSON body to a harness route.
 */
export function postJson<T = any>(
  url: string,
  body: unknown,
  headers: Record<string, string> = {}
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body ?? {}),
  });
}

/**
 * Sends a PUT with a JSON body to a harness route.
 */
export function putJson<T = any>(
  url: string,
  body: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

export interface SseFrame {
  event: string;
  id?: string;
  data: any;
}

export interface SseStream {
  response: Response;
  frames: SseFrame[];
  close(): Promise<void>;
}

function parseSseFrame(raw: string): SseFrame | undefined {
  const lines = raw.split("\n");
  let event = "";
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("id:")) id = line.slice(3).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (!event && dataLines.length === 0) return undefined;
  const payload = dataLines.join("\n");
  let data: unknown;
  try {
    data = payload.length ? JSON.parse(payload) : undefined;
  } catch {
    data = payload;
  }
  return { event, id, data };
}

/**
 * Opens the harness SSE endpoint over real loopback HTTP and incrementally
 * parses frames. Callers must `close()` the stream.
 */
export async function openSseStream(
  url: string,
  headers: Record<string, string> = {}
): Promise<SseStream> {
  const controller = new AbortController();
  const response = await fetch(url, {
    headers: { accept: "text/event-stream", ...headers },
    signal: controller.signal,
  });
  const frames: SseFrame[] = [];
  if (!response.body) {
    return {
      response,
      frames,
      close: async () => controller.abort(),
    };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const raw = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const frame = parseSseFrame(raw);
          if (frame) frames.push(frame);
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch {
      return;
    }
  })();
  return {
    response,
    frames,
    async close(): Promise<void> {
      controller.abort();
      await pump;
    },
  };
}

/**
 * Waits until at least one observed frame satisfies the predicate.
 */
export function waitForSseFrame(
  frames: SseFrame[],
  predicate: (frame: SseFrame) => boolean,
  timeoutMs = 8000
): Promise<SseFrame> {
  return waitFor(
    async () => frames.find(predicate) as SseFrame | undefined,
    (frame) => Boolean(frame),
    timeoutMs,
    20
  );
}

/**
 * Waits until the collected frames contain every requested SSE event type.
 */
export function waitForSseEvents(
  frames: SseFrame[],
  events: string[],
  timeoutMs = 8000
): Promise<string[]> {
  return waitFor(
    async () => [...new Set(frames.map((frame) => frame.event))].sort(),
    (observed) => events.every((event) => observed.includes(event)),
    timeoutMs,
    20
  );
}

/**
 * Reads the text content of a durable assistant message payload.
 */
export function assistantText(payload: Record<string, any>): string {
  const content = payload?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}
