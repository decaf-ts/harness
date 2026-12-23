/**
 * @module app/components/main/main.component
 * @description Renders the settings content currently bound to the page `main` slot.
 * @summary Receives the `model`, `title` and `plugin` inputs: it renders the card heading and
 * the model through the library model renderer, a component-backed section (`providers`) through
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
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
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
  getNgxToast,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { HarnessApiClient } from "../../services/harness-api.client";
import type { HarnessPluginStatus } from "../../services/harness-api.client";
import { PageService } from "../../services/page.service";
import { HarnessPreferencesService } from "@harness/ui";
import {
  DcfHarnessSettingsFormComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsPageComponent,
} from "@decaf-ts/harness-settings/ui";
import {
  formatValidationError,
  validationFieldForMessage,
} from "@decaf-ts/harness/shared";
import { asError } from "../../utils/errors";
import {
  changedFields,
  fromLeaves,
  leafName,
  leavesOf,
} from "../../utils/settings-values";
import { applyPluginStatuses } from "../../plugins/plugin-activity.provider";
import { withinLimit } from "../settings-menu/settings-menu.component";
import type {
  SettingsRefresh,
  SettingsToggle,
} from "../settings-menu/settings-menu.component";
import type { PluginSettingsEntry } from "../../pages/settings/plugin-settings.registry";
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

/** Page name holding the values handed to a save (`running`) and those waiting for it (`next`). */
const AUTOSAVE = "settings-autosave";

/** Values of a section to save: a change made during a save waits for it, so none is lost. */
interface AutosaveJob {
  readonly save: SettingsSave;
  readonly model: Model;
  readonly values: Record<string, unknown>;
}

/** Page name holding the plugins with a toggle in progress, by plugin name. */
const TOGGLING = "settings-toggling";

