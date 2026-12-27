import "reflect-metadata";
import { randomUUID, createHash } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { EventBus, type NextHandler } from "../events/EventBus";
import { SessionLogService } from "../session/SessionLogService";
import { AgentLoopService } from "../agent/AgentLoopService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import {
  SKILLS_CHANGE_EVENT,
  SkillRegistryService,
  type SkillCatalogSnapshot,
  type SkillSummary,
} from "./SkillRegistryService";

/**
 * @description Event type appended when the skill catalog changes mid-session
 * @summary Mirrors the upstream `tool-skill` catalog replacement: the durable
 * event carries the replacement catalog, its completeness and initial flag,
 * and a model-facing user message under `payload.message`, so
 * {@link SessionLogService.deriveMessages} projects it into the transcript
 * like any other session event.
 * @const SKILLS_CATALOG_UPDATE_EVENT
 * @category Skills
 */
export const SKILLS_CATALOG_UPDATE_EVENT = "skills/catalog-update";

/**
 * @description Incomplete-discovery warning line added to catalog messages
 * @const SKILL_INCOMPLETE_DISCOVERY_NOTICE
 * @category Skills
 */
export const SKILL_INCOMPLETE_DISCOVERY_NOTICE =
  "Some skills could not be checked. Only confirmed skills are listed; a lower-priority definition of the same name may be selected when a preferred source is unavailable. Discovery will be retried on the next request.";

/**
 * @description Options accepted by the catalog renderers
 * @interface SkillCatalogRenderOptions
 * @category Skills
 */
export interface SkillCatalogRenderOptions {
  /** Whether discovery was complete; defaults to `true`. */
  complete?: boolean;
  /** Maximum normalized description length; defaults to `500`. */
  catalogDescriptionMaxLength?: number;
}

/**
 * @description Payload shape of a durable `skills/catalog-update` event
 * @summary Older replayed events may omit `complete` and `initial`;
 * {@link normalizeSkillCatalogUpdate} fills them with `true` and `false`.
 * @interface SkillCatalogUpdatePayload
 * @category Skills
 */
export interface SkillCatalogUpdatePayload {
  /** SHA-256 digest of the rendered catalog, invocation and completeness. */
  digest: string;
  /** Skill registry revision at publication time. */
  revision: number;
  /** Model-invocable catalog entries, sorted by name. */
  catalog: SkillSummary[];
  /** Whether discovery was complete; absent on older events reads as `true`. */
  complete: boolean;
  /** Whether this is the first catalog event of the session log. */
  initial: boolean;
  /** Durable user-role message carrying the rendered catalog. */
  message: {
    id: string;
    role: "user";
    content: string;
  };
}

/**
 * @description Normalize a replayed `skills/catalog-update` payload
 * @summary Fills `complete` with `true` and `initial` with `false` when an
 * older event payload omitted them, leaving every other field unchanged.
 * @param {Record<string, any>} payload - the stored event payload.
 * @return {SkillCatalogUpdatePayload} the normalized payload view.
 * @function normalizeSkillCatalogUpdate
 * @category Skills
 */
export function normalizeSkillCatalogUpdate(
  payload: Record<string, any> | undefined | null
): SkillCatalogUpdatePayload {
  const record = payload ?? {};
  return {
    ...(record as Record<string, any>),
    digest: String(record["digest"] ?? ""),
    revision: Number(record["revision"] ?? 0),
    catalog: Array.isArray(record["catalog"]) ? record["catalog"] : [],
    complete:
      record["complete"] === undefined ? true : Boolean(record["complete"]),
    initial:
      record["initial"] === undefined ? false : Boolean(record["initial"]),
    message: record["message"],
  } as SkillCatalogUpdatePayload;
}

/**
 * @description Collapse and cap a catalog description to one line
 * @summary Replaces every whitespace run with one space and trims. A
 * description longer than `maxLength` is cut to `maxLength` characters ending
 * in a single ellipsis character.
 * @param {string} description - raw skill description.
 * @param {number} [maxLength] - maximum length; defaults to `500`.
 * @return {string} the normalized one-line description.
 * @function normalizeCatalogDescription
 * @category Skills
 */
