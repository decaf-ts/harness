/**
 * @module harness-core/ui/onboarding/onboarding-plugins.service
 * @description Rules of the plugins step of the onboarding window: which plugins it lists, what the switches
 * start at, and turning on or off only what differs from the present state.
 * @summary It reads the plugin statuses from {@link DcfHarnessNoticesService}, which carries the onboarding
 * block of each manifest also while the plugin is off. Moving a switch changes only the choice; Next calls
 * {@link complete}, which asks the server for one plugin at a time and keeps the page if one is refused.
 * Its instance is held by `OnboardingStepScope` of the core plugin injector and dies with the plugin.
 */
import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { ONBOARDING_DONE } from "../../shared/constants/general";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { DcfHarnessNoticesService } from "../services/notices.service";
import type {
  HarnessPluginOnboardingText,
  HarnessPluginOnboardingView,
} from "../services/notices.service";
import { DcfHarnessOnboardingService } from "./onboarding.service";
import type { OnboardingStepStatus } from "./types";

/** Direction of a plugin change: turned on or turned off. */
export type OnboardingPluginDirection = "on" | "off";

/** One plugin the plugins step lists, with the state of its switch. */
export interface OnboardingPluginRow {
  /** Manifest id, for example `terminal`. */
  readonly id: string;
  /** Package name, the one the server takes to turn it on or off. */
  readonly name: string;
  /** Name of the plugin, in both languages of the manifest. */
  readonly title: HarnessPluginOnboardingText;
  /** One line of what the plugin does, in both languages of the manifest. */
  readonly description?: HarnessPluginOnboardingText;
  /** The plugin has a switch; without it the plugin is information only. */
  readonly optional: boolean;
  /** Position of the switch: the choice of the person, or the state the plugin starts in. */
  readonly selected: boolean;
  /** Whether the plugin is on now. */
  readonly enabled: boolean;
  /** Why this plugin failed in the last Next: its direction. */
  readonly error?: OnboardingPluginDirection;
}

/** A plugin change working now. */
interface WorkingPlugin {
  readonly name: string;
  readonly direction: OnboardingPluginDirection;
}

