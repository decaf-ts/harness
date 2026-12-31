/**
 * @module harness-webhook/backend/workflowRule
 * @description Webhook rule that hands a verified GitHub delivery to the workflow triggers.
 * @summary Builds one workflow event from a signed GitHub delivery and lets the
 * workflow trigger owner decide whether it starts a workflow. The rule answers
 * `null`: it creates no session of its own.
 */
import type {
  VerifiedWebhookDelivery,
  WebhookRule,
} from "../shared/contracts.js";

/** Longest text kept for a field of an event, except the body. */
const TEXT_MAX = 300;

/** Longest text kept for the body of an issue, pull request or release. */
const BODY_MAX = 4000;

/** The event name that only checks the entry and starts nothing. */
const PING_EVENT = "ping";

/** Prefix of a branch ref of `push`. */
const HEADS_PREFIX = "refs/heads/";

/**
 * @description The workflow event a GitHub delivery becomes
 * @interface WorkflowTriggerEvent
 * @category Plugins
 */
export interface WorkflowTriggerEvent {
  /** Unique for one delivery: `github:<source>:<deliveryId>`. */
  readonly id: string;
  /** Always `github`. */
  readonly kind: "github";
  /** One line saying what arrived. */
  readonly text: string;
  /** Event, action, repository, branch and the bounded `github` facts. */
  readonly data: Record<string, unknown>;
}

/**
 * @description The part of the workflow trigger owner the rule needs
 * @interface WorkflowTriggerSink
 * @category Plugins
 */
export interface WorkflowTriggerSink {
  /**
   * Receive an event and start the workflows that wait for it.
   * @param {WorkflowTriggerEvent} event - what happened.
   * @return {Promise<void>} resolves when every matching trigger was handled.
   */
  fire(event: WorkflowTriggerEvent): Promise<void>;
}

function valueText(value: unknown, max = TEXT_MAX): string | undefined {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

function valueNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function objectOf(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function branchOf(
  eventName: string,
  payload: Record<string, unknown>
): string | undefined {
  if (eventName === "push") {
    const ref = valueText(payload.ref);
    if (ref === undefined) return undefined;
    return ref.startsWith(HEADS_PREFIX) ? ref.slice(HEADS_PREFIX.length) : ref;
  }
  const pullRequest = objectOf(payload.pull_request);
  if (pullRequest) {
    const base = objectOf(pullRequest.base);
    const ref = valueText(base?.ref);
    if (ref !== undefined) return ref;
  }
  if (eventName === "workflow_run") {
    const run = objectOf(payload.workflow_run);
    return valueText(run?.head_branch);
  }
  return undefined;
}

function githubFacts(
  eventName: string,
  action: string | undefined,
  repository: string | undefined,
  branch: string | undefined,
  payload: Record<string, unknown>
): Record<string, string | number> {
  const subject =
    objectOf(payload.pull_request) ??
    objectOf(payload.issue) ??
    objectOf(payload.release);
  const sender = objectOf(payload.sender);
  const facts: Record<string, string | number> = {};
  const put = (key: string, value: string | number | undefined): void => {
    if (value !== undefined) facts[key] = value;
  };
  put("event", valueText(eventName));
  put("action", valueText(action));
  put("repository", valueText(repository));
  put("branch", valueText(branch));
  put("sender", valueText(sender?.login));
  put("title", valueText(subject?.title));
  put("body", valueText(subject?.body, BODY_MAX));
  put("url", valueText(subject?.html_url));
  put("number", valueNumber(subject?.number));
  return facts;
}

function eventOf(
  delivery: Readonly<VerifiedWebhookDelivery<"github">>
): WorkflowTriggerEvent | undefined {
  const eventName = valueText(delivery.event?.name);
  if (!eventName || eventName === PING_EVENT) return undefined;
  const payload = objectOf(delivery.event.payload) ?? {};
  const action = valueText(payload.action);
  const repository = valueText(objectOf(payload.repository)?.full_name);
  const branch = branchOf(eventName, payload);
  const data: Record<string, unknown> = { event: eventName };
  if (action !== undefined) data.action = action;
  if (repository !== undefined) data.repository = repository;
  if (branch !== undefined) data.branch = branch;
  data.github = githubFacts(eventName, action, repository, branch, payload);
  const suffix = action ? ` ${action}` : "";
  const where = repository ? ` in ${repository}` : "";
  return {
    id: `github:${delivery.source}:${delivery.deliveryId}`,
    kind: "github",
    text: `GitHub: ${eventName}${suffix}${where}`.slice(0, TEXT_MAX),
    data,
  };
}

/**
 * @description Build the webhook rule that hands GitHub deliveries to the workflows
 * @summary The rule keeps the plugin free of host imports: it turns the delivery
 * into one event (no `ping`), awaits `fire` and answers `null`, so it waits for
 * no run and creates no session.
 * @param {WorkflowTriggerSink} triggers - the workflow trigger owner.
 * @returns {WebhookRule<"github">} the rule `workflow-triggers`.
 * @function workflowTriggerRule
 * @category Plugins
 */
export function workflowTriggerRule(
  triggers: WorkflowTriggerSink
): WebhookRule<"github"> {
  return {
    id: "workflow-triggers",
    kind: "github",
    async run(delivery, signal) {
      signal.throwIfAborted();
      const event = eventOf(delivery);
      if (!event) return null;
      await triggers.fire(event);
      return null;
    },
  };
}
