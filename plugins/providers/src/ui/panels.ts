/**
 * @module harness-providers/ui/panels
 * @description The first step of the onboarding window, the default provider, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { Injector, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT, OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingStepAction, OnboardingStepHooks, OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
import type { DcfHarnessProvidersOnboardingService } from "./services/onboarding.service";

/** Service of the provider step loaded with its component, per plugin injector. */
interface ProviderStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessProvidersOnboardingService | null>>;
  loading: Promise<DcfHarnessProvidersOnboardingService> | null;
}

const providerStepHolders = new WeakMap<Injector, ProviderStepHolder>();

function providerStepHolder(injector: Injector): ProviderStepHolder {
  let holder = providerStepHolders.get(injector);
  if (!holder) {
    holder = { loaded: signal<DcfHarnessProvidersOnboardingService | null>(null), loading: null };
    providerStepHolders.set(injector, holder);
  }
  return holder;
}

function loadProviderStep(): Promise<DcfHarnessProvidersOnboardingService> {
  const scope = inject(OnboardingStepScope);
  const holder = providerStepHolder(inject(Injector));
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= import("./services/onboarding.service").then((module) => {
    const service = scope.get(module.DcfHarnessProvidersOnboardingService);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function providerAction(): Signal<OnboardingStepAction | null> {
  const holder = providerStepHolder(inject(Injector));
  void loadProviderStep().catch(() => undefined);
  return computed(() => holder.loaded()?.action() ?? null);
}

function providerStatus(): Signal<OnboardingStepStatus | null> {
  const holder = providerStepHolder(inject(Injector));
  void loadProviderStep().catch(() => undefined);
  return computed(() => holder.loaded()?.status() ?? null);
}

function closeProviderStep(): void {
  const holder = providerStepHolder(inject(Injector));
  holder.loaded()?.closed();
}

/** Step of the onboarding window that connects the default provider; it is required. */
@panel({
  id: "providers.onboarding",
  pluginId: "providers",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.provider.title",
  description: "onboarding.provider.description",
  order: 10,
  component: "OnboardingComponent",
  props: { required: true },
})
export class ProvidersOnboardingPanel {
  static readonly components = {
    OnboardingComponent: () =>
      import("./components/onboarding/onboarding.component").then((m) => m.DcfHarnessProvidersOnboardingComponent),
  };
  static readonly hooks: OnboardingStepHooks = {
    complete: () => loadProviderStep().then((service) => service.complete()),
    action: () => providerAction(),
    status: () => providerStatus(),
    closed: () => closeProviderStep(),
  };
}
