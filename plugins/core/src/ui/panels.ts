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
import type { DcfHarnessOnboardingSettingsService } from "./onboarding/onboarding-settings.service";
import type { DcfHarnessOnboardingAccountService } from "./onboarding/onboarding-account.service";
import type { OnboardingStepHooks, OnboardingStepStatus } from "./onboarding/types";

/** Service of the plugins step loaded with its component, per plugin injector. */
interface PluginsStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessOnboardingPluginsService | null>>;
  loading: Promise<DcfHarnessOnboardingPluginsService> | null;
}

const pluginsStepHolders = new WeakMap<Injector, PluginsStepHolder>();

/** Service of the general-settings step loaded with its component, per plugin injector. */
interface SettingsStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessOnboardingSettingsService | null>>;
  loading: Promise<DcfHarnessOnboardingSettingsService> | null;
}

const settingsStepHolders = new WeakMap<Injector, SettingsStepHolder>();

function settingsStepHolder(injector: Injector): SettingsStepHolder {
  let holder = settingsStepHolders.get(injector);
  if (!holder) {
    holder = { loaded: signal<DcfHarnessOnboardingSettingsService | null>(null), loading: null };
    settingsStepHolders.set(injector, holder);
  }
  return holder;
}

function loadSettingsStep(): Promise<DcfHarnessOnboardingSettingsService> {
  const scope = inject(OnboardingStepScope);
  const holder = settingsStepHolder(inject(Injector));
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= import("./onboarding/onboarding-settings.service").then((module) => {
    const service = scope.get(module.DcfHarnessOnboardingSettingsService);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function closeSettingsStep(): void {
  settingsStepHolder(inject(Injector)).loaded()?.closed();
}

/** Service of the account step loaded with its component, per plugin injector. */
interface AccountStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessOnboardingAccountService | null>>;
  loading: Promise<DcfHarnessOnboardingAccountService> | null;
}

const accountStepHolders = new WeakMap<Injector, AccountStepHolder>();

function accountStepHolder(injector: Injector): AccountStepHolder {
  let holder = accountStepHolders.get(injector);
  if (!holder) {
    holder = { loaded: signal<DcfHarnessOnboardingAccountService | null>(null), loading: null };
    accountStepHolders.set(injector, holder);
  }
  return holder;
}

function loadAccountStep(): Promise<DcfHarnessOnboardingAccountService> {
  const scope = inject(OnboardingStepScope);
  const holder = accountStepHolder(inject(Injector));
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= import("./onboarding/onboarding-account.service").then((module) => {
    const service = scope.get(module.DcfHarnessOnboardingAccountService);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function closeAccountStep(): void {
  accountStepHolder(inject(Injector)).loaded()?.closed();
}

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

/** Step of the onboarding window with the general settings that apply to every workspace. */
@panel({
  id: "core.onboarding-settings",
  pluginId: "core",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.general.title",
  description: "onboarding.general.description",
  order: 25,
  component: "OnboardingSettingsComponent",
})
export class OnboardingSettingsPanel {
  static readonly components = {
    OnboardingSettingsComponent: () =>
      import("./components/onboarding-settings/onboarding-settings.component").then(
        (m) => m.DcfHarnessOnboardingSettingsComponent
      ),
  };

  static readonly hooks: OnboardingStepHooks = {
    complete: () => loadSettingsStep().then((service) => service.complete()),
    closed: () => closeSettingsStep(),
  };
}

/** Last, optional step of the onboarding window: the account of the harness. */
@panel({
  id: "core.account",
  pluginId: "core",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.account.title",
  description: "onboarding.account.description",
  order: 40,
  component: "OnboardingAccountComponent",
  props: { skippable: true },
})
export class OnboardingAccountPanel {
  static readonly components = {
    OnboardingAccountComponent: () =>
      import("./components/onboarding-account/onboarding-account.component").then(
        (m) => m.DcfHarnessOnboardingAccountComponent
      ),
  };

  static readonly hooks: OnboardingStepHooks = {
    complete: () => loadAccountStep().then((service) => service.complete()),
    closed: () => closeAccountStep(),
  };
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
