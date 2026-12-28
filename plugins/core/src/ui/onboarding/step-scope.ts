/**
 * @module harness-core/ui/onboarding/step-scope
 * @description Lifetime of the onboarding step services: one instance for each plugin injector, created
 * when the step is first used and disposed when the plugin is turned off.
 * @summary The service of a step is still loaded lazily with the component of the step, but it is not
 * a root singleton: the plugin puts this scope in its injector providers, the step component and the
 * lazy panel hooks ask it for the service, and its destruction clears the state and drops the typed key.
 */
import { DestroyRef, EnvironmentInjector, Injectable, inject, runInInjectionContext } from "@angular/core";

/** A step service with the cleanup it gives when its plugin is turned off. */
export interface OnboardingScopedService {
  /** Drops the state and the secrets; called once when the plugin injector is destroyed. */
  dispose?(): void;
  /** Fallback cleanup when the service only has `closed`. */
  closed?(): void;
}

/**
 * @description Per-plugin-injector holder of the onboarding step service
 * @summary Provided by `CorePlugin`, `ProvidersPlugin` and `WorkspacesPlugin` in their injector; the
 * service is constructed in that injector's context (its opening effect dies with the plugin) and
 * disposed when the plugin is turned off, so a plugin that is off makes no request and keeps no state.
 * @class OnboardingStepScope
 * @category Harness UI
 */
@Injectable()
export class OnboardingStepScope {
  private readonly injector = inject(EnvironmentInjector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly instances = new Map<object, OnboardingScopedService>();

  /**
   * @description The service of the step for this plugin injector, created on first use
   * @param {new () => T} type - service class of the step.
   * @return {T} the one instance of this plugin injector.
   * @method
   */
  get<T extends OnboardingScopedService>(type: new () => T): T {
    const existing = this.instances.get(type) as T | undefined;
    if (existing) return existing;
    const instance = runInInjectionContext(this.injector, () => new type());
    this.instances.set(type, instance);
    this.destroyRef.onDestroy(() => {
      this.instances.delete(type);
      try {
        if (instance.dispose) instance.dispose();
        else instance.closed?.();
      } catch {
        // The plugin is going off; a cleanup error must not stop the others.
      }
    });
    return instance;
  }
}
