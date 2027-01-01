import { randomUUID } from "node:crypto";
import {
  DCP_VERSION,
  DEFAULT_SUBSCRIPTION_BUFFER_SIZE,
  DEFAULT_SUBSCRIPTION_TTL_MS,
  MAX_SUBSCRIPTION_BUFFER_SIZE,
  MAX_SUBSCRIPTION_TTL_MS,
  ControlEventBuffer,
  assertValidEnvelope,
  controlError,
  parseEventCursor,
  waitForEvents,
  type ControlChannel,
  type ControlEventCursorEvent,
  type ControlPolicyDecision,
  type ControlPolicyRequest,
  type ControlRegistry,
  type ControlSubscribeEnvelope,
  type ControlSurfaceDescriptor,
  type ControlWaitEnvelope,
} from "@decaf-ts/integrations/control";
import { CONTROL_EVENT_CHANNEL } from "../../shared/index.js";
import type { ControlAuditEntry } from "../contracts.js";
import {
  eventFullName,
  isRecord,
  normalizeChannel,
  opShortName,
  type SubscriptionState,
} from "./controlSupport.js";

export interface ControlEventFlowDeps {
  registry: ControlRegistry;
  surfaceOf(surfaceId: string): ControlSurfaceDescriptor | undefined;
  policyRequest(
    surface: ControlSurfaceDescriptor,
    name: string,
    kind: "op" | "query" | "event",
    descriptor: any,
    args: Record<string, unknown> | undefined,
    context: any,
    channel: ControlChannel
  ): ControlPolicyRequest;
  evaluate(request: ControlPolicyRequest): ControlPolicyDecision;
  policyRev(): string;
  denyError(decision: ControlPolicyDecision, request: ControlPolicyRequest): Error;
  audit(record: ControlAuditEntry): void;
  emitBus(channel: string, payload: unknown): Promise<void>;
}

export class ControlEventFlow {
  private readonly eventBuffer = new ControlEventBuffer<Record<string, unknown>>({
    bufferSize: MAX_SUBSCRIPTION_BUFFER_SIZE,
    ttlMs: MAX_SUBSCRIPTION_TTL_MS,
  });
  private readonly eventMeta = new Map<number, { surface?: string; target?: string }>();
  private readonly subscriptions = new Map<string, SubscriptionState>();

  constructor(private readonly deps: ControlEventFlowDeps) {}

  clear(): void {
    this.subscriptions.clear();
  }

  publishEvent(
    surface: string,
    name: string,
    payload: Record<string, unknown>,
    target?: string
  ): ControlEventCursorEvent<Record<string, unknown>> {
    const full = eventFullName(surface, name);
    const event = this.eventBuffer.publish(full, payload);
    this.eventMeta.set(event.seq, { surface, ...(target ? { target } : {}) });
    if (this.eventMeta.size > 4096) {
      const oldest = [...this.eventMeta.keys()].slice(0, 1024);
      for (const seq of oldest) this.eventMeta.delete(seq);
    }
    void this.deps.emitBus(CONTROL_EVENT_CHANNEL, {
      surface,
      name: full,
      ...(target ? { target } : {}),
      payload,
      cursor: event.cursor,
      seq: event.seq,
      timestamp: event.timestamp,
    });
    return event;
  }

