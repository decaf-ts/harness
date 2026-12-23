import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { Session } from "../../../../src/shared/session/models";

const TERMINAL_SINGLETONS = [
  "harness-terminal-interactions",
  "harness-terminal-questions",
  "harness-terminal-approvals",
  "harness-terminal-surface",
  "harness-terminal-live",
  "harness-terminal-settings",
  "harness-terminal-pty",
] as const;

/**
 * Drops the cached singleton instance for one injectable key without removing
 * its registration. The next `new Service()` (or property injection) builds a
 * fresh instance, which lets each unit case start from a clean in-memory state
 * while sharing the one RAM adapter booted for the file.
 */
export function resetInjectableInstance(key: string): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  const entry = registry.cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

/**
 * Rebuilds every terminal plugin service singleton so tests do not leak the
 * provider seat, pending interaction registry, or approval configuration.
 */
export function resetTerminalServices(): void {
  for (const key of TERMINAL_SINGLETONS) resetInjectableInstance(key);
}

export interface TerminalUnitContext {
  bus: EventBus;
  sessions: SessionLogService;
}

/**
 * Boots the real EventBus and SessionLogService singletons on a unique RAM
 * adapter. Terminal services resolve these through their `@service(...)`
 * properties, so unit tests exercise the same persistence and event plumbing
 * the harness server uses.
 */
export async function bootTerminalUnit(
  aliasPrefix: string
): Promise<TerminalUnitContext> {
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({
    adapter: "ram",
    alias: `${aliasPrefix}-${randomUUID()}`,
  });
  return { bus, sessions };
}

/** Opens a fresh session row for one terminal interaction round-trip. */
export function openSession(
  sessions: SessionLogService,
  title = "terminal unit"
): Promise<Session> {
  return sessions.createSession({ title });
}
