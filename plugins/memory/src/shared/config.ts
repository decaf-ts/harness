import { Environment } from "@decaf-ts/logging";
import {
  DEFAULT_MEMORY_RECALL_LIMIT,
  DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS,
  DEFAULT_MEMORY_VIEW_BUDGET,
  DEFAULT_MEMORY_WORKING_MAX_CHARACTERS,
  DEFAULT_MEMORY_WORKING_MAX_ENTRIES,
} from "./constants";

/**
 * @description Environment shape consumed by the memory plugin
 * @summary Grouped under `memory` so nested `MEMORY__...` variables override
 * the defaults through `Environment.accumulate` (for example
 * `MEMORY__VIEW__MAX_PROJECTION_CHARACTERS`). Every layer, the View, snapshots,
 * prompt sections, the two tools and the skill provider are separately gated.
 * @interface MemoryEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-memory
 */
export interface MemoryEnvironmentShape {
  memory: {
    /** Master switch for the plugin. */
    enabled: boolean;
    /** Working-layer settings. */
    working: {
      /** Enable the in-process working layer. */
      enabled: boolean;
      /** Maximum working entries held per session. */
      maxEntries: number;
      /** Maximum characters projected from the working layer. */
      maxCharacters: number;
    };
    /** Project-layer settings. */
    project: {
      /** Enable the persisted project layer. */
      enabled: boolean;
    };
    /** Cross-session-layer settings. */
    crossSession: {
      /** Enable the persisted cross-session layer. */
      enabled: boolean;
    };
    /** Recall settings. */
    recall: {
      /** Default result limit for recall calls. */
      defaultLimit: number;
    };
    /** Snapshot rendering settings. */
    snapshot: {
      /** Enable snapshot rendering. */
      enabled: boolean;
      /** Maximum characters rendered into the prompt snapshot. */
      maxCharacters: number;
    };
    /** View composition settings. */
    view: {
      /** Enable View composition. */
      enabled: boolean;
      /** Scenario label passed to the strategy. */
      scenario: string;
      /** Maximum characters of eagerly projected memory. */
      maxProjectionCharacters: number;
      /** Maximum routes a View may offer. */
      maxRoutes: number;
      /** Maximum action offers a View may expose. */
      maxActions: number;
      /** Maximum evidence items per route call. */
      maxEvidenceResults: number;
      /** Maximum evidence characters per route call. */
      maxEvidenceCharacters: number;
    };
    /** Prompt-section settings. */
    prompts: {
      /** Register the snapshot-history guidance section. */
      snapshotHistory: boolean;
      /** Register the routing guidance section. */
      routing: boolean;
    };
    /** Model-tool settings. */
    tools: {
      /** Register the `mnemon_view_route` tool. */
      viewRoute: boolean;
      /** Register the `mnemon_view_action` tool. */
      viewAction: boolean;
    };
    /** Skill-provider settings. */
    skills: {
      /** Register the memory-backed skill provider. */
      enabled: boolean;
      /** Allow the memory-backed skill evolution surface (rename/merge). */
      evolution: boolean;
      /** Optional filesystem root exposed as the custom skill layer. */
      customRoot: string;
    };
  };
}

/**
 * @description Accumulated environment configuration for the memory plugin
 * @summary Lazily resolves the `memory` group from `Environment.accumulate`,
 * falling back to the values in `src/defaults.ts`. Read it from the bundle, not
 * from ad-hoc `process.env` access.
 * @const MemoryEnvironment
 * @type {MemoryEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * import { MemoryEnvironment } from "@decaf-ts/harness-memory";
 *
 * if (MemoryEnvironment.memory.view.enabled) {
 *   console.log(MemoryEnvironment.memory.view.maxRoutes);
 * }
 * ```
 */
export const MemoryEnvironment = Environment.accumulate<MemoryEnvironmentShape>({
  memory: {
    enabled: true,
    working: {
      enabled: true,
      maxEntries: DEFAULT_MEMORY_WORKING_MAX_ENTRIES,
      maxCharacters: DEFAULT_MEMORY_WORKING_MAX_CHARACTERS,
    },
    project: {
      enabled: true,
    },
    crossSession: {
      enabled: true,
    },
    recall: {
      defaultLimit: DEFAULT_MEMORY_RECALL_LIMIT,
    },
    snapshot: {
      enabled: true,
      maxCharacters: DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS,
    },
    view: {
      enabled: true,
      scenario: "agent-turn",
      ...DEFAULT_MEMORY_VIEW_BUDGET,
    },
    prompts: {
      snapshotHistory: true,
      routing: true,
    },
    tools: {
      viewRoute: true,
      viewAction: true,
    },
    skills: {
      enabled: true,
      evolution: true,
      customRoot: "",
    },
  },
});