  async subscribe(
    input: unknown,
    context: any = {}
  ): Promise<Record<string, unknown>> {
    const raw = isRecord(input) ? { ...input } : {};
    if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
    assertValidEnvelope(raw, "subscribe", this.deps.registry.getLimits());
    const envelope = raw as ControlSubscribeEnvelope;
    const nested = isRecord(envelope.subscribe) ? envelope.subscribe : {};
    const channel = normalizeChannel(context.channel ?? "tool");
    const surfaceId =
      (typeof envelope.surface === "string" ? envelope.surface : undefined) ??
      (typeof nested.surface === "string" ? nested.surface : undefined);
    const events = Array.isArray(envelope.events)
      ? (envelope.events as string[])
      : Array.isArray(nested.events)
        ? (nested.events as string[])
        : typeof envelope.event === "string"
          ? [envelope.event]
          : typeof nested.event === "string"
            ? [nested.event]
            : undefined;
    const target =
      typeof envelope.target === "string"
        ? envelope.target
        : typeof nested.target === "string"
          ? nested.target
          : undefined;
    const resolved = this.resolveEventSelectors(surfaceId, events, context, channel);
    if (resolved.denied) {
      throw this.deps.denyError(resolved.denied, {
        principal: context.principal ?? "",
        channel,
        op: {
          surface: resolved.denied.surface,
          name: resolved.denied.op,
          kind: "event",
        },
      });
    }
    const ttlRaw =
      typeof envelope.ttlMs === "number"
        ? envelope.ttlMs
        : typeof nested.ttlMs === "number"
          ? nested.ttlMs
          : undefined;
    const bufferRaw =
      typeof envelope.bufferSize === "number"
        ? envelope.bufferSize
        : typeof nested.bufferSize === "number"
          ? nested.bufferSize
          : undefined;
    const ttlMs = Math.min(
      ttlRaw ?? DEFAULT_SUBSCRIPTION_TTL_MS,
      MAX_SUBSCRIPTION_TTL_MS
    );
    const bufferSize = Math.min(
      bufferRaw ?? DEFAULT_SUBSCRIPTION_BUFFER_SIZE,
      MAX_SUBSCRIPTION_BUFFER_SIZE
    );
    this.pruneSubscriptions();
    const id = `sub_${randomUUID().slice(0, 12)}`;
    const after =
      (typeof envelope.after === "string" ? envelope.after : undefined) ??
      (typeof envelope.cursor === "string" ? envelope.cursor : undefined) ??
      (typeof nested.after === "string" ? nested.after : undefined) ??
      (typeof nested.cursor === "string" ? nested.cursor : undefined);
    const subscription: SubscriptionState = {
      id,
      principal: context.principal ?? "",
      channel,
      allowedEvents: resolved.allowedEvents,
      allowedSurfaces: resolved.allowedSurfaces,
      ...(target !== undefined ? { target } : {}),
      createdAt: Date.now(),
      ttlMs,
      bufferSize,
    };
    this.subscriptions.set(id, subscription);
    const limit = typeof envelope.limit === "number" ? envelope.limit : undefined;
    const read = this.readSubscriptionEvents(subscription, after, limit);
    this.deps.audit({
      timestamp: new Date().toISOString(),
      principal: subscription.principal,
      ...(context.session !== undefined ? { session: context.session } : {}),
      channel,
      policyRev: this.deps.policyRev(),
      op: "control.subscribe",
      surface: "system",
      ...(target ? { target } : {}),
      decision: "allow",
      reasonCode: "ALLOWED",
      reason: "event subscription created",
      kind: "call",
    });
    return {
      ok: true,
      v: DCP_VERSION,
      result: {
        subscription: id,
        cursor: read.cursor,
        events: read.events,
        hasMore: read.hasMore,
        truncated: read.truncated,
        ttlMs,
        bufferSize,
      },
    };
  }

  hasSubscription(id: string): boolean {
    this.pruneSubscriptions();
    return this.subscriptions.has(id);
  }

  subscriptionEvents(
    id: string,
    options: {
      after?: string;
      limit?: number;
      principal?: string;
      channel?: ControlChannel;
    } = {}
  ): {
    cursor: string;
    events: unknown[];
    hasMore: boolean;
    truncated: boolean;
    subscription: string;
  } {
    this.pruneSubscriptions();
    const subscription = this.subscriptions.get(id);
    if (!subscription) {
      throw controlError("NOT_FOUND", "control subscription was not found", {
        subscription: id,
      });
    }
    if (
      options.channel !== undefined &&
      options.channel !== subscription.channel
    ) {
      throw controlError("POLICY_DENIED", "subscription channel does not match", {
        subscription: id,
      });
    }
    const read = this.readSubscriptionEvents(
      subscription,
      options.after ?? subscription.afterCursor,
      options.limit
    );
    this.subscriptions.get(id)!.afterCursor = read.cursor;
    return { ...read, subscription: id };
  }

