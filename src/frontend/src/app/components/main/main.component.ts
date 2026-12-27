/**
 * @module app/components/main/main.component
 * @description Renders the settings content currently bound to the page `main` slot.
 * @summary Receives the `model`, `title` and `plugin` inputs: each group is a card
 * with its title above, drawn from the model through the library model renderer, a component-backed section (`providers`) through
 * `NgComponentOutlet`, the translated not-found or error state with a Retry button, or the
 * library spinner while loading. The model's own `enabled` field drives the installed plugin
 * status; changes call the plugin enable/disable endpoint. It knows nothing about routes or the
 * plugin registry.
 * @class MainComponent
 * @memberOf module:app/components/main/main.component
 */
import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterEveryRender,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { Type } from "@angular/core";
import { Model } from "@decaf-ts/decorator-validation";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfCrudFieldComponent,
  DcfCrudFormComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { HarnessApiClient } from "../../services/harness-api.client";
import type { HarnessPluginStatus } from "../../services/harness-api.client";
import { PageService } from "../../services/page.service";
import { HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsFormComponent,
  DcfHarnessSettingsPageComponent,
  DcfHarnessSettingsSaveQueueService,
  DcfHarnessSettingsStateService,
  DcfHarnessSettingsSwitchComponent,
  settingsFailureReason,
  withinLimit,
} from "@decaf-ts/harness-core/ui";
import {
  validationFieldForMessage,
} from "@decaf-ts/harness/shared";
import {
  changedFields,
  fromLeaves,
  leafName,
  leavesOf,
} from "../../utils/settings-values";

import type {
  SettingsRefresh,
  SettingsToggle,
} from "../settings-menu/settings-menu.component";
import type { PluginSettingsEntry } from "../../pages/settings/plugin-settings.registry";
import { SectionHandler, type SectionSave } from "./section.handler";
import type { IMainTheme } from "./main.theme";
import { mainTheme } from "./main.theme";

/** Minimal FormControl contract used to refresh a row and attach server validation errors to it. */
interface SettingsFieldControl {
  value: unknown;
  readonly invalid: boolean;
  setValue(value: unknown): void;
  errors: Record<string, unknown> | null;
  setErrors(
    errors: Record<string, unknown> | null,
    options?: { emitEvent?: boolean }
  ): void;
  markAsTouched(options?: { onlySelf?: boolean }): void;
}

/** Function that persists the values of one settings section. */
type SettingsSave = NonNullable<PluginSettingsEntry["save"]>;

/** Buttons of the settings form while a save is in progress: Update shows a loader. */
const SAVING_BUTTONS = { submit: { icon: "loader-2" } };

/** Page name holding the settings sections with a save in progress, by section key. */
const SAVING = "settings-saving";

/** Page name holding the plugins with a toggle in progress, by plugin name. */
const TOGGLING = "settings-toggling";

/** Structural view of the renderer session owned by the library renderer directive. */
interface RendererSessionHost {
  ownedSession?: {
    componentRefs?: readonly {
      instance: unknown;
      setInput(name: string, value: unknown): void;
    }[];
    formGroup?: {
      get?(path: string): unknown;
      controls?: Record<string, { get?(path: string): unknown }>;
      getRawValue?(): Record<string, unknown>;
    };
  };
}

/** One tab of the section on screen: its title and the page keys of the sections in it. */
interface MainTab {
  readonly title: string;
  readonly pages: readonly string[];
}

/** Reader of `@uielement` metadata that the decorators add to `Model` at run time. */
interface UiMetadata {
  uiElementOf(model: unknown, field: string): { props?: Record<string, unknown> } | undefined;
}

