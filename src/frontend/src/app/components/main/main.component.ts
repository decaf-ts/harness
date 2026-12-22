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
import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { Type } from "@angular/core";
import type { Model } from "@decaf-ts/decorator-validation";
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfCheckboxComponent,
  DcfContainerComponent,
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
  formatValidationError,
  validationFieldForMessage,
} from "@decaf-ts/harness/shared";
import { asError } from "../../utils/errors";
import type { SettingsRefresh } from "../settings-menu/settings-menu.component";
import type { IMainTheme } from "./main.theme";
import { mainTheme } from "./main.theme";

/** Minimal FormControl contract used to refresh a row and attach server validation errors to it. */
interface SettingsFieldControl {
  value: unknown;
  setValue(value: unknown): void;
  errors: Record<string, unknown> | null;
  setErrors(
    errors: Record<string, unknown> | null,
    options?: { emitEvent?: boolean }
  ): void;
  markAsTouched(options?: { onlySelf?: boolean }): void;
}

/** Structural view of the renderer session owned by the library renderer directive. */
interface RendererSessionHost {
  ownedSession?: {
    componentRefs?: ReadonlyArray<{ instance: unknown }>;
    formGroup?: {
      get?(path: string): unknown;
    };
  };
}

@Dynamic()
@Component({
  selector: "app-main",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfContainerComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
  ],
  templateUrl: "./main.component.html",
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

  /** Render globals of the model renderer: an editable form. */
  protected readonly renderGlobals: Record<string, unknown> = {
    operation: "update",
  };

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

  /** Sequence guard for asynchronous plugin toggles. */
  private toggleSeq = 0;

  /** Whether a plugin toggle request is in flight. */
  private togglePending = false;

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

  /** Persists the submitted values, reading the page store when `model` carries a page key. */
  private readonly resolvedSave = computed<
    | ((
        api: HarnessApiClient,
        values: Record<string, unknown>,
        preferences?: HarnessPreferencesService
      ) => Promise<void>)
    | undefined
  >(() => {
    const key = this.model();
    return typeof key === "string"
      ? this.pageService.select<
          (
            api: HarnessApiClient,
            values: Record<string, unknown>,
            preferences?: HarnessPreferencesService
          ) => Promise<void>
        >(key, "save")()
      : undefined;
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

  /** Last refresh published after a save, reading the page store by page key. */
  private readonly resolvedRefresh = computed<SettingsRefresh | undefined>(
    () => {
      const key = this.model();
      return typeof key === "string"
        ? this.pageService.select<SettingsRefresh>(key, "refreshed")()
        : undefined;
    }
  );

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
      this.resolvedPlugin();
      this.toggleSeq++;
      this.togglePending = false;
    });
    effect(() => {
      this.resolvedModel();
      this.clearServerFieldError();
      this.submitError.set(null);
    });
    effect(() => {
      const refresh = this.resolvedRefresh();
      if (refresh) untracked(() => this.refreshFields(refresh));
    });
  }

  /**
   * Routes renderer events: only a change of the model's `enabled` field toggles the plugin.
   * @param {unknown} event - Event bubbled through the renderer's `listenEvent` output.
   * @returns {void}
   */
  protected handleRendererEvent(event: unknown): void {
    const payload = event as {
      name?: unknown;
      value?: unknown;
      event?: unknown;
    } | null;
    if (!payload || payload.name !== "changeEvent") return;
    const target = (
      payload.event as { target?: { name?: unknown } } | null | undefined
    )?.target;
    if (target?.name !== "enabled") return;
    const plugin = this.resolvedPlugin();
    if (!plugin || this.togglePending) return;
    const next = payload.value === true || String(payload.value) === "true";
    const seq = ++this.toggleSeq;
    this.togglePending = true;
    void this.applyPluginEnabled(plugin, next, seq);
  }

  /**
   * Saves the submitted form values through the page's save function, then refreshes the values of
   * the mounted form. A failed save keeps the form and what the user typed.
   */
  private async handleSubmit(values: Record<string, unknown>): Promise<void> {
    const save = this.resolvedSave();
    if (!save) return;
    const model = this.resolvedModel();
    const submitted = this.fieldValues(Object.keys(model ?? {}));
    this.clearServerFieldError();
    this.submitError.set(null);
    try {
      await save(this.api, values, this.preferences);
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
    // Read after the save: the user may have left the section and returned to a newer form of it.
    // The save function identifies the section on screen; another section is left alone.
    if (this.resolvedSave() === save) await this.resolvedReload()?.(submitted);
    void getNgxToast().success(
      this.translate.instant("main.settingsSavedToast")
    );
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
    for (const [field, value] of Object.entries(values)) {
      if (field === "enabled") continue;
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
      if (instance instanceof DcfCheckboxComponent && instance.name() === field)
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

  /** Form control of one rendered settings field, or `null` while the form is unavailable. */
  private fieldControl(field: string): SettingsFieldControl | null {
    const host = this.renderer() as unknown as RendererSessionHost | undefined;
    const group = host?.ownedSession?.formGroup;
    const control =
      group && typeof group.get === "function" ? group.get(field) : null;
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
   * Calls the toggle endpoint, then republishes the status and shows it in the `enabled` field; a
   * failure moves only that field back. The other fields keep what the user typed.
   */
  private async applyPluginEnabled(
    plugin: HarnessPluginStatus,
    enabled: boolean,
    seq: number
  ): Promise<void> {
    try {
      const result = await this.api.setPluginEnabled(plugin.name, enabled);
      const statuses = await this.api
        .pluginStatuses()
        .catch((): HarnessPluginStatus[] => []);
      if (seq !== this.toggleSeq) return;
      const refreshed = statuses.find(
        (status) => status.name === plugin.name
      ) ??
        statuses.find((status) => status.id === plugin.id) ?? {
          ...plugin,
          ...(result ?? {}),
          enabled,
        };
      this.republishPlugin(refreshed);
      this.setFieldValue("enabled", refreshed.enabled);
      void getNgxToast().success(
        this.translate.instant(
          enabled ? "main.pluginEnabledToast" : "main.pluginDisabledToast",
          { name: plugin.id }
        )
      );
    } catch (error) {
      if (seq !== this.toggleSeq) return;
      void getNgxToast().error(
        `${this.translate.instant("main.pluginToggleError")} ${asError(error).message}`
      );
      this.setFieldValue("enabled", plugin.enabled);
    } finally {
      if (seq === this.toggleSeq) this.togglePending = false;
    }
  }

  /** Publishes the refreshed plugin status back through the page store when `plugin` is a key. */
  private republishPlugin(plugin: HarnessPluginStatus): void {
    const key = this.plugin();
    if (typeof key === "string") this.pageService.set(key, { plugin });
  }
}
