import "reflect-metadata";
import { randomUUID, createHash } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context.js";
import { EventBus } from "../events/EventBus.js";
import { SessionLogService } from "../session/SessionLogService.js";
import { AgentLoopService } from "../agent/AgentLoopService.js";
import {
  SKILLS_CHANGE_EVENT,
  SkillRegistryService,
  type SkillSummary,
} from "./SkillRegistryService.js";

/**
 * @description Event type appended when the skill catalog changes mid-session
 * @summary Mirrors the upstream `tool-skill` catalog replacement: the durable
 * event carries the replacement catalog and a model-facing user message under
 * `payload.message`, so {@link SessionLogService.deriveMessages} projects it
 * into the transcript like any other session event.
 * @const SKILLS_CATALOG_UPDATE_EVENT
 * @category Skills
 */
export const SKILLS_CATALOG_UPDATE_EVENT = "skills/catalog-update";

/**
 * @description Digest of a catalog snapshot used to suppress no-op updates
 * @summary Canonicalizes the name, description, and source of every catalog
 * entry. The revision counter is deliberately excluded, because a provider
 * invalidation that produces the same catalog must not republish it.
 * @param {Array<SkillSummary>} catalog - the current catalog.
 * @return {string} a SHA-256 digest of the catalog.
 * @function digestSkillCatalog
 * @category Skills
 */
export function digestSkillCatalog(catalog: readonly SkillSummary[]): string {
  const canonical = catalog
    .map((entry) =>
      JSON.stringify([entry.name, entry.description, entry.source])
    )
    .join("\n");
  return createHash("sha256").update(canonical).digest("hex");
}

function escapeCatalogText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * @description Render the replacement catalog message shown to the model
 * @param {Array<SkillSummary>} catalog - the current catalog.
 * @return {string} a system-reminder block replacing earlier catalogs.
 * @function renderSkillCatalogUpdate
 * @category Skills
 */
export function renderSkillCatalogUpdate(
  catalog: readonly SkillSummary[]
): string {
  const entries = catalog.map(
    (entry) =>
      `- \`${escapeCatalogText(entry.name)}\`: ${escapeCatalogText(entry.description ?? "")}`
  );
  return [
    "<system-reminder>",
    "The available skill catalog changed. This complete catalog replaces every earlier available-skills list in this session:",
    "",
    "<available_skills>",
    ...(entries.length ? entries : ["(no skills available)"]),
    "</available_skills>",
    "",
    entries.length
      ? "Use only names in this replacement catalog. If the user names a listed skill, or the task clearly matches its description, call the `skill` tool with the exact name before acting."
      : "No skills are currently available through the `skill` tool. Do not use names from earlier skill catalogs.",
    "A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the `skill` tool again for that skill.",
    "</system-reminder>",
  ].join("\n");
}

/**
 * @description Republishes the skill catalog into every active session
 * @summary The decaf counterpart to the upstream `tool-skill` pre-step digest
 * check. It subscribes to `skills/change`, keeps one catalog digest per active
 * agent session, and appends a durable `skills/catalog-update` event when the
 * digest changes. A session's digest is seeded when its agent is created, so a
 * newly created skill refreshes an existing conversation instead of waiting for
 * the next turn or a restart.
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
   * @description Event bus carrying skill changes and agent creation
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
   * seeds the new session's digest without publishing.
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
          this.enqueue(this.refreshAll(...args));
        },
        ...args
      ),
      this.bus.register(
        "agent/created",
        "emit",
        (payload: { sessionId?: string } | undefined) => {
          const sessionId = payload?.sessionId;
          if (sessionId) this.enqueue(this.seed(sessionId, ...args));
        },
        ...args
      ),
    ];
    log.info("Skill catalog publisher subscribed to skills/change");
    return () => this.dispose();
  }

  /**
   * @description Refresh every active session's catalog digest
   * @summary Reads the catalog once, compares it to each active session's last
   * digest, and appends one `skills/catalog-update` event per changed session.
   * A session with no prior digest is seeded silently.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when every active session is processed.
   * @category Skills
   */
  async refreshAll(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "refreshAll", true)).for(
      this.refreshAll
    );
    const catalog = await this.skills.catalog(...args);
    const digest = digestSkillCatalog(catalog);
    for (const sessionId of this.agents.sessionIds(...args)) {
      const previous = this.digests.get(sessionId);
      if (previous === undefined) {
        this.digests.set(sessionId, digest);
        continue;
      }
      if (previous === digest) continue;
      this.digests.set(sessionId, digest);
      try {
        await this.publish(sessionId, digest, catalog, ...args);
      } catch (error: unknown) {
        log.error(
          `Failed to publish the skill catalog update for session "${sessionId}"`,
          error
        );
      }
    }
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
    const catalog = await this.skills.catalog(...args);
    this.digests.set(sessionId, digestSkillCatalog(catalog));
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

  private async publish(
    sessionId: string,
    digest: string,
    catalog: readonly SkillSummary[],
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "publish", true)).for(
      this.publish
    );
    const message = {
      id: `skill-catalog-${randomUUID()}`,
      role: "user" as const,
      content: renderSkillCatalogUpdate(catalog),
    };
    await this.sessions.append(
      sessionId,
      SKILLS_CATALOG_UPDATE_EVENT,
      {
        digest,
        revision: this.skills.revisionNumber(...args),
        catalog,
        message,
      },
      ...args
    );
    log.info(`Published skill catalog update for session "${sessionId}"`, {
      digest,
      skills: catalog.length,
    });
  }

  private enqueue(task: Promise<void>): void {
    this.queue = this.queue.then(
      () => task,
      () => task
    );
  }

  private dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.digests.clear();
  }
}