@Dynamic()
@Component({
  selector: "app-main",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsPageComponent,
    DcfHarnessSettingsSwitchComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
    NgTemplateOutlet,
  ],
  templateUrl: "./main.component.html",
  providers: [DcfHarnessSettingsStateService],
  host: { "[attr.aria-busy]": "saving() || null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainComponent {
  /** The save queue the settings sections share. */
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  /** Whether the plugin of the section is on, for the parts of the core drawn here. */
  private readonly state = inject(DcfHarnessSettingsStateService);
  /** Saves the sections, and tells the user, as every settings screen does. */
  private readonly handler = new SectionHandler({
    send: ({ save, values, changed }) => save(this.api, values, this.preferences, changed),
    saved: (save) => this.finishSave(save),
    refused: (reason, save) => this.showRefusal(reason, save),
    allows: ({ section }) => this.resolvedSection() !== section || this.pluginOn(),
  });
  /** Page-scoped property store publishing the settings model. */
  private readonly pageService = inject(PageService);
  /** REST client used to toggle the selected plugin. */
  private readonly api = inject(HarnessApiClient);
  /** Renderer whose render session owns the settings form group. */
  private readonly renderer = viewChild(DcfRendererComponent);
  /** Shared preferences store for the settings-backed groups. */
  private readonly preferences = inject(HarnessPreferencesService);

  /** Tailwind class slots of the component. */
  readonly theme: IMainTheme = mainTheme;

  /** Form drawn for every settings model: one settings item per field. */
  protected readonly settingsForm = DcfHarnessSettingsFormComponent;

  /** Whether each change is saved on its own, without an Update button. */
  protected readonly autosave = computed<boolean>(() => {
    const key = this.model();
    return typeof key === "string" && !!this.pageService.select<boolean>(key, "autosave")();
  });

  /** Property the settings menu published for this section, when `model` carries a page key. */
  private published<T>(name: string): T | undefined {
    const key = this.model();
    return typeof key === "string" ? this.pageService.select<T>(key, name)() : undefined;
  }

  /** Render globals of the model renderer: an editable form and what it draws. */
  protected readonly renderGlobals = computed<Record<string, unknown>>(() => ({
    operation: "update",
    autosave: this.autosave(),
    fields: this.formFields(),
    gate: this.published<string>("gate"),
  }));

  /** Names of the fields to draw. In the section of a plugin `enabled` is the row of the page, never a field of the form. */
  private readonly formFields = computed<readonly string[] | undefined>(() => {
    const fields = this.published<readonly string[]>("fields");
    const model = this.resolvedModel();
    if (fields || !model || !this.published<boolean>("switchable")) return fields;
    return (Model.getAttributes(model.constructor as never) as string[]).filter((field) => field !== "enabled");
  });

  /** Title over the card of the section, when it is one group among others. */
  protected readonly heading = computed(() => this.published<string>("heading"));

  /** Title over the card of the component drawn under the form. */
  protected readonly belowHeading = computed(() => this.published<string>("belowHeading"));

  /** Renderer event handlers: the submit action calls the page's save function. */
  protected readonly renderHandlers: Record<
    string,
    (event: unknown, data?: unknown) => Promise<void>
  > = {
    [ComponentEventNames.Submit]: (
      _event: unknown,
      data?: unknown
    ): Promise<void> =>
      this.handleSubmit((data ?? {}) as Record<string, unknown>),
  };

  /**
   * Model rendered by `main`, or the page key whose `model` property in {@link PageService} is
   * rendered; `undefined` while it has not arrived yet.
   */
  readonly model = input<Model | string | undefined>();

  /** Heading of the page, or the page key whose `title` property in {@link PageService} holds it. */
  readonly title = input<string | undefined>();

  /**
   * Installed plugin status of the selected plugin, or the page key whose `plugin` property in
   * {@link PageService} holds it; `undefined` when the plugin is not installed.
   */
  readonly plugin = input<HarnessPluginStatus | string | undefined>();

  readonly page = input<string>("settings");

  /** Whether it is the content of a tab: it draws its cards without the page around them. */
  readonly embedded = input(false);

  /** Whether it draws nothing while loading: another section of the tab shows the spinner. */
  readonly quiet = input(false);

  /** Host element, used to reach the submit button drawn by the library form. */
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Whether the submit button had the focus when a save disabled it. */
  private refocusSubmit = false;

  /** Field currently carrying a server validation error, or `null`. */
  private serverErrorField: string | null = null;

  /** Resolved model, reading the page store when `model` carries a page key. */
  protected readonly resolvedModel = computed<Model | undefined>(() => {
    const value = this.model();
    return typeof value === "string"
      ? this.pageService.select<Model>(value, "model")()
      : value;
  });

  /** Resolved card title, reading the page store when `title` carries a page key. */
  protected readonly resolvedTitle = computed<string | undefined>(() => {
    const value = this.title();
    return typeof value === "string"
      ? this.pageService.select<string>(value, "title")()
      : value;
  });

  /** Resolved plugin status, reading the page store when `plugin` carries a page key. */
  protected readonly resolvedPlugin = computed<HarnessPluginStatus | undefined>(
    () => {
      const value = this.plugin();
      return typeof value === "string"
        ? this.pageService.select<HarnessPluginStatus>(value, "plugin")()
        : value;
    }
  );

  /** Settings load state published through the page store (`loading` | `notFound` | `error`). */
  protected readonly resolvedState = computed<string | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<string>(key, "state")()
      : undefined;
  });

  /** Translation key saying what the plugin of an `off` section does. */
  protected readonly resolvedAbout = computed<string | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<string>(key, "about")()
      : undefined;
  });

  /** Error message published with the `error` state, when present. */
  protected readonly resolvedError = computed<string | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<string>(key, "error")()
      : undefined;
  });

  /** Retry closure published with the `error` state, re-running the failed load. */
  protected readonly resolvedRetry = computed<
    (() => void | Promise<void>) | undefined
  >(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<() => void | Promise<void>>(key, "retry")()
      : undefined;
  });

  /** Component-backed section published through the page store (`providers`). */
  protected readonly resolvedComponent = computed<Type<unknown> | undefined>(
    () => {
      const key = this.model();
      return typeof key === "string"
        ? this.pageService.select<Type<unknown>>(key, "component")()
        : undefined;
    }
  );

  /** Tabs of the section, when it has them: each one is an embedded `app-main`. */
  protected readonly resolvedTabs = computed<readonly MainTab[] | undefined>(
    () => {
      const key = this.model();
      return typeof key === "string"
        ? this.pageService.select<readonly MainTab[]>(key, "tabs")()
        : undefined;
    }
  );

  /** Open tab: the one the route asks for, until the user picks another. */
  protected readonly activeTab = linkedSignal<number>(() => {
    const key = this.model();
    this.resolvedTabs();
    return typeof key === "string"
      ? (this.pageService.select<number>(key, "activeTab")() ?? 0)
      : 0;
  });

  /** Component drawn over a model-backed form, in the same card, when the entry has one. */
  protected readonly resolvedAbove = computed<Type<unknown> | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<Type<unknown>>(key, "above")()
      : undefined;
  });

  /**
   * Component drawn in a card under a model-backed form (for example the Files extras), when the entry has
   * one and the plugin that serves it is on.
   */
  protected readonly resolvedBelow = computed<Type<unknown> | undefined>(() => {
    const key = this.model();
    if (this.resolvedPlugin()?.enabled === false) return undefined;
    return typeof key === "string"
      ? this.pageService.select<Type<unknown>>(key, "below")()
      : undefined;
  });

  /** Inputs handed to the component-backed section through `NgComponentOutlet`. */
  protected readonly resolvedComponentInputs = computed<
    Record<string, unknown> | undefined
  >(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<Record<string, unknown>>(
          key,
          "componentInputs"
        )()
      : undefined;
  });

  /**
   * Whether the section on screen brings its own heading and card: its layout model says so with a
   * static `ownCard`. The states `main` draws itself have the heading of the page and a card.
   */
  protected readonly ownCard = computed<boolean>(
    () =>
      !!this.resolvedComponent() &&
      !this.resolvedState() &&
      !!(this.resolvedComponentInputs()?.["model"]?.constructor as { ownCard?: boolean } | undefined)?.ownCard
  );

  /** Persists the submitted values, reading the page store when `model` carries a page key. */
  private readonly resolvedSave = computed<SettingsSave | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<SettingsSave>(key, "save")()
      : undefined;
  });

  /** Key of the section on screen, reading the page store by page key. */
  private readonly resolvedSection = computed<string | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<string>(key, "section")()
      : undefined;
  });

  /**
   * Whether the section on screen has a save in progress: from the submit until the save and its
   * refresh have settled. It is kept in the page store, so it survives leaving and returning.
   */
  protected readonly saving = computed<boolean>(() => {
    const section = this.resolvedSection();
    return !!section && !!this.pageService.select<boolean>(SAVING, section)();
  });

  /** Refreshes the published section after a save, reading the page store by page key. */
  private readonly resolvedReload = computed<
    ((saved: Record<string, unknown>) => Promise<void>) | undefined
  >(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<
          (saved: Record<string, unknown>) => Promise<void>
        >(key, "reload")()
      : undefined;
  });

  /** Last refresh written into the form. */
  private lastRefresh: SettingsRefresh | undefined;

  /** Latest refreshes published after a save, oldest first, reading the page store by page key. */
  private readonly resolvedRefresh = computed<readonly SettingsRefresh[] | undefined>(
    () => {
      const key = this.model();
      return typeof key === "string"
        ? this.pageService.select<readonly SettingsRefresh[]>(key, "refreshed")()
        : undefined;
    }
  );

  /** Result of the last plugin toggle, reading the page store by page key. */
  private readonly resolvedToggle = computed<SettingsToggle | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<SettingsToggle>(key, "toggled")()
      : undefined;
  });

  /**
   * Model handed to the renderer, with its `enabled` field reflecting the installed plugin
   * status when the model declares that field. The status is read untracked: a new instance makes the
   * renderer rebuild the form, so a later toggle writes only the `enabled` field.
   */
  protected readonly renderModel = computed<Model | undefined>(() => {
    const model = this.resolvedModel();
    if (!model) return undefined;
    const plugin = untracked(this.resolvedPlugin);
    if (!plugin || !("enabled" in model)) return model;
    const ModelCtor = model.constructor as new () => Model;
    return Object.assign(
      new ModelCtor(),
      model as unknown as Record<string, unknown>,
      {
        enabled: plugin.enabled,
      }
    );
  });

  /** Whether a toggle of the plugin of the section is on its way. */
  protected readonly toggling = computed(() => {
    const plugin = this.resolvedPlugin();
    return !!plugin && !!this.pageService.select<boolean>(TOGGLING, plugin.name)();
  });

  /** The sections of the tabs this component draws. */
  private readonly sections = viewChildren(forwardRef(() => MainComponent));

  /** Whether a toggle of a plugin shown on this screen waits for its result: nothing in it can be used then. */
  protected readonly locked = computed<boolean>(
    () => this.toggling() || this.sections().some((section) => section.toggling())
  );

  /** Section whose switch gets the focus back once its toggle ends. */
  private refocusToggle: { section: string | undefined } | undefined;

  /** Whether the section may be changed: off only with the plugin it belongs to, not with one its form switches. */
  private readonly pluginOn = computed(() => !this.published<boolean>("switchable") || this.resolvedPlugin()?.enabled !== false);

  constructor() {
    effect(() => this.state.on.set(this.pluginOn()));
    // The row of the plugin goes in the first card. Not for one that is always on, nor while the page has only a message.
    effect(() => {
      const plugin = this.resolvedPlugin();
      const drawn = !!this.resolvedModel() || (this.ownCard() && !!this.published<boolean>("switchable"));
      const row = plugin && !plugin.locked && drawn && this.published<boolean>("switchable");
      const busy = this.toggling();
      this.state.switch.set(row ? { busy, toggle: (on) => this.toggle(on) } : null);
    });
    effect(() => {
      this.resolvedModel();
      this.resolvedSection();
      this.clearServerFieldError();
      untracked(() => this.handler.forget());
    });
    effect(() => {
      const refreshes = this.resolvedRefresh();
      if (!refreshes) return;
      untracked(() => {
        const applied = this.lastRefresh ? refreshes.indexOf(this.lastRefresh) : -1;
        for (const refresh of refreshes.slice(applied + 1)) this.refreshFields(refresh);
        this.lastRefresh = refreshes[refreshes.length - 1];
      });
    });
    effect(() => {
      const toggle = this.resolvedToggle();
      if (toggle)
        untracked(() => {
          if (this.resolvedModel() === toggle.model)
            this.setFieldValue("enabled", toggle.enabled);
        });
    });
    // After every render: the form is mounted later than the state it has to show, and the library
    // releases its submit gate when a submit completes.
    afterEveryRender({
      write: () => {
        this.gateSubmit();
        this.syncFieldVisibility();
        this.restoreSwitchFocus();
      },
    });
  }

  /** Turns the plugin of the section on or off, one change at a time. */
  protected toggle(on: boolean): void {
    const plugin = this.resolvedPlugin();
    if (!plugin || this.pageService.select<boolean>(TOGGLING, plugin.name)()) return;
    // Locking the screen takes the focus away.
    if (document.activeElement === this.switchControl()) this.refocusToggle = { section: this.resolvedSection() };
    void this.applyPluginEnabled(plugin, on);
  }

  /** The switch of the plugin, when it is on screen. */
  private switchControl(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector<HTMLInputElement>('input[name="enabled"]');
  }

  /** Gives the focus back to the switch once the screen is released, unless the user focused something else. */
  private restoreSwitchFocus(): void {
    if (!this.refocusToggle || this.toggling()) return;
    const control = this.switchControl();
    if (!control || control.disabled) return;
    if (this.refocusToggle.section === this.resolvedSection() && document.activeElement === document.body) control.focus();
    this.refocusToggle = undefined;
  }

  /**
   * Routes renderer events: only a change of the model's `enabled` field toggles the plugin. A
   * plugin accepts one toggle at a time: another click is ignored, and the switch shows the
   * resulting status when the toggle ends.
   * @param {unknown} event - Event bubbled through the renderer's `listenEvent` output.
   * @returns {void}
   */
  protected handleRendererEvent(event: unknown): void {
    const payload = event as {
      name?: unknown;
      value?: unknown;
      event?: unknown;
    } | null;
    if (payload?.name === "commitEvent") {
      this.commit();
      return;
    }
    if (!payload || payload.name !== "changeEvent") return;
    const target = (
      payload.event as { target?: { name?: unknown } } | null | undefined
    )?.target;
    if (target?.name !== "enabled") {
      this.syncFieldVisibility();
      // A list has no native change event that the form could hear. A text field has one, when it is left.
      const typed =
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type !== "checkbox");
      if (this.autosave() && !typed) this.commit();
      return;
    }
    this.toggle(payload.value === true || String(payload.value) === "true");
  }

  /**
   * Saves the submitted form values through the page's save function, then refreshes the values of
   * the mounted form. A failed save keeps the form and what the user typed. A section accepts one
   * save at a time: a submit while one is in progress is ignored.
   */
  private async handleSubmit(values: Record<string, unknown>): Promise<void> {
    const save = this.resolvedSave();
    const section = this.resolvedSection();
    const model = this.resolvedModel();
    if (!save || !section || !model || this.saving()) return;
    this.pageService.set(SAVING, { [section]: true });
    // With `autosave` an error stays until the value it is about is saved or changed.
    this.clearServerFieldError();
    this.handler.forget();
    try {
      await this.handler.saveNow({ section, save, model, values, submitted: this.fieldValues(Object.keys(model)) });
    } finally {
      this.pageService.clear(SAVING, section);
    }
  }

  /**
   * Saves what changed in a section with `autosave`. An invalid field shows its error and keeps its
   * last value in what is sent, so it does not hold the others. Values changed while a save is in
   * progress are sent after it; they are read now, so leaving the page does not lose them.
   * @returns {void}
   */
  protected commit(): void {
    const save = this.resolvedSave();
    const section = this.resolvedSection();
    const model = this.resolvedModel();
    if (!save || !section || !model) return;
    const before =
      this.queue.latest<SectionSave>(section)?.values ?? (model as unknown as Record<string, unknown>);
    const leaves = leavesOf(before);
    for (const path of Object.keys(leaves)) {
      const control = this.fieldControl(path);
      if (control?.invalid) control.markAsTouched();
      else if (control) leaves[path] = control.value;
    }
    const values = fromLeaves(leaves);
    if (!changedFields(values, before).length) {
      if (!this.saving()) this.handler.forget();
      return;
    }
    this.pageService.set(SAVING, { [section]: true });
    void this.handler
      .submit({
        section,
        save,
        model,
        values,
        submitted: values,
        get changed() {
          // Against what is stored when it is sent, not when it was queued.
          return changedFields(values, model as unknown as Record<string, unknown>);
        },
      })
      .finally(() => {
        if (!this.queue.busy(section)) this.pageService.clear(SAVING, section);
      });
  }

  /**
   * Shows a refusal under the field it names, when the form it is about is on screen, and gives how to try again: with what the form
   * holds then. None for a section that was left: its form does not own this error.
   */
  private showRefusal(reason: string, save: SectionSave): { field?: string; retry?: () => void } {
    if (this.resolvedModel() !== save.model) return {};
    const field = validationFieldForMessage(reason);
    if (field && this.setServerFieldError(field, reason)) return { field };
    const retry = (): void => {
      if (this.autosave()) this.commit();
      else void this.handleSubmit({ ...save.values, ...this.fieldValues(Object.keys(save.values)) });
    };
    return { retry };
  }

  /** Writes what was saved in the model and refreshes the form on screen. */
  private async finishSave({ section, model, submitted }: SectionSave): Promise<void> {
    // From here on, a control that differs from the model was edited after the submit.
    Object.assign(model, submitted);
    // The user may have left the section and returned to a newer form of it: refresh the one on
    // screen, and leave another section alone.
    if (this.resolvedSection() === section) await this.resolvedReload()?.(submitted);
  }

  /**
   * Hides or shows the fields that follow another field of the same form: those whose authored
   * `hidden` is a function. It is called with the current form values under `values`.
   */
  private syncFieldVisibility(): void {
    const model = this.resolvedModel();
    const session = (
      this.renderer() as unknown as RendererSessionHost | undefined
    )?.ownedSession;
    const values = session?.formGroup?.getRawValue?.();
    if (!model || !values) return;
    for (const { instance } of session?.componentRefs ?? []) {
      if (!(instance instanceof DcfCrudFieldComponent)) continue;
      const hidden = (Model as unknown as UiMetadata).uiElementOf(model.constructor, instance.name())
        ?.props?.["hidden"];
      if (typeof hidden !== "function") continue;
      const next = hidden({ values }) === true;
      if ((instance.visibility()?.hidden === true) !== next)
        instance.visibility.set({ hidden: next });
    }
  }

  /**
   * Disables the submit of the mounted form and shows its loader while a save is in progress. A
   * disabled button loses the focus to the body, so it gets the focus back when it is enabled again,
   * unless the user focused something else meanwhile.
   */
  private gateSubmit(): void {
    if (this.autosave()) return;
    const saving = this.saving();
    const button = this.host.nativeElement.querySelector<HTMLButtonElement>(
      'button[type="submit"]'
    );
    if (saving) this.refocusSubmit ||= !!button && document.activeElement === button;
    else if (this.refocusSubmit && button && !button.disabled) {
      this.refocusSubmit = false;
      if (document.activeElement === document.body) button.focus();
    }
    const renderer = this.renderer() as unknown as
      | RendererSessionHost
      | undefined;
    for (const ref of renderer?.ownedSession?.componentRefs ?? []) {
      const form = ref.instance;
      if (!(form instanceof DcfCrudFormComponent)) continue;
      if (form.submitDisabled() === saving) continue;
      form.disabledRegistry.set(saving ? { submit: true } : {});
      ref.setInput("buttons", saving ? SAVING_BUTTONS : undefined);
    }
  }

  /** Current control values of the given fields; fields without a control are left out. */
  private fieldValues(fields: string[]): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const field of fields) {
      const control = this.fieldControl(field);
      if (control) values[field] = control.value;
    }
    return values;
  }

  /**
   * Writes the values read after a save into the mounted form. A field the user edited meanwhile
   * keeps what was typed, and `enabled` follows the plugin status, not the settings document.
   * @param {SettingsRefresh} refresh - Refresh published for the model on screen.
   * @returns {void}
   */
  private refreshFields({ model, previous, values }: SettingsRefresh): void {
    if (this.resolvedModel() !== model) return;
    for (const [field, value] of Object.entries(leavesOf(values))) {
      if (leafName(field) === "enabled") continue;
      const control = this.fieldControl(field);
      // Compared as text: a rendered control may hold "" or "5" for an absent or numeric value.
      if (control && String(control.value ?? "") === String(previous[field] ?? ""))
        this.setFieldValue(field, value);
    }
  }

  /** Writes a value into a rendered field: its form control and the component that draws it. */
  private setFieldValue(field: string, value: unknown): void {
    const control = this.fieldControl(field);
    if (!control || control.value === value) return;
    control.setValue(value);
    // The library switch draws itself from its own `value` and ignores the control.
    const host = this.renderer() as unknown as RendererSessionHost | undefined;
    for (const { instance } of host?.ownedSession?.componentRefs ?? []) {
      if (instance instanceof DcfCheckboxComponent && leafName(instance.name()) === leafName(field))
        instance.value.set(value as never);
    }
  }

  /**
   * Re-runs the failed settings load through the published retry closure.
   * @returns {void}
   */
  protected handleRetry(): void {
    const retry = this.resolvedRetry();
    if (retry) void retry();
  }

  /**
   * Form control of one rendered settings field, or `null` while the form is unavailable. A field of
   * a nested model is found by its path or by its name, which the server errors use.
   */
  private fieldControl(field: string): SettingsFieldControl | null {
    const host = this.renderer() as unknown as RendererSessionHost | undefined;
    const group = host?.ownedSession?.formGroup;
    const inside = (): unknown => {
      for (const nested of Object.values(group?.controls ?? {})) {
        const found = nested.get?.(field);
        if (found) return found;
      }
      return null;
    };
    const control =
      group && typeof group.get === "function" ? (group.get(field) ?? inside()) : null;
    return control && typeof (control as SettingsFieldControl).setErrors === "function"
      ? (control as SettingsFieldControl)
      : null;
  }

  /** Attach a server validation message to a rendered field so its row shows the error. */
  private setServerFieldError(field: string, message: string): boolean {
    const control = this.fieldControl(field);
    if (!control) return false;
    control.setErrors({ ...(control.errors ?? {}), server: message });
    control.markAsTouched();
    this.serverErrorField = field;
    return true;
  }

  /** Remove the server validation error previously attached to a field row. */
  private clearServerFieldError(): void {
    const field = this.serverErrorField;
    if (!field) return;
    this.serverErrorField = null;
    const control = this.fieldControl(field);
    if (!control || !control.errors || !("server" in control.errors)) return;
    const next = { ...control.errors };
    delete next["server"];
    control.setErrors(Object.keys(next).length > 0 ? next : null);
  }

  /**
   * Calls the toggle endpoint and shows the resulting status in the `enabled` field, which is the
   * one of the answer, or of a new read when there is no answer. A failed request says why and
   * never announces the change; the status read only moves the switch. The other fields keep what
   * the user typed. The screen stays locked until this ends, which each request limits to
   * {@link withinLimit}.
   */
  private async applyPluginEnabled(
    plugin: HarnessPluginStatus,
    enabled: boolean
  ): Promise<void> {
    const section = this.resolvedSection();
    this.pageService.set(TOGGLING, { [plugin.name]: true });
    let status: HarnessPluginStatus | undefined;
    let reason = "";
    try {
      // The shared notices service updates its statuses and publishes the active plugins at once:
      // no second read of `/plugins` is needed here.
      const answer = await withinLimit(this.api.setPluginEnabled(plugin.name, enabled));
      if (answer && typeof answer.enabled === "boolean") status = answer;
      else reason = "main.pluginRefusal.unknown";
    } catch (error) {
      reason = settingsFailureReason(error);
    }
    // No answer, or an empty one: only the status the server reports now moves the switch.
    if (!status) status = await this.currentStatus(plugin.name);
    // A server that does not answer either leaves what was there, and holds the screen no longer.
    const unanswered = !status;
    status ??= plugin;
    // A failed request says why and never announces the change; the status read only moves the switch.
    // What is true is announced only when the server answered with it, never what was asked for.
    const failed = reason.length > 0;
    this.handler.notify(
      !failed && status.enabled === enabled
        ? { kind: "saved", text: enabled ? "main.pluginEnabledToast" : "main.pluginDisabledToast", values: { name: plugin.id } }
        : { kind: "failed", text: "main.pluginToggleError", values: { reason: reason || (status.error ?? "") } }
    );
    // The switch keeps the position the user chose until the page shows the result.
    const shown = withinLimit(Promise.resolve(this.publishToggle(section, status))).catch(() => undefined);
    if (!unanswered) await shown;
    this.pageService.clear(TOGGLING, plugin.name);
  }

  /** What the server says of a plugin now, or nothing when it does not answer. */
  private async currentStatus(name: string): Promise<HarnessPluginStatus | undefined> {
    try {
      const statuses = await withinLimit(this.api.pluginStatuses());
      return statuses.find((status) => status.name === name);
    } catch {
      return undefined;
    }
  }

  /**
   * Shows the status a toggle ended with. The user may have left the section and returned: the form
   * on screen gets the status, a section still loading is loaded again because it may have read the
   * status before the toggle landed, and another section is left alone.
   */
  private publishToggle(
    section: string | undefined,
    plugin: HarnessPluginStatus
  ): void | Promise<void> {
    const key = this.plugin();
    if (typeof key !== "string") {
      this.setFieldValue("enabled", plugin.enabled);
      return;
    }
    if (this.resolvedSection() !== section) return;
    const model = this.resolvedModel();
    if (!model && this.pageService.select<boolean>(key, "switchable")()) {
      this.pageService.set(key, { plugin });
      return;
    }
    // Drawn while off with the defaults of the model: it is read before it answers.
    if (!model || (plugin.enabled && this.pageService.select<boolean>(key, "unread")())) {
      return this.resolvedReload()?.({});
    }
    const toggled: SettingsToggle = { model, enabled: plugin.enabled };
    this.pageService.set(key, { plugin, toggled });
    // One plugin among other groups of the form: its values could not be read while it was off.
    if (plugin.enabled && this.pageService.select<boolean>(key, "switches")())
      void this.resolvedReload()?.({});
  }
}
