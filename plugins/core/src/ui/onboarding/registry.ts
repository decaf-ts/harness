/**
 * @module harness-core/ui/onboarding/registry
 * @description Registry of the onboarding steps: turns the panels of the slot into the ordered pages of the window.
 * @summary A panel whose plugin is off (`injector` null) gives no step. The window names no plugin: the steps come
 * only from this registry, ordered by the `order` of their panels.
 */
import { computed, signal } from "@angular/core";
import type { PluginPanel } from "../plugin/panels";
import { ONBOARDING_STEP_SLOT } from "./slot";
import type { OnboardingStepHooks, OnboardingStepProps } from "./types";

/** One step of the onboarding window, from the panel its plugin registered. */
export interface OnboardingStep {
  /** Id of the panel, for example `providers.onboarding`. */
  readonly id: string;
  /** Lower comes first. */
  readonly order: number;
  /** Translation key of the title of the step. */
  readonly title: string;
  /** Translation key of the text of the step. */
  readonly description: string;
  /** What the window does with the step: skippable, required. */
  readonly props: OnboardingStepProps;
  /** Functions the window calls for the step, in the injector of its plugin. */
  readonly hooks?: OnboardingStepHooks;
  /** The panel as the plugin registered it. */
  readonly panel: PluginPanel;
}

/** Reads the step props of a panel, keeping only the flags the contract declares. */
function stepProps(value: unknown): OnboardingStepProps {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    ...(raw["skippable"] === true ? { skippable: true } : {}),
    ...(raw["required"] === true ? { required: true } : {}),
  };
}

/**
 * @description Turns one panel of the slot into a step
 * @param {PluginPanel} entry - a panel registered for the slot `onboarding.step`.
 * @return {OnboardingStep | undefined} the step, or `undefined` when the slot is another one or its plugin is off.
 * @function onboardingStepOf
 */
export function onboardingStepOf(entry: PluginPanel): OnboardingStep | undefined {
  const { panel } = entry;
  if (panel.slot !== ONBOARDING_STEP_SLOT) return undefined;
  if (entry.injector === null || entry.injector === undefined) return undefined;
  return {
    id: panel.id,
    order: typeof panel.order === "number" && Number.isFinite(panel.order) ? panel.order : Number.MAX_SAFE_INTEGER,
    title: panel.title ?? panel.label ?? "",
    description: panel.description ?? "",
    props: stepProps(panel.props),
    ...(entry.hooks ? { hooks: entry.hooks as OnboardingStepHooks } : {}),
    panel: entry,
  };
}

/**
 * @description Orders the panels of the slot into the pages of the window
 * @summary The order is the `order` of each panel, then its id; panels of another slot or of a plugin that is
 * off give no page.
 * @param {readonly PluginPanel[]} entries - panels given to the owner of the slot.
 * @return {readonly OnboardingStep[]} the steps, in the order the window shows them.
 * @function onboardingStepsOf
 */
export function onboardingStepsOf(entries: readonly PluginPanel[]): readonly OnboardingStep[] {
  return entries
    .map(onboardingStepOf)
    .filter((step): step is OnboardingStep => step !== undefined)
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
}

/** Panels registered for the step slot, in any order and including those of a plugin that is off. */
const registered = signal<readonly PluginPanel[]>([]);

/** The panels registered for the slot `onboarding.step`, as they arrive. */
export const onboardingStepPanels = registered.asReadonly();

/**
 * @description Adds a panel of the slot to the registry
 * @summary A panel of the same id replaces the previous one (its plugin turned on or off). The steps of the
 * window are {@link onboardingSteps}, which order them and drop the ones of a plugin that is off.
 * @param {PluginPanel} entry - panel of the slot, as the owner of the slot got it.
 * @return {() => void} disposer that takes this exact registration back.
 * @function registerOnboardingStep
 */
export function registerOnboardingStep(entry: PluginPanel): () => void {
  registered.update((list) => [...list.filter((existing) => existing.panel.id !== entry.panel.id), entry]);
  return () => registered.update((list) => list.filter((existing) => existing !== entry));
}

/** The steps of the window, ordered by the `order` of their panels. */
export const onboardingSteps = computed<readonly OnboardingStep[]>(() => onboardingStepsOf(registered()));
