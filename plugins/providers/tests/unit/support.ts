import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Adapter, ModelService, Repository } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import { ProviderDefault } from "../../src/shared/models/ProviderDefault";

/**
 * Structural event bus used to capture the lifecycle events the providers
 * service emits. Every payload is deep-cloned so a later mutation cannot change
 * what the assertion observed.
 */
export class FakeBus {
  readonly events: Array<{ channel: string; payload: any }> = [];

  async dispatch<C>(channel: string, payload: C): Promise<C> {
    this.events.push({
      channel,
      payload: payload === undefined ? undefined : JSON.parse(JSON.stringify(payload)),
    });
    return payload;
  }

  channels(): string[] {
    return this.events.map((entry) => entry.channel);
  }

  payloads(channel: string): any[] {
    return this.events
      .filter((entry) => entry.channel === channel)
      .map((entry) => entry.payload);
  }

  reset(): void {
    this.events.length = 0;
  }
}

export interface SessionRow {
  sessionId: string;
  title?: string;
  model?: string;
}

/**
 * Structural session log used to prove which sessions a removal pins to the
 * removed provider's models.
 */
export class FakeSessions {
  constructor(public rows: SessionRow[] = []) {}

  async listSessions(): Promise<SessionRow[]> {
    return this.rows.map((row) => ({ ...row }));
  }
}

/** Builds an isolated folder-scoped RAM adapter and makes it current. */
export async function bootRam(): Promise<{
  adapter: RamAdapter;
  alias: string;
}> {
  const alias = `providers-unit-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  return { adapter, alias };
}

/**
 * Clears the repository cache and detaches each provider model service from the
 * previous adapter so a second boot (restart test) resolves against the new one.
 */
export function resetProviderPersistenceCaches(): void {
  const repositories = (
    Repository as unknown as { _cache?: Record<string, unknown> }
  )._cache;
  for (const key of Object.keys(repositories ?? {})) {
    delete repositories[key];
  }
  for (const model of [CustomProvider, ProviderDefault]) {
    try {
      const service = ModelService.forModel(model);
      (service as unknown as { _repository?: unknown })._repository = undefined;
    } catch {
      // an unbound model resolves on first use against the current adapter
    }
  }
}

/** A real LlmSelector: no boot, so no provider request is ever made. */
export function newSelector(): LlmSelector {
  return new LlmSelector();
}

/** One request a {@link accountServer} received. */
export interface SeenRequest {
  method?: string;
  url?: string;
  authorization?: string;
}

/**
 * A provider on this machine, reached by the real transport. The listing that a save asks for is
 * answered apart, so `seen` has only the requests about the account.
 */
export async function accountServer(): Promise<{
  baseUrl: string;
  seen: SeenRequest[];
  /** What the next requests get; a test replaces it. */
  answer: { with: (request: IncomingMessage, response: ServerResponse) => void };
  close(): Promise<void>;
}> {
  const seen: SeenRequest[] = [];
  const answer = {
    with: (_request: IncomingMessage, response: ServerResponse): void =>
      void response.end(JSON.stringify({ left: 7 })),
  };
  const server = createServer((request, response) => {
    if (request.url?.endsWith("/models")) return void response.end('{"data":[]}');
    const { method, url, headers } = request;
    seen.push({ method, url, authorization: headers.authorization });
    answer.with(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    seen,
    answer,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Secret store in memory. `reads` counts the keys read; `hold` stops the next read until called. */
export class FakeSecrets {
  readonly stored = new Map<string, string>();
  reads = 0;
  private gate?: Promise<void>;

  hold(): () => void {
    let release!: () => void;
    this.gate = new Promise((resolve) => (release = resolve));
    return release;
  }

  async exists(name: string): Promise<boolean> {
    return this.stored.has(name);
  }

  async store(name: string, value: string): Promise<void> {
    this.stored.set(name, value);
  }

  async retrieve(name: string): Promise<string> {
    this.reads += 1;
    const gate = this.gate;
    this.gate = undefined;
    await gate;
    return this.stored.get(name) as string;
  }

  async delete(name: string): Promise<void> {
    this.stored.delete(name);
  }
}