/** Structural view of the renderer session owned by the library renderer directive. */
interface RendererSessionHost {
  ownedSession?: {
    componentRefs?: ReadonlyArray<{
      instance: unknown;
      setInput(name: string, value: unknown): void;
    }>;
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
    DcfCheckboxComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsPageComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
    NgTemplateOutlet,
  ],
  templateUrl: "./main.component.html",
  host: { "[attr.aria-busy]": "saving() || null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainComponent {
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
    fields: this.published<readonly string[]>("fields"),
    heading: this.published<string>("heading"),
    gate: this.published<string>("gate"),
  }));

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

  /** Card title, or the page key whose `title` property in {@link PageService} holds it. */
  readonly title = input<string | undefined>();

  /**
   * Installed plugin status of the selected plugin, or the page key whose `plugin` property in
   * {@link PageService} holds it; `undefined` when the plugin is not installed.
   */
  readonly plugin = input<HarnessPluginStatus | string | undefined>();

  readonly page = input<string>("settings");

  /** Whether it is the content of a tab: it draws neither the page container nor the card. */
  readonly embedded = input(false);

  /** Whether it draws nothing while loading: another section of the tab shows the spinner. */
  readonly quiet = input(false);

  /** Host element, used to reach the submit button drawn by the library form. */
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Whether the submit button had the focus when a save disabled it. */
  private refocusSubmit = false;

  /** Last form-level save error message, or `null` when none is shown. */
  protected readonly submitError = signal<string | null>(null);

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

  /** Component drawn over a model-backed form, when the entry has one. */
  protected readonly resolvedAbove = computed<Type<unknown> | undefined>(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<Type<unknown>>(key, "above")()
      : undefined;
  });

  /**
   * Component drawn under a model-backed form (for example the Files extras), when the entry has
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
   * Whether the section on screen brings its own card: its layout model says so with a static
   * `ownCard`. The states `main` draws itself keep the card of the page.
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

  /** Translates the toast messages. */
  private readonly translate = inject(TranslateService);

  constructor() {
    effect(() => {
      this.resolvedModel();
      this.clearServerFieldError();
      this.submitError.set(null);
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
      },
    });
  }

  /**
   * Switches on the plugin of an `off` section, from its switch. The section is loaded again with
   * the resulting status.
   * @param {unknown} event - Change event of the switch.
   * @returns {void}
   */
  protected handleOffToggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const plugin = this.resolvedPlugin();
    if (!plugin || this.pageService.select<boolean>(TOGGLING, plugin.name)()) return;
    if (value === true || String(value) === "true") void this.applyPluginEnabled(plugin, true);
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
    const plugin = this.resolvedPlugin();
    if (!plugin || this.pageService.select<boolean>(TOGGLING, plugin.name)())
      return;
    const next = payload.value === true || String(payload.value) === "true";
    void this.applyPluginEnabled(plugin, next);
  }

  /**
   * Saves the submitted form values through the page's save function, then refreshes the values of
   * the mounted form. A failed save keeps the form and what the user typed. A section accepts one
   * save at a time: a submit while one is in progress is ignored.
   */
  private async handleSubmit(values: Record<string, unknown>): Promise<void> {
    const save = this.resolvedSave();
    const section = this.resolvedSection();
    if (!save || !section || this.saving()) return;
    this.pageService.set(SAVING, { [section]: true });
    try {
      await this.saveSection(section, save, values);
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
    const job = (name: string) =>
      this.pageService.select<AutosaveJob>(AUTOSAVE, `${section}:${name}`)();
    const before = (job("next") ?? job("running"))?.values ?? (model as unknown as Record<string, unknown>);
    const leaves = leavesOf(before);
    for (const path of Object.keys(leaves)) {
      const control = this.fieldControl(path);
      if (control?.invalid) control.markAsTouched();
      else if (control) leaves[path] = control.value;
    }
    const values = fromLeaves(leaves);
    if (!changedFields(values, before).length) {
      if (!this.saving()) this.submitError.set(null);
      return;
    }
    this.pageService.set(AUTOSAVE, { [`${section}:next`]: { save, model, values } });
    if (!this.saving()) void this.runAutosave(section);
  }

  /** Runs the waiting saves of a section, one at a time and newest values last. */
  private async runAutosave(section: string): Promise<void> {
    const next = () =>
      this.pageService.select<AutosaveJob>(AUTOSAVE, `${section}:next`)();
    this.pageService.set(SAVING, { [section]: true });
    try {
      for (let job = next(); job; job = next()) {
        this.pageService.set(AUTOSAVE, { [`${section}:running`]: job });
        this.pageService.clear(AUTOSAVE, `${section}:next`);
        await this.saveSection(section, job.save, job.values, job);
      }
    } finally {
      this.pageService.clear(AUTOSAVE, `${section}:running`);
      this.pageService.clear(SAVING, section);
    }
  }

  /** Runs one save and its refresh; every request in it is bounded, so it always settles. */
  private async saveSection(
    section: string,
    save: SettingsSave,
    values: Record<string, unknown>,
    job?: AutosaveJob
  ): Promise<void> {
    const model = job?.model ?? this.resolvedModel();
    const submitted = job?.values ?? this.fieldValues(Object.keys(model ?? {}));
    const changed = job && changedFields(values, model as unknown as Record<string, unknown>);
    // With `autosave` an error stays until the value it is about is saved or changed.
    if (!job) {
      this.clearServerFieldError();
      this.submitError.set(null);
    }
    try {
      await withinLimit(save(this.api, values, this.preferences, changed));
      if (this.resolvedModel() === model) this.submitError.set(null);
    } catch (error) {
      const message = formatValidationError(error);
      // The user may have moved to another section meanwhile: its form does not own this error.
      if (this.resolvedModel() === model) {
        const field = validationFieldForMessage(message);
        if (!field || !this.setServerFieldError(field, message))
          this.submitError.set(message);
      }
      void getNgxToast().error(
        `${this.translate.instant("main.settingsSaveError")} ${message}`
      );
      return;
    }
    // From here on, a control that differs from the model was edited after the submit.
    if (model) Object.assign(model, submitted);
    // The user may have left the section and returned to a newer form of it: refresh the one on
    // screen, and leave another section alone.
    if (this.resolvedSection() === section)
      await this.resolvedReload()?.(submitted);
    void getNgxToast().success(
      this.translate.instant("main.settingsSavedToast")
    );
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
   * Calls the toggle endpoint and shows the resulting status in the `enabled` field; a failure moves
   * only that field back. The other fields keep what the user typed.
   */
  private async applyPluginEnabled(
    plugin: HarnessPluginStatus,
    enabled: boolean
  ): Promise<void> {
    const section = this.resolvedSection();
    this.pageService.set(TOGGLING, { [plugin.name]: true });
    let status = plugin;
    try {
      const result = await withinLimit(
        this.api.setPluginEnabled(plugin.name, enabled)
      );
      const statuses = await withinLimit(this.api.pluginStatuses()).catch(
        (): HarnessPluginStatus[] => []
      );
      status = statuses.find(({ name }) => name === plugin.name) ??
        statuses.find(({ id }) => id === plugin.id) ?? {
          ...plugin,
          ...(result ?? {}),
          enabled,
        };
      applyPluginStatuses(statuses.length ? statuses : [status]);
      void getNgxToast().success(
        this.translate.instant(
          enabled ? "main.pluginEnabledToast" : "main.pluginDisabledToast",
          { name: plugin.id }
        )
      );
    } catch (error) {
      void getNgxToast().error(
        `${this.translate.instant("main.pluginToggleError")} ${asError(error).message}`
      );
    } finally {
      this.pageService.clear(TOGGLING, plugin.name);
    }
    this.publishToggle(section, status);
  }

  /**
   * Shows the status a toggle ended with. The user may have left the section and returned: the form
   * on screen gets the status, a section still loading is loaded again because it may have read the
   * status before the toggle landed, and another section is left alone.
   */
  private publishToggle(
    section: string | undefined,
    plugin: HarnessPluginStatus
  ): void {
    const key = this.plugin();
    if (typeof key !== "string") {
      this.setFieldValue("enabled", plugin.enabled);
      return;
    }
    if (this.resolvedSection() !== section) return;
    const model = this.resolvedModel();
    if (!model) {
      void this.resolvedReload()?.({});
      return;
    }
    const toggled: SettingsToggle = { model, enabled: plugin.enabled };
    this.pageService.set(key, { plugin, toggled });
    // One plugin among other groups of the form: its values could not be read while it was off.
    if (plugin.enabled && this.pageService.select<boolean>(key, "switches")())
      void this.resolvedReload()?.({});
  }
}
