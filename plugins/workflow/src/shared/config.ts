import { LoggedEnvironment } from "@decaf-ts/logging";

/**
 * @description Environment shape consumed by the workflow plugin
 * @summary Grouped under `workflow` so the block merges into the process
 * environment with `LoggedEnvironment.accumulate`. Each capability can be
 * switched off independently; `skills.ranks` sets the bundled provider
 * precedence (lower wins), and `readonly.writeTools` extends the default
 * write-capable tool names denied to read-only sessions.
 * @interface WorkflowEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowEnvironmentShape {
  workflow: {
    /** Bundled skill filesystem providers. */
    skills: {
      /** Whether any bundled provider is registered. */
      enabled: boolean;
      /** Register the generated pstack tree. */
      pstack: boolean;
      /** Register the vendored cursor-team-kit subset. */
      vendored: boolean;
      /** Register the authored project skills. */
      authored: boolean;
      /** Provider precedence; lower values win the merged catalog. */
      ranks: {
        authored: number;
        pstack: number;
        vendored: number;
      };
    };
    /** Read-only model route catalogue surface. */
    models: {
      /** Register the `pstack_models` tool. */
      enabled: boolean;
    };
    /** Role catalog and persisted role routes. */
    roles: {
      /** Register the `pstack_roles` tool and role service. */
      enabled: boolean;
    };
    /** Subagent delegation (one child per call). */
    subagent: {
      /** Register `pstack_subagent`/`pstack_interrupt` and the delegation service. */
      enabled: boolean;
      /** Maximum delegation depth; children with a deeper path are rejected. */
      maxDepth: number;
      /** When true, child routes must be declared in the role catalog. */
      restrictModels: boolean;
    };
    /** Poteto workflow toggle and prompt section. */
    poteto: {
      /** Register the poteto settings surface and prompt section. */
      enabled: boolean;
      /** Default for sessions without an explicit switch. */
      defaultEnabled: boolean;
      /** Checkpoint reminder cadence defaults. */
      checkpoint: {
        /** Context-window occupancy percentage that starts a checkpoint cycle. */
        contextPercent: number;
        /** User turns after which the first checkpoint fires without pressure. */
        triggerTurns: number;
        /** User turns between reminders after the first checkpoint. */
        repeatTurns: number;
      };
    };
    /** Read-only session posture. */
    readonly: {
      /** Install the tool guard that denies writes in read-only sessions. */
      enabled: boolean;
      /** Additional write-capable tool names as a comma-separated list. */
      writeTools: string;
    };
    /** HTTP surface for roles, catalogue, presets, and poteto settings. */
    surface: {
      /** Mount the `/workflow` controller. */
      enabled: boolean;
    };
  };
}

/**
 * @description Accumulated process environment for the workflow plugin
 * @summary Built from the defaults below through
 * `LoggedEnvironment.accumulate`, so nested `WORKFLOW__...` variables override
 * them. Every capability is enabled; authored skills outrank the generated
 * pstack tree, which outranks the vendored subset; delegation depth is capped
 * at two and the read-only posture additionally denies the harness shell and
 * filesystem write tools.
 * @const WorkflowEnvironment
 * @type {WorkflowEnvironmentShape}
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * import { WorkflowEnvironment } from "@decaf-ts/harness-workflow";
 *
 * console.log(WorkflowEnvironment.workflow.subagent.maxDepth); // 2
 * ```
 */
export const WorkflowEnvironment =
  LoggedEnvironment.accumulate<WorkflowEnvironmentShape>({
    workflow: {
      skills: {
        enabled: true,
        pstack: true,
        vendored: true,
        authored: true,
        ranks: {
          authored: 150,
          pstack: 200,
          vendored: 250,
        },
      },
      models: {
        enabled: true,
      },
      roles: {
        enabled: true,
      },
      subagent: {
        enabled: true,
        maxDepth: 2,
        restrictModels: false,
      },
      poteto: {
        enabled: true,
        defaultEnabled: false,
        checkpoint: {
          contextPercent: 50,
          triggerTurns: 10,
          repeatTurns: 10,
        },
      },
      readonly: {
        enabled: true,
        writeTools: "",
      },
      surface: {
        enabled: true,
      },
    },
  });
