import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService, Repository } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";
import { HarnessProviderSettings } from "../../src/models/provider.model";
import { HarnessProviderDefault } from "../../src/models/provider-default.model";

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
  for (const model of [HarnessProviderSettings, HarnessProviderDefault]) {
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