export function normalizeCatalogDescription(
  description: string,
  maxLength = 500
): string {
  const normalized = String(description ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const limit = Math.max(1, Math.floor(maxLength));
  if (normalized.length <= limit) return normalized;
  if (limit === 1) return "…";
  return `${normalized.slice(0, limit - 1)}…`;
}

/**
 * @description Digest of a catalog snapshot used to suppress no-op updates
 * @summary Canonicalizes the name, description, source, invocation policy of
 * every catalog entry plus the completeness flag. The revision counter is
 * deliberately excluded, because an invalidation that produces the same
 * catalog must not republish it.
 * @param {Array<SkillSummary>} catalog - the rendered catalog entries.
 * @param {boolean} [complete] - whether discovery was complete; defaults to `true`.
 * @return {string} a SHA-256 digest of the catalog.
 * @function digestSkillCatalog
 * @category Skills
 */
export function digestSkillCatalog(
  catalog: readonly SkillSummary[],
  complete = true
): string {
  const canonical = [
    ...catalog.map((entry) =>
      JSON.stringify([
        entry.name,
        entry.description,
        entry.source,
        entry.invocation?.modelInvocable ?? true,
        entry.invocation?.userInvocable ?? true,
      ])
    ),
    JSON.stringify(["complete", complete]),
  ].join("\n");
  return createHash("sha256").update(canonical).digest("hex");
}

function escapeCatalogText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderCatalogEntries(
  catalog: readonly SkillSummary[],
  options: SkillCatalogRenderOptions
): string[] {
  const maxLength = options.catalogDescriptionMaxLength ?? 500;
  return [...catalog]
    .filter((entry) => entry.invocation?.modelInvocable !== false)
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((entry) => {
      const description = normalizeCatalogDescription(
        entry.description ?? "",
        maxLength
      );
      return `- \`${escapeCatalogText(entry.name)}\`: ${escapeCatalogText(
        description
      )}`;
    });
}

function incompleteNotice(complete: boolean): string[] {
  return complete ? [] : ["", SKILL_INCOMPLETE_DISCOVERY_NOTICE];
}

/**
 * @description Render the initial session skill catalog message
 * @summary Lists the model-invocable entries sorted by name with capped,
 * one-line descriptions. An incomplete snapshot adds the incomplete-discovery
 * warning line; an empty incomplete catalog uses the upstream initial empty
 * text instead of the entry list.
 * @param {Array<SkillSummary>} catalog - the catalog entries to list.
 * @param {SkillCatalogRenderOptions} [options] - completeness and description cap.
 * @return {string} a system-reminder block introducing the available skills.
 * @function renderInitialSkillCatalog
 * @category Skills
 */
export function renderInitialSkillCatalog(
  catalog: readonly SkillSummary[],
  options: SkillCatalogRenderOptions = {}
): string {
  const complete = options.complete !== false;
  const entries = renderCatalogEntries(catalog, options);
  if (entries.length === 0) {
    return [
      "<system-reminder>",
      "No skills could be confirmed in this discovery attempt.",
      "Wait for an updated catalog before calling the `skill` tool. Do not infer skill instructions from an empty catalog.",
      ...incompleteNotice(complete),
      "</system-reminder>",
    ].join("\n");
  }
  return [
    "<system-reminder>",
    "A skill is a reusable set of task-specific instructions. The following skills are available in this session:",
    "",
    "<available_skills>",
    ...entries,
    "</available_skills>",
    ...incompleteNotice(complete),
    "",
    "If the user names a skill, or the task clearly matches a skill's description, call the `skill` tool with the exact skill name before taking task actions. Load all applicable skills, then follow their full instructions. This catalog contains summaries only; do not infer or follow a skill's instructions until it has been loaded.",
    "A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool again for that skill.",
    "</system-reminder>",
  ].join("\n");
}

/**
 * @description Render the replacement catalog message shown to the model
 * @summary Lists the model-invocable entries sorted by name with capped,
 * one-line descriptions under the replacement catalog envelope. An incomplete
 * snapshot adds the incomplete-discovery warning line; an empty catalog
 * retires earlier names with the upstream empty-replacement text.
 * @param {Array<SkillSummary>} catalog - the catalog entries to list.
 * @param {SkillCatalogRenderOptions} [options] - completeness and description cap.
 * @return {string} a system-reminder block replacing earlier catalogs.
 * @function renderSkillCatalogUpdate
 * @category Skills
 */
export function renderSkillCatalogUpdate(
  catalog: readonly SkillSummary[],
  options: SkillCatalogRenderOptions = {}
): string {
  const complete = options.complete !== false;
  const entries = renderCatalogEntries(catalog, options);
  if (entries.length === 0) {
    if (!complete) {
      return [
        "<system-reminder>",
        "No skills could be confirmed in this discovery attempt. Do not use names from earlier skill catalogs.",
        ...incompleteNotice(complete),
        "</system-reminder>",
      ].join("\n");
    }
    return [
      "<system-reminder>",
      "No skills are currently available through the `skill` tool. Do not use names from earlier skill catalogs.",
      "A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool again for that skill.",
      "</system-reminder>",
    ].join("\n");
  }
  return [
    "<system-reminder>",
    "The available skill catalog changed. This complete catalog replaces every earlier available-skills list in this session:",
    ...incompleteNotice(complete),
    "",
    "<available_skills>",
    ...entries,
    "</available_skills>",
    "",
    "Use only names in this replacement catalog. If the user names a listed skill, or the task clearly matches its description, call the `skill` tool with the exact name before acting.",
    "A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool again for that skill.",
    "</system-reminder>",
  ].join("\n");
}

interface PreStepPayload {
  sessionId?: string;
  [key: string]: any;
}

/**
 * @description Republishes the skill catalog into every active session
 * @summary The decaf counterpart to the upstream `tool-skill` pre-step digest
 * check. It subscribes to `skills/change`, keeps one catalog digest per active
 * agent session, and appends a durable `skills/catalog-update` event when the
 * digest changes. On `agent/pre-step` it ensures the session has a catalog
 * before the first request: an initial catalog is appended when any
 * model-invocable skill exists or discovery is incomplete, and nothing is
 * appended for a complete discovery with no model-invocable skill. Whether an
 * event is initial is decided from the session log (the last catalog event),
 * so digests lost on restart or inherited by a fork do not repeat it.
 * @class SkillCatalogPublisher
 * @extends Service
 * @category Skills
 * @example
 * ```typescript
 * const publisher = new SkillCatalogPublisher();
 * const dispose = publisher.initialize();
 * await skills.save("new-skill", "Body text", "project");
 * // the active session now holds a skills/catalog-update event
 * dispose();
 * ```
 */
@service("harness-skill-catalog")
export class SkillCatalogPublisher extends Service {
  /**
   * @description Event bus carrying skill changes and agent lifecycle events
   * @type {EventBus}
   * @category Skills
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  /**
   * @description Skill registry whose catalog is republished
   * @type {SkillRegistryService}
   * @category Skills
   */
  @service("harness-skills")
  protected skills!: SkillRegistryService;

  /**
   * @description Append-only session log receiving the durable updates
   * @type {SessionLogService}
   * @category Skills
   */
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  /**
   * @description Agent loop that owns the active session set
   * @type {AgentLoopService}
   * @category Skills
   */
  @service("harness-agents")
  protected agents!: AgentLoopService;

  private readonly digests = new Map<string, string>();
  private disposers: Array<() => void> = [];
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Subscribe to skill and agent lifecycle events
   * @summary Replaces any earlier subscription and returns an idempotent
   * disposer. `skills/change` refreshes every active session; `agent/created`
   * seeds the new session's digest without publishing; `agent/pre-step`
   * ensures the initial catalog is appended before the first request, through
   * the same serialized queue, and never throws into the turn.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} a disposer that unsubscribes and clears digests.
   * @category Skills
   */
  initialize(...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    this.disposers = [
      this.bus.register(
        SKILLS_CHANGE_EVENT,
        "emit",
        () => {
          void this.enqueue(this.refreshAll(...args));
        },
        ...args
      ),
      this.bus.register(
        "agent/created",
        "emit",
        (payload: { sessionId?: string } | undefined) => {
          const sessionId = payload?.sessionId;
          if (sessionId) void this.enqueue(this.seed(sessionId, ...args));
        },
        ...args
      ),
      this.bus.register<PreStepPayload>(
        "agent/pre-step",
        "waterfall",
        async (payload, next: NextHandler<PreStepPayload>) => {
          const sessionId = payload?.sessionId;
          if (sessionId) {
            try {
              await this.enqueue(this.ensureInitial(sessionId, ...args));
            } catch (error: unknown) {
              log.error(
                `Failed to prepare the skill catalog for session "${sessionId}"`,
                error
              );
            }
          }
          return next();
        },
        ...args
      ),
    ];
    log.info("Skill catalog publisher subscribed to skills/change");
    return () => this.dispose();
  }

  /**
   * @description Refresh every active session's catalog digest
   * @summary Reads the catalog snapshot once, compares its digest to each
   * active session's last digest, and appends one `skills/catalog-update`
   * event per changed session. A session with no prior digest is seeded
   * silently; a complete empty catalog with no prior catalog event is skipped.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when every active session is processed.
   * @category Skills
   */
  async refreshAll(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "refreshAll", true)).for(
      this.refreshAll
    );
    const base = await this.skills.snapshot(...args);
    for (const sessionId of this.agents.sessionIds(...args)) {
      const snapshot = this.snapshotOf(
        base,
        await this.allowedSkills(sessionId, ...args)
      );
      const digest = snapshot.digest;
      const previous = this.digests.get(sessionId);
      if (previous === undefined) {
        this.digests.set(sessionId, digest);
        continue;
      }
      if (previous === digest) continue;
      this.digests.set(sessionId, digest);
      try {
        const last = await this.lastCatalogEvent(sessionId, ...args);
        if (!last && snapshot.catalog.length === 0 && snapshot.complete) {
          continue;
        }
        await this.publish(
          sessionId,
          snapshot,
          !last,
          ...args
        );
      } catch (error: unknown) {
        log.error(
          `Failed to publish the skill catalog update for session "${sessionId}"`,
          error
        );
      }
    }
  }

  /**
   * @description Ensure a session has an up-to-date catalog before a step
   * @summary Reads the session's last catalog event from the log, compares its
   * digest with the current snapshot, and appends an initial catalog when none
   * exists yet (only when model-invocable skills exist or discovery is
   * incomplete) or a replacement when the catalog changed.
   * @param {string} sessionId - the session entering its step.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after any publication and digest update.
   * @category Skills
   */
  async ensureInitial(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const snapshot = await this.buildSnapshot(sessionId, ...args);
    const last = await this.lastCatalogEvent(sessionId, ...args);
    const normalizedLast = last
      ? normalizeSkillCatalogUpdate(last.payload as Record<string, any>)
      : undefined;
    if (normalizedLast) {
      const previousDigest =
        normalizedLast.digest ||
        digestSkillCatalog(
          normalizedLast.catalog ?? [],
          normalizedLast.complete
        );
      if (previousDigest === snapshot.digest) {
        this.digests.set(sessionId, snapshot.digest);
        return;
      }
      this.digests.set(sessionId, snapshot.digest);
      await this.publish(sessionId, snapshot, false, ...args);
      return;
    }
    this.digests.set(sessionId, snapshot.digest);
    if (snapshot.catalog.length === 0 && snapshot.complete) return;
    await this.publish(sessionId, snapshot, true, ...args);
  }

  /**
   * @description Seed the digest for one newly created agent session
   * @param {string} sessionId - the session that became active.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after the digest is recorded.
   * @category Skills
   */
  async seed(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.digests.has(sessionId)) return;
    const snapshot = await this.buildSnapshot(sessionId, ...args);
    this.digests.set(sessionId, snapshot.digest);
  }

  /**
   * @description Read the last digest recorded for a session
   * @param {string} sessionId - the session to inspect.
   * @return {string | undefined} the digest, or undefined when not seeded.
   * @category Skills
   */
  digestFor(sessionId: string): string | undefined {
    return this.digests.get(sessionId);
  }

  private async buildSnapshot(
    sessionId: string | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{
    catalog: SkillSummary[];
    complete: boolean;
    digest: string;
  }> {
    const snapshot = await this.skills.snapshot(...args);
    return this.snapshotOf(
      snapshot,
      sessionId ? await this.allowedSkills(sessionId, ...args) : undefined
    );
  }

  private snapshotOf(
    snapshot: SkillCatalogSnapshot,
    allowed?: readonly string[]
  ): {
    catalog: SkillSummary[];
    complete: boolean;
    digest: string;
  } {
    const chosen = allowed ? new Set(allowed) : undefined;
    const maxLength = this.skills.preferences().catalogDescriptionMaxLength;
    const catalog = snapshot.skills
      .filter(
        (entry) =>
          entry.invocation.modelInvocable &&
          (!chosen || chosen.has(entry.name))
      )
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((entry) => ({
        ...entry,
        description: normalizeCatalogDescription(entry.description, maxLength),
      }));
    return {
      catalog,
      complete: snapshot.complete,
      digest: digestSkillCatalog(catalog, snapshot.complete),
    };
  }

  private async allowedSkills(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<readonly string[] | undefined> {
    try {
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      if (profiles && typeof profiles.skillsForSession === "function") {
        return await profiles.skillsForSession(sessionId, ...args);
      }
    } catch {
      // A registry without agent profiles leaves every skill available.
    }
    return undefined;
  }

  private async lastCatalogEvent(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ payload: Record<string, any> } | undefined> {
    const history = await this.sessions.history(sessionId, ...args);
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const event = history[index];
      if (event.type === SKILLS_CATALOG_UPDATE_EVENT) {
        return { payload: event.payload as Record<string, any> };
      }
    }
    return undefined;
  }

  private async publish(
    sessionId: string,
    snapshot: {
      catalog: SkillSummary[];
      complete: boolean;
      digest: string;
    },
    initial: boolean,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "publish", true)).for(
      this.publish
    );
    const maxLength = this.skills.preferences().catalogDescriptionMaxLength;
    const content = initial
      ? renderInitialSkillCatalog(snapshot.catalog, {
          complete: snapshot.complete,
          catalogDescriptionMaxLength: maxLength,
        })
      : renderSkillCatalogUpdate(snapshot.catalog, {
          complete: snapshot.complete,
          catalogDescriptionMaxLength: maxLength,
        });
    const message = {
      id: `skill-catalog-${randomUUID()}`,
      role: "user" as const,
      content,
    };
    await this.sessions.append(
      sessionId,
      SKILLS_CATALOG_UPDATE_EVENT,
      {
        digest: snapshot.digest,
        revision: this.skills.revisionNumber(...args),
        catalog: snapshot.catalog,
        complete: snapshot.complete,
        initial,
        message,
      },
      ...args
    );
    log.info(`Published skill catalog update for session "${sessionId}"`, {
      digest: snapshot.digest,
      skills: snapshot.catalog.length,
      complete: snapshot.complete,
      initial,
    });
  }

  private enqueue(task: Promise<void>): Promise<void> {
    const run = this.queue.then(
      () => task,
      () => task
    );
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.digests.clear();
  }
}
