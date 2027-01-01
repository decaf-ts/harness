/**
 * @description Registers the `inbox` control surface for pending questions, notices and mark-read actions.
 */
import {
  controlError,
  createHandle,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  argOrTarget,
  guardedHandler,
  handleId,
  hostService,
  objectSchema,
} from "./helpers.js";

const LIST_ARGS: ControlJsonSchema = objectSchema({
  status: { type: "string", enum: ["unread", "read"] },
  category: { type: "string" },
  kind: { type: "string" },
  session: { type: "string" },
  limit: { type: "integer", minimum: 1, maximum: 50 },
});

function iso(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function interactionTitle(snapshot: Record<string, any>): string {
  const payload = snapshot.payload ?? {};
  if (typeof payload.title === "string" && payload.title) return payload.title;
  if (Array.isArray(payload.questions) && payload.questions.length > 0) {
    const first = payload.questions[0];
    if (first && typeof first.prompt === "string" && first.prompt) {
      return first.prompt;
    }
  }
  if (typeof payload.tool === "string" && payload.tool) return payload.tool;
  if (typeof snapshot.reason === "string" && snapshot.reason) {
    return snapshot.reason;
  }
  return String(snapshot.kind ?? "interaction");
}

const listHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const status =
    typeof args.status === "string" ? args.status.trim().toLowerCase() : undefined;
  const category =
    typeof args.category === "string" && args.category.trim()
      ? args.category.trim().toLowerCase()
      : undefined;
  const kind =
    typeof args.kind === "string" && args.kind.trim()
      ? args.kind.trim()
      : undefined;
  const session =
    typeof args.session === "string" && args.session.trim()
      ? args.session.trim()
      : typeof context.session === "string"
        ? context.session
        : undefined;
  const limit =
    typeof args.limit === "number" && args.limit > 0
      ? Math.min(Math.floor(args.limit), 50)
      : 20;
  const items: Array<Record<string, unknown>> = [];
  const seenRefs = new Set<string>();
  const add = (item: Record<string, unknown>): void => {
    const ref = String(item.ref);
    if (seenRefs.has(ref)) return;
    seenRefs.add(ref);
    items.push(item);
  };
  const wantsInteractions =
    !category || category === "interaction";
  if (wantsInteractions && status !== "read") {
    const interactions = hostService("harness-interactions");
    if (interactions && typeof interactions.listPending === "function") {
      let pending: Array<Record<string, any>>;
      try {
        pending = (await interactions.listPending(session)) as Array<Record<string, any>>;
      } catch {
        pending = [];
      }
      for (const snapshot of pending) {
        const ref = createHandle("interaction", String(snapshot.id));
        if (kind && kind !== snapshot.kind && !String(snapshot.kind).includes(kind)) {
          continue;
        }
        add({
          ref,
          id: snapshot.id,
          kind: snapshot.kind ?? "interaction",
          category: "interaction",
          title: interactionTitle(snapshot),
          ...(snapshot.sessionId ? { sessionId: snapshot.sessionId } : {}),
          createdAt: iso(snapshot.createdAt),
          status: "pending",
        });
        if (items.length >= limit * 2) break;
      }
    }
  }
  const inbox = hostService("harness-inbox-projection");
  if (inbox && typeof inbox.list === "function") {
    const filter: Record<string, unknown> = {};
    if (status === "unread" || status === "read") filter.status = status;
    if (category) filter.category = category;
    if (kind) filter.kind = kind;
    if (session) filter.sessionId = session;
    filter.limit = Math.max(limit * 2, 50);
    let views: Array<Record<string, any>>;
    try {
      views = (await inbox.list(filter)) as Array<Record<string, any>>;
    } catch {
      views = [];
    }
    for (const view of views) {
      const ref =
        view.category === "interaction" && view.refId
          ? createHandle("interaction", String(view.refId))
          : createHandle("inbox", String(view.id));
      add({
        ref,
        id: view.id,
        kind: view.kind ?? "inbox",
        category: view.category ?? "other",
        title: view.title ?? view.kind ?? "inbox",
        ...(view.sessionId ? { sessionId: view.sessionId } : {}),
        createdAt: iso(view.occurredAt),
        status: view.status ?? "unread",
      });
      if (items.length >= limit * 2) break;
    }
  }
  const sliced = items
    .sort((left, right) =>
      String(left.createdAt).localeCompare(String(right.createdAt))
    )
    .slice(0, limit);
  return { items: sliced, count: sliced.length };
});

const markReadHandler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const id = argOrTarget(args, ["id", "ref"], context.target);
  if (!id) {
    throw controlError("VALIDATION", "inbox.markRead requires an item id or ref");
  }
  const inbox = hostService("harness-inbox-projection");
  if (!inbox || typeof inbox.markRead !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "inbox service is unavailable", {
      service: "harness-inbox-projection",
    });
  }
  const updated = await inbox.markRead(id);
  return {
    ref: createHandle("inbox", id),
    id,
    status: updated?.status ?? "read",
  };
});

/**
 * @description Registers the inbox control surface
 * @summary Exposes `inbox.list` (merges pending interactions with the inbox
 * projection into a bounded, deduplicated list) and `inbox.markRead` (marks one
 * item read without answering or cancelling approvals), the `inbox.list` query
 * and the `inbox.changed` event declaration. `inbox.list` is exposed as the
 * curated `/pending [questions]` command and voice phrases about pending items.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the inbox surface.
 * @function registerInboxProvider
 * @category Control
 */
export function registerInboxProvider(control: ControlService): () => void {
  return control.registerSurface(
    {
      id: "inbox",
      title: "Inbox and pending questions",
      version: 1,
      tags: ["control"],
      ops: {
        "inbox.list": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary: "List inbox items such as pending questions and notices",
          args: LIST_ARGS,
          command: { name: "pending", title: "Pending", hint: "[questions]" },
          phrases: [
            "show me the pending questions i have",
            "what needs my attention",
          ],
          backing: { type: "provider", provider: "harness-inbox-projection" },
        },
        "inbox.markRead": {
          kind: "execute",
          risk: "write",
          tier: "app",
          version: 1,
          summary: "Mark one inbox item read (never answers or cancels approvals)",
          args: objectSchema({ id: { type: "string" }, ref: { type: "string" } }),
          backing: { type: "provider", provider: "harness-inbox-projection" },
        },
      },
      queries: {
        "inbox.list": {
          version: 1,
          summary: "List inbox items such as pending questions and notices",
          risk: "read",
          tier: "read",
          args: LIST_ARGS,
          backing: { type: "provider", provider: "harness-inbox-projection" },
        },
      },
      events: {
        "inbox.changed": {
          version: 1,
          summary: "Inbox projection changed",
          payload: "InboxDelta",
          risk: "read",
          tier: "read",
        },
      },
    },
    {
      ops: {
        "inbox.list": listHandler,
        "inbox.markRead": markReadHandler,
      },
      queries: { "inbox.list": listHandler },
      events: { "inbox.changed": () => undefined },
    }
  );
}

export { handleId };
