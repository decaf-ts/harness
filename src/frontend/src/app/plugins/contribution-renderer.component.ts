import {
  Component,
  EnvironmentInjector,
  OnDestroy,
  Type,
  effect,
  inject,
  input,
  reflectComponentType,
  signal,
  viewChild,
  ViewContainerRef,
} from "@angular/core";
import { DecafTranslatePipe, ModelRendererComponent, NgxRenderingEngine } from "@decaf-ts/for-angular";
import type { Model, ModelConstructor } from "@decaf-ts/decorator-validation";
import { Model as DecafModel } from "@decaf-ts/decorator-validation";
import { Logging } from "@decaf-ts/logging";
import type { PluginContribution } from "@decaf-ts/ui-decorators/plugin";
import { asError } from "../utils/errors";
import { ContributionRegistry } from "./contribution-registry";
import type { PluginComponentConstructor } from "./plugin-module-loader";

/**
 * @description Renders one contribution behind an error boundary.
 * @summary Resolves the contribution to a decaf model or Angular component and
 * mounts it through `NgxRenderingEngine` into its own view container. A render
 * failure is contained to this contribution: the outlet keeps the other panels,
 * the shell keeps running, and the failing entry shows a localized fallback.
 * Model contributions go through `ngx-decaf-model-renderer`, so `@uion` handler
 * metadata takes the existing decaf decorator event path.
 * @class DecafContributionComponent
 * @category Client
 */
@Component({
  selector: "decaf-contribution",
  standalone: true,
  imports: [DecafTranslatePipe],
  template: `
    <ng-container #host></ng-container>
    @if (state() === "loading") {
      <p class="decaf-contribution__state" role="status">
        {{ "harness.plugins.contribution.loading" | translate }}
      </p>
    } @else if (state() === "failed") {
      <p class="decaf-contribution__state decaf-contribution__state--error" role="alert">
        {{ "harness.plugins.contribution.failed" | translate }}
      </p>
    }
  `,
  host: {
    class: "decaf-contribution",
  },
})
export class DecafContributionComponent implements OnDestroy {
  private readonly registry = inject(ContributionRegistry);
  private readonly injector = inject(EnvironmentInjector);
  private readonly log = Logging.for("DecafContribution");

  private readonly host = viewChild("host", { read: ViewContainerRef });

  /** Contribution metadata to mount. */
  readonly contribution = input.required<PluginContribution>();

  /** Optional pre-resolved constructor (build-time plugins and samples). */
  readonly component = input<PluginComponentConstructor | undefined>(undefined);

  /** Rendering state shown by the fallback template. */
  readonly state = signal<"ready" | "loading" | "failed">("ready");

  private readonly renderEffect = effect(() => {
    const host = this.host();
    const contribution = this.contribution();
    const explicit = this.component();
    this.registry.changeTick();
    if (!host || !contribution) return;
    this.render(host, contribution, explicit);
  });

  ngOnDestroy(): void {
    this.host()?.clear();
  }

  private render(
    host: ViewContainerRef,
    contribution: PluginContribution,
    explicit?: PluginComponentConstructor,
  ): void {
    host.clear();
    this.state.set("ready");
    const resolved = explicit
      ? { contribution, component: explicit, state: "ready" as const }
      : this.registry.resolve(contribution);
    const constructor = resolved.component;
    if (!constructor) {
      if (resolved.state === "loading") {
        this.state.set("loading");
        return;
      }
      this.state.set("failed");
      if (resolved.error) {
        this.log.warn(
          `Contribution "${contribution.id}" is unavailable: ${
            resolved.error.message
          }`,
        );
      }
      return;
    }

    try {
      if (isModelConstructor(constructor)) {
        this.renderModel(host, constructor, contribution);
      } else {
        this.renderComponent(host, constructor, contribution);
      }
    } catch (error: unknown) {
      host.clear();
      this.state.set("failed");
      this.log.error(
        `Failed to render contribution "${contribution.id}"`,
        asError(error),
      );
    }
  }

  private renderModel(
    host: ViewContainerRef,
    constructor: ModelConstructor<Model>,
    contribution: PluginContribution,
  ): void {
    const props = (contribution as { props?: Record<string, unknown> }).props;
    let instance: Model;
    try {
      instance = new constructor(props);
    } catch {
      instance = new constructor();
    }
    const metadata = reflectComponentType(ModelRendererComponent);
    if (!metadata) {
      throw new Error("Model renderer component metadata is unavailable");
    }
    NgxRenderingEngine.createComponent(
      ModelRendererComponent,
      { model: instance },
      this.injector,
      metadata,
      host,
    );
  }

  private renderComponent(
    host: ViewContainerRef,
    constructor: PluginComponentConstructor,
    contribution: PluginContribution,
  ): void {
    const type = constructor as Type<unknown>;
    const metadata = reflectComponentType(type);
    if (!metadata) {
      throw new Error(
        `Contribution "${contribution.id}" resolved to a class without Angular component metadata`,
      );
    }
    const props = (contribution as { props?: Record<string, unknown> }).props;
    NgxRenderingEngine.createComponent(
      type,
      props ?? {},
      this.injector,
      metadata,
      host,
    );
  }
}

function isModelConstructor(
  constructor: PluginComponentConstructor,
): constructor is ModelConstructor<Model> {
  return (
    typeof constructor === "function" &&
    (constructor as { prototype?: object }).prototype instanceof DecafModel
  );
}
