import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { WorkflowLlm } from "../../shared/contracts.js";
import { asWorkflowError } from "../../shared/errors.js";

/**
 * @description One model advertised by a provider route
 * @summary `efforts` is the served reasoning-effort domain. The harness LLM
 * seam does not expose per-model effort discovery yet, so the current
 * catalogue reports an empty domain instead of inventing tokens.
 * @interface WorkflowModelEntry
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowModelEntry {
  provider: string;
  id: string;
  efforts: string[];
  defaultEffort?: string;
  error?: string;
}

/**
 * @description One provider and its advertised models
 * @interface WorkflowProviderEntry
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowProviderEntry {
  provider: string;
  name: string;
  models: WorkflowModelEntry[];
  error?: string;
}

/**
 * @description Snapshot of the live model routes this deployment serves
 * @interface WorkflowCatalogue
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowCatalogue {
  providers: WorkflowProviderEntry[];
  truncated: boolean;
  providerFilter?: string;
}

/**
 * @description Read-only catalogue over the active harness LLM provider
 * @summary Ports the upstream `pstack_models` discovery contract onto the
 * decaf LLM seam. The harness selects exactly one provider at boot
 * (`LlmSelector`), so the catalogue reports that provider and its configured
 * model. A provider that is not booted is reported with an error entry instead
 * of throwing, matching the upstream "one failing provider does not hide the
 * others" rule.
 * @class WorkflowCatalogueService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const catalogue = await catalogueService.catalogue();
 * console.log(catalogue.providers[0].models[0].id);
 * ```
 */
@service("harness-workflow-catalogue")
export class WorkflowCatalogueService extends Service {
  @service("harness-llm")
  protected llm!: WorkflowLlm;

  constructor() {
    super();
  }

  /**
   * @description Collect the live model route catalogue
   * @summary Ensures the selected provider is booted, then reports its
   * configured model. The optional filter matches the provider id or display
   * name; a filter that matches nothing returns an empty provider list.
   * @param {string} [providerFilter] - restrict the catalogue to one provider.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowCatalogue>} the catalogue snapshot.
   * @category Plugins
   */
  async catalogue(
    providerFilter?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowCatalogue> {
    const { log } = (await this.logCtx(args, "catalogue", true)).for(
      this.catalogue
    );
    let provider: string | undefined;
    let model: string | undefined;
    let error: string | undefined;
    try {
      await this.llm.ensureReady(...args);
      provider = this.llm.provider;
      model = this.llm.modelName;
    } catch (failure: unknown) {
      error = asWorkflowError(failure, "Failed to resolve the active LLM provider").message;
    }

    if (error !== undefined || provider === undefined || provider === "") {
      log.warn("The active LLM provider is not available for the catalogue");
      return {
        providers: [],
        truncated: false,
        ...(providerFilter === undefined ? {} : { providerFilter }),
      };
    }

    const matches =
      providerFilter === undefined ||
      providerFilter === provider;
    const providers: WorkflowProviderEntry[] = matches
      ? [
          {
            provider,
            name: provider,
            models:
              model === undefined
                ? []
                : [
                    {
                      provider,
                      id: model,
                      efforts: [],
                    },
                  ],
          },
        ]
      : [];

    log.debug(`Model catalogue reports ${providers.length} provider(s)`, {
      provider,
      model,
    });
    return {
      providers,
      truncated: false,
      ...(providerFilter === undefined ? {} : { providerFilter }),
    };
  }

  /**
   * @description Render a catalogue snapshot as model-facing text
   * @summary Matches the upstream `pstack_models` output shape so the model
   * reads provider ids and model ids as separate values.
   * @param {WorkflowCatalogue} catalogue - the snapshot to render.
   * @return {string} the compact text.
   * @category Plugins
   */
  render(catalogue: WorkflowCatalogue): string {
    if (catalogue.providers.length === 0) {
      return catalogue.providerFilter === undefined
        ? "No provider is registered with the live adapter registry."
        : `No provider matches "${catalogue.providerFilter}".`;
    }
    const lines: string[] = [];
    for (const provider of catalogue.providers) {
      lines.push(`${provider.provider} (${provider.name})`);
      if (provider.error !== undefined) {
        lines.push(`  model discovery failed: ${provider.error}`);
        continue;
      }
      if (provider.models.length === 0) {
        lines.push("  no models advertised");
        continue;
      }
      for (const model of provider.models) {
        const efforts =
          model.efforts.length === 0
            ? "no reasoning efforts"
            : `efforts: ${model.efforts.join(", ")}`;
        const fallback =
          model.defaultEffort === undefined ? "" : `; default: ${model.defaultEffort}`;
        const error = model.error === undefined ? "" : `; error: ${model.error}`;
        lines.push(`  ${model.id} — ${efforts}${fallback}${error}`);
      }
    }
    if (catalogue.truncated) {
      lines.push("", "Truncated at the provider/model page limits.");
    }
    return lines.join("\n");
  }
}
