import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { registerInteractionEventTypes } from "../../../../src/backend/core/events/interaction-events";

/**
 * Registers the durable interaction session-event vocabulary. `append` warns
 * (and projections skip) unregistered event types, so unit tests that create,
 * submit, or cancel an interaction must register these before touching the log.
 */
export function registerInteractionEvents(): void {
  registerInteractionEventTypes();
}

export interface InteractionUnitContext {
  bus: EventBus;
  sessions: SessionLogService;
}

/**
 * Boots the real `EventBus` and `SessionLogService` singletons on a unique RAM
 * adapter. `InteractionService` resolves both through `@service(...)` property
 * injection, so unit cases exercise the same persistence and event plumbing the
 * harness server uses instead of stubbing them away.
 */
export async function bootInteractionUnit(
  prefix: string
): Promise<InteractionUnitContext> {
  registerInteractionEventTypes();
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({
    adapter: "ram",
    alias: `${prefix}-sessions-${randomUUID()}`,
  });
  return { bus, sessions };
}