  async wait(
    input: unknown,
    context: any = {}
  ): Promise<Record<string, unknown>> {
    const raw = isRecord(input) ? { ...input } : {};
    if (context.autoVersion === true && raw.v === undefined) raw.v = DCP_VERSION;
    assertValidEnvelope(raw, "wait", this.deps.registry.getLimits());
    const envelope = raw as ControlWaitEnvelope;
    const nested = isRecord(envelope.wait) ? envelope.wait : {};
    const channel = normalizeChannel(context.channel ?? "tool");
    const surfaceId =
      (typeof envelope.surface === "string" ? envelope.surface : undefined) ??
      (typeof nested.surface === "string" ? nested.surface : undefined);
    const events = Array.isArray(envelope.events)
      ? (envelope.events as string[])
      : Array.isArray(nested.events)
        ? (nested.events as string[])
        : typeof envelope.event === "string"
          ? [envelope.event]
          : typeof nested.event === "string"
            ? [nested.event]
            : undefined;
    const target =
      typeof envelope.target === "string"
        ? envelope.target
        : typeof nested.target === "string"
          ? nested.target
          : undefined;
    const resolved = this.resolveEventSelectors(surfaceId, events, context, channel);
    if (resolved.denied) {
      throw this.deps.denyError(resolved.denied, {
        principal: context.principal ?? "",
        channel,
        op: {
          surface: resolved.denied.surface,
          name: resolved.denied.op,
          kind: "event",
        },
      });
    }
    const after =
      (typeof envelope.after === "string" ? envelope.after : undefined) ??
      (typeof envelope.cursor === "string" ? envelope.cursor : undefined) ??
      (typeof nested.after === "string" ? nested.after : undefined) ??
      (typeof nested.cursor === "string" ? nested.cursor : undefined);
    if (after !== undefined) parseEventCursor(after);
    const limit =
      typeof envelope.limit === "number"
        ? envelope.limit
        : typeof nested.limit === "number"
          ? nested.limit
          : undefined;
    const timeoutMs =
      envelope.timeoutMs ??
      (typeof nested.timeoutMs === "number" ? nested.timeoutMs : undefined);
    const filter = {
      allowedEvents: resolved.allowedEvents,
      allowedSurfaces: resolved.allowedSurfaces,
      ...(surfaceId ? { surface: surfaceId } : {}),
      ...(target ? { target } : {}),
    };
    const batch = await waitForEvents(this.eventBuffer, {
      ...(after !== undefined ? { after } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      limits: this.deps.registry.getLimits(),
      ...(context.signal ? { signal: context.signal } : {}),
      predicate: (event) => this.eventAllowed(event, filter),
    });
    return {
      ok: true,
      v: DCP_VERSION,
      result: {
        cursor: batch.cursor,
        events: batch.events.filter((event) => this.eventAllowed(event, filter)).map((event) => this.publicEvent(event)),
        hasMore: batch.hasMore,
        truncated: batch.truncated,
        timedOut: batch.timedOut,
      },
    };
  }

  private eventAllowed(
    event: ControlEventCursorEvent<Record<string, unknown>>,
    filter: {
      allowedEvents: Set<string>;
      allowedSurfaces: Set<string>;
      target?: string;
      events?: string[];
      surface?: string;
    }
  ): boolean {
    const meta = this.eventMeta.get(event.seq);
    if (!meta) return false;
    if (filter.surface && meta.surface !== filter.surface) return false;
    if (filter.target && meta.target !== filter.target) return false;
    if (!filter.allowedEvents.has(event.name)) return false;
    if (filter.allowedSurfaces.size > 0 && meta.surface && !filter.allowedSurfaces.has(meta.surface)) {
      return false;
    }
    return true;
  }

  private publicEvent(event: ControlEventCursorEvent<Record<string, unknown>>) {
    const meta = this.eventMeta.get(event.seq);
    return {
      cursor: event.cursor,
      seq: event.seq,
      name: event.name,
      ...(meta?.surface ? { surface: meta.surface } : {}),
      ...(meta?.target ? { target: meta.target } : {}),
      ...(event.payload !== undefined ? { payload: event.payload } : {}),
      timestamp: event.timestamp,
    };
  }

  private resolveEventSelectors(
    surfaceId: string | undefined,
    eventNames: string[] | undefined,
    context: any,
    channel: ControlChannel
  ): {
    allowedEvents: Set<string>;
    allowedSurfaces: Set<string>;
    denied?: ControlPolicyDecision;
    request?: ControlPolicyRequest;
  } {
    const allowedEvents = new Set<string>();
    const allowedSurfaces = new Set<string>();
    const evaluateEvent = (
      surface: ControlSurfaceDescriptor,
      name: string,
      descriptor: any
    ): ControlPolicyDecision => {
      const request = this.deps.policyRequest(
        surface,
        name,
        "event",
        descriptor,
        undefined,
        context,
        channel
      );
      return this.deps.evaluate(request);
    };
    const lookupRegistered = (surface: ControlSurfaceDescriptor, requested: string) => {
      const candidates = [
        requested,
        opShortName(surface.id, requested),
        eventFullName(surface.id, requested),
      ];
      for (const candidate of candidates) {
        const registered = this.deps.registry.getEvent(surface.id, candidate);
        if (registered) {
          return {
            surface,
            name: registered.name,
            descriptor: registered.descriptor,
          };
        }
      }
      return undefined;
    };
    if (eventNames && eventNames.length > 0) {
      for (const requested of eventNames) {
        let found:
          | {
              surface: ControlSurfaceDescriptor;
              name: string;
              descriptor: any;
            }
          | undefined;
        if (surfaceId) {
          const surface = this.deps.surfaceOf(surfaceId);
          if (surface) {
            found = lookupRegistered(surface, requested);
          }
        }
        if (!found) {
          for (const entry of this.deps.registry.listSurfaces()) {
            found = lookupRegistered(entry.descriptor, requested);
            if (found) break;
          }
        }
        if (!found) {
          throw controlError("NOT_FOUND", `unknown control event ${requested}`, {
            event: requested,
          });
        }
        const decision = evaluateEvent(found.surface, found.name, found.descriptor);
        if (!decision.allow) {
          return { allowedEvents, allowedSurfaces, denied: decision };
        }
        allowedEvents.add(eventFullName(found.surface.id, found.name));
        allowedSurfaces.add(found.surface.id);
      }
      return { allowedEvents, allowedSurfaces };
    }
    const surfaces = surfaceId
      ? this.deps.registry
          .listSurfaces()
          .map((entry) => entry.descriptor)
          .filter((surface) => surface.id === surfaceId)
      : this.deps.registry.listSurfaces().map((entry) => entry.descriptor);
    if (surfaceId && surfaces.length === 0) {
      throw controlError("UNKNOWN_SURFACE", `unknown control surface ${surfaceId}`, {
        surface: surfaceId,
      });
    }
    for (const surface of surfaces) {
      for (const name of Object.keys(surface.events ?? {}).sort()) {
        const descriptor = surface.events![name];
        const decision = evaluateEvent(surface, name, descriptor);
        if (decision.allow) {
          allowedEvents.add(eventFullName(surface.id, name));
          allowedSurfaces.add(surface.id);
        }
      }
    }
    if (allowedEvents.size === 0) {
      throw controlError(
        "POLICY_DENIED",
        "no control events are allowed for this channel",
        { channel, policyRev: this.deps.policyRev() }
      );
    }
    return { allowedEvents, allowedSurfaces };
  }

  private pruneSubscriptions(): void {
    const now = Date.now();
    for (const [id, sub] of this.subscriptions) {
      if (now - sub.createdAt > sub.ttlMs) this.subscriptions.delete(id);
    }
  }

  private readSubscriptionEvents(
    subscription: SubscriptionState,
    after: string | undefined,
    limit: number | undefined
  ): {
    cursor: string;
    events: unknown[];
    hasMore: boolean;
    truncated: boolean;
  } {
    if (after === undefined) {
      return {
        cursor: this.eventBuffer.latestCursor(),
        events: [],
        hasMore: false,
        truncated: false,
      };
    }
    const effectiveLimit =
      limit !== undefined
        ? Math.min(limit, subscription.bufferSize)
        : subscription.bufferSize;
    const batch = this.eventBuffer.read({ after, limit: effectiveLimit });
    const matched = batch.events.filter((event) =>
      this.eventAllowed(event, subscription)
    );
    return {
      cursor: batch.cursor,
      events: matched.map((event) => this.publicEvent(event)),
      hasMore: batch.hasMore,
      truncated: batch.truncated,
    };
  }
}
