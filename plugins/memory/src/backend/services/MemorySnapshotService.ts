import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type { MemorySnapshot } from "../../shared/contracts.js";
import {
  DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS,
  MEMORY_QUOTED_RULE,
  MEMORY_SNAPSHOT_GUIDANCE,
  MEMORY_SNAPSHOT_PREFIX,
  escapeQuoted,
  truncateText,
} from "../../shared/defaults.js";
import { MemoryValidationError } from "../../shared/errors.js";
import { LayeredMemoryService } from "./LayeredMemoryService.js";

/**
 * @description Ensure contextual args contain a decaf `Context`
 * @summary Appends a fresh {@link Context} when the caller supplied none.
 * @param {any[]} args - caller-supplied contextual args.
 * @returns {any[]} args guaranteed to contain a context.
 */
function withMemoryContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Rendering configuration for memory snapshots
 * @interface MemorySnapshotConfiguration
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemorySnapshotConfiguration {
  /** Maximum characters rendered into the prompt snapshot. */
  maxCharacters: number;
  /** Render the working-layer files. */
  working: boolean;
  /** Render the project-layer file. */
  project: boolean;
  /** Render the cross-session-layer file. */
  crossSession: boolean;
}

/**
 * @description Render one escaped, bounded memory file envelope
 * @param {string} name - file name shown in the envelope.
 * @param {string} content - unescaped file content.
 * @param {number} maxCharacters - character budget for the content.
 * @returns {string} the `<memory-file>` envelope.
 */
function renderFile(name: string, content: string, maxCharacters: number): string {
  return [
    `<memory-file name="${name}">`,
    truncateText(escapeQuoted(content), maxCharacters),
    "</memory-file>",
  ].join("\n");
}

/**
 * @description Builds and renders bounded memory snapshots for the prompt
 * @summary Registered as `harness-memory-snapshots`. A snapshot is a complete
 * projection of the three layers; rendering wraps every file in a
 * `<memory-file>` envelope and prefixes it with the snapshot, guidance and
 * anti-injection headers, so snapshot text only reaches the prompt as quoted
 * data (binding invariant R2). Each file is capped and the whole output is
 * truncated to the configured maximum.
 * @class MemorySnapshotService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { MemorySnapshotService } from "@decaf-ts/harness-memory";
 *
 * const snapshots = Service.get<MemorySnapshotService>(
 *   "harness-memory-snapshots"
 * );
 * snapshots.configure({ crossSession: false });
 * const snapshot = await snapshots.build("session-1");
 * const promptText = snapshots.render(snapshot);
 * ```
 */
@service("harness-memory-snapshots")
export class MemorySnapshotService extends Service {
  /** Layered memory service snapshots are built from. */
  @service("harness-memory")
  protected memory!: LayeredMemoryService;

  /** Active rendering configuration. */
  private configuration: MemorySnapshotConfiguration = {
    maxCharacters: DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS,
    working: true,
    project: true,
    crossSession: true,
  };

  constructor() {
    super();
  }

  /**
   * @description Merge a partial rendering configuration
   * @summary Unspecified fields keep their current values.
   * @param {Partial<MemorySnapshotConfiguration>} configuration - fields to change.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {void}
   */
  configure(
    configuration: Partial<MemorySnapshotConfiguration>,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withMemoryContext(args), this.configure);
    this.configuration = { ...this.configuration, ...configuration };
    log.info("Configured memory snapshots", this.configuration);
  }

  /**
   * @description Build a snapshot from the layered memory service
   * @param {string} sessionId - session to snapshot.
   * @param {...MaybeContextualArg<any>} args - contextual arguments forwarded to the memory service.
   * @returns {Promise<MemorySnapshot>} the snapshot.
   * @throws {MemoryValidationError} when no session id is supplied.
   */
  async build(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<MemorySnapshot> {
    const { log } = (await this.logCtx(args, "build", true)).for(this.build);
    if (!sessionId) {
      throw new MemoryValidationError("A memory snapshot requires a session id");
    }
    const snapshot = await this.memory.snapshot(sessionId, ...args);
    log.debug("Built memory snapshot", {
      sessionId,
      revision: snapshot.revision,
    });
    return snapshot;
  }

  /**
   * @description Render a snapshot into bounded, quoted prompt text
   * @summary Emits the headers, then the enabled files, and truncates the
   * whole result to the configured maximum. A missing snapshot renders as an
   * empty string.
   * @param {MemorySnapshot | undefined} snapshot - snapshot to render.
   * @param {...MaybeContextualArg<any>} args - contextual arguments for logging.
   * @returns {string} the rendered prompt section, or `""` when there is no snapshot.
   */
  render(
    snapshot: MemorySnapshot | undefined,
    ...args: MaybeContextualArg<any>
  ): string {
    const { log } = this.logCtx(withMemoryContext(args), this.render);
    if (!snapshot) {
      log.debug("No memory snapshot to render");
      return "";
    }
    const perFile = Math.max(
      256,
      Math.floor((this.configuration.maxCharacters - 2_048) / 4)
    );
    const sections: string[] = [
      MEMORY_SNAPSHOT_PREFIX,
      MEMORY_SNAPSHOT_GUIDANCE,
      MEMORY_QUOTED_RULE,
      `Revision: ${snapshot.revision}`,
    ];
    if (this.configuration.working) {
      sections.push(renderFile("USER.md", snapshot.working.userText, perFile));
      sections.push(renderFile("MEMORY.md", snapshot.working.memoryText, perFile));
    }
    if (this.configuration.project) {
      sections.push(renderFile("PROJECT.md", snapshot.project.text, perFile));
    }
    if (this.configuration.crossSession) {
      sections.push(
        renderFile("CROSS-SESSION.md", snapshot.crossSession.text, perFile)
      );
    }
    return truncateText(
      sections.join("\n\n"),
      this.configuration.maxCharacters
    );
  }
}
