/**
 * @module harness-core/ui/panels
 * @description The panels the core plugin gives to the slots it owns or takes part in, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { Injector, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT } from "./onboarding/slot";
import { OnboardingStepScope } from "./onboarding/step-scope";
import type { DcfHarnessOnboardingPluginsService } from "./onboarding/onboarding-plugins.service";
import type { OnboardingStepHooks, OnboardingStepStatus } from "./onboarding/types";

/** Service of the plugins step loaded with its component, per plugin injector. */
interface PluginsStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessOnboardingPluginsService | null>>;
  loading: Promise<DcfHarnessOnboardingPluginsService> | null;
}

const pluginsStepHolders = new WeakMap<Injector, PluginsStepHolder>();

function pluginsStepHolder(injector: Injector): PluginsStepHolder {
  let holder = pluginsStepHolders.get(injector);
  if (!holder) {
    holder = { loaded: signal<DcfHarnessOnboardingPluginsService | null>(null), loading: null };
    pluginsStepHolders.set(injector, holder);
  }
  return holder;
}

function loadPluginsStep(): Promise<DcfHarnessOnboardingPluginsService> {
  const scope = inject(OnboardingStepScope);
  const holder = pluginsStepHolder(inject(Injector));
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= import("./onboarding/onboarding-plugins.service").then((module) => {
    const service = scope.get(module.DcfHarnessOnboardingPluginsService);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function pluginsStatus(): Signal<OnboardingStepStatus | null> {
  const holder = pluginsStepHolder(inject(Injector));
  void loadPluginsStep().catch(() => undefined);
  return computed(() => holder.loaded()?.status() ?? null);
}

/** Plugins step of the onboarding window: lists the plugins of the manifests and turns on the chosen ones. */
@panel({
  id: "core.onboarding",
  pluginId: "core",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.plugins.title",
  description: "onboarding.plugins.description",
  order: 20,
  component: "OnboardingPluginsComponent",
})
export class OnboardingPluginsPanel {
  static readonly components = {
    OnboardingPluginsComponent: () =>
      import("./components/onboarding-plugins/onboarding-plugins.component").then(
        (m) => m.DcfHarnessOnboardingPluginsComponent
      ),
  };

  static readonly hooks: OnboardingStepHooks = {
    complete: () => loadPluginsStep().then((service) => service.complete()),
    status: () => pluginsStatus(),
  };
}