/**
 * @description Rules of the plugins step of the onboarding window
 * @class DcfHarnessOnboardingPluginsService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessOnboardingPluginsService {
  private readonly notices = inject(DcfHarnessNoticesService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly onboarding = inject(DcfHarnessOnboardingService, { optional: true });
  private lastOpening = -1;

  constructor() {
    effect(() => {
      // Every opening of the window is a new one: switches, failures and work start empty.
      const opening = this.onboarding?.opening();
      if (opening === undefined) return;
      untracked(() => {
        if (opening === this.lastOpening) return;
        this.lastOpening = opening;
        this.reset();
      });
    });
  }

  /** Switch position chosen by the person, by package name. */
  private readonly choices = signal<Readonly<Record<string, boolean>>>({});
  /** State the server answered after turning a plugin on or off here, by package name. */
  private readonly actual = signal<Readonly<Record<string, boolean>>>({});
  /** Plugin that failed in the last Next, by package name, with the direction tried. */
  private readonly failures = signal<Readonly<Record<string, OnboardingPluginDirection>>>({});
  private readonly working = signal<WorkingPlugin | null>(null);

  /** Whether the onboarding window was already finished: its switches then show only what is on. */
  private readonly finished = computed(() => (this.preferences.general()?.onboarding ?? "") === ONBOARDING_DONE);

  /**
   * Plugins listed by the step, by the `order` of their manifests: information-only plugins that are on,
   * and the optional ones. A plugin with no onboarding block is not listed.
   */
  readonly rows = computed<readonly OnboardingPluginRow[]>(() => {
    const finished = this.finished();
    const choices = this.choices();
    const actual = this.actual();
    const failures = this.failures();
    const listed: Array<readonly [number, OnboardingPluginRow]> = [];
    for (const status of this.notices.statuses()) {
      const block = status.onboarding;
      if (!block) continue;
      const name = status.name;
      const enabled = actual[name] ?? status.enabled === true;
      const optional = block.optional === true;
      if (!optional && !enabled) continue;
      const selected = optional ? (choices[name] ?? (enabled || (!finished && block.selected === true))) : enabled;
      listed.push([
        typeof block.order === "number" ? block.order : Number.MAX_SAFE_INTEGER,
        {
          id: status.id ?? name,
          name,
          title: block.title,
          ...(block.description ? { description: block.description } : {}),
          optional,
          selected,
          enabled,
          ...(failures[name] ? { error: failures[name] } : {}),
        },
      ]);
    }
    return listed
      .sort(([leftOrder, left], [rightOrder, right]) => leftOrder - rightOrder || left.id.localeCompare(right.id))
      .map(([, row]) => row);
  });

  /** Information-only plugins that are on, by the order of their manifests. */
  readonly information = computed<readonly OnboardingPluginRow[]>(() =>
    this.rows().filter((row) => !row.optional)
  );

  /** Optional plugins, with a switch, by the order of their manifests. */
  readonly optional = computed<readonly OnboardingPluginRow[]>(() =>
    this.rows().filter((row) => row.optional)
  );

  /** Optional plugins whose choice differs from their state: what Next turns on or off. */
  readonly pending = computed<readonly OnboardingPluginRow[]>(() =>
    this.optional().filter((row) => row.selected !== row.enabled)
  );

  /** Plugin being turned on or off now, or `null`. */
  readonly workingPlugin = this.working.asReadonly();

  /** Status line of the step while a plugin is turned on or off. */
  readonly status = computed<OnboardingStepStatus | null>(() => {
    const working = this.working();
    if (!working) return null;
    const block = this.blockOf(working.name);
    const name = this.text(block?.title);
    const key = working.direction === "on" ? "onboarding.plugins.status.on" : "onboarding.plugins.status.off";
    const text = this.translate ? this.translate.instant(key, { name }) : `${key}: ${name}`;
    return { kind: "busy", text };
  });

  /**
   * @description Moves a switch: only the choice changes, the server is called by {@link complete}
   * @param {string} name - package name of the plugin.
   * @param {boolean} selected - position chosen.
   * @return {void}
   * @method
   */
  toggle(name: string, selected: boolean): void {
    this.choices.update((all) => ({ ...all, [name]: selected }));
    if (this.failures()[name]) {
      this.failures.update((all) => {
        const next = { ...all };
        delete next[name];
        return next;
      });
    }
  }

  /**
   * @description Gate of Next on the plugins step: turns on and off, one at a time, only what differs
   * @summary A plugin the server refuses does not stop the others; the page stays when any failed, with the
   * reason under each refused row. Next again asks only for what still differs.
   * @return {Promise<boolean>} true when every plugin asked ended in the state chosen.
   * @method
   */
  async complete(): Promise<boolean> {
    if (this.working()) return false;
    const failures: Record<string, OnboardingPluginDirection> = {};
    for (const row of this.pending()) {
      const direction: OnboardingPluginDirection = row.selected ? "on" : "off";
      this.working.set({ name: row.name, direction });
      try {
        const answer = await this.notices.setPluginEnabled(row.name, row.selected);
        const enabled = answer?.enabled === true;
        this.actual.update((all) => ({ ...all, [row.name]: enabled }));
        if (enabled !== row.selected) failures[row.name] = direction;
      } catch {
        failures[row.name] = direction;
      } finally {
        this.working.set(null);
      }
    }
    this.failures.set(failures);
    const first = this.optional().find((row) => failures[row.name]);
    if (first) this.onboarding?.requestFocus(`[data-testid="onboarding-plugin-${first.id}"] input[role="switch"]`);
    return Object.keys(failures).length === 0;
  }

  /**
   * @description The plugin was turned off: forget choices, failures and work in progress
   * @return {void}
   * @method
   */
  dispose(): void {
    this.reset();
  }

  /** Starts the step again: no choice, no failure, nothing working. */
  reset(): void {
    this.choices.set({});
    this.actual.set({});
    this.failures.set({});
    this.working.set(null);
  }

  private blockOf(name: string): HarnessPluginOnboardingView | undefined {
    return this.notices.statuses().find((status) => status.name === name)?.onboarding;
  }

  /** Text of the manifest in the language of the interface; English when it has none. */
  private text(value: HarnessPluginOnboardingText | undefined): string {
    if (!value) return "";
    const language = this.preferences.general()?.language || this.translate?.currentLang || "en";
    return language === "pt" ? (value.pt ?? value.en) : value.en;
  }
}
