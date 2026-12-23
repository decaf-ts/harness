/**
 * @module harness-core/ui/handlers/settings
 * @description The one behaviour of every settings screen: how it reads, saves, fails and tells the user.
 */
import { DestroyRef, Injector, computed, effect, inject, signal, untracked } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import { NgxEventHandler, getNgxToast } from "@decaf-ts/for-angular";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { TranslateService } from "@ngx-translate/core";
import type { HarnessPluginApi, HarnessPluginSettings } from "../plugin/plugin";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "../services/save-queue.service";
import { DcfHarnessSettingsStateService } from "../services/settings-state.service";

/** What the user is told of a change. */
export interface HarnessSettingsNotice {
  readonly kind: "saved" | "failed";
  /** Translation key. */
  readonly text: string;
  /** Values of the text; `reason` is written after it, as the server gave it. */
  readonly values?: Readonly<Record<string, unknown>>;
  /** Tries again, when that makes sense. */
  readonly retry?: () => void;
}

/**
 * @description Base of the handler of every settings screen
 * @summary A plugin writes `load` and `save`, and nothing else unless it must. The base does the rest, the same way for all: it
 * finds what changed, sends one request at a time with the newest values last, gives up after the time limit, puts a refusal under
 * the field it names or in `error`, keeps what was typed, tells the user (`notify`) and stops everything while the plugin of the page is off.
 *
 * It is the event handler of the library, with an instance for each screen, made in an injection context: `new XHandler()` in a
 * field of the component, or the class in the `handler` input of `ngx-decaf-harness-settings-group`. It does not use
 * `NgxTransactionHandler`, which persists a whole record through a repository of the browser: a plugin has routes, not a repository,
 * and saves only what changed.
 *
 * Never in a plugin: the save queue, the toast, a comparison with the stored values, or a request outside `load` and `save`.
 * @template T - what `load` and `save` answer: everything there is.
 * @template C - one change.
 * @class HarnessSettingsHandler
 * @extends NgxEventHandler
 * @example
 * export class XSettingsHandler extends HarnessSettingsHandler {
 *   private readonly plugin = new XPlugin();
 *   load(api: HarnessPluginApi) { return this.plugin.loadSettings(api); }
 *   save(api: HarnessPluginApi, values: HarnessPluginSettings) { return this.plugin.saveSettings(api, values); }
 * }
 */
export abstract class HarnessSettingsHandler<T = HarnessPluginSettings, C = Partial<T>> extends NgxEventHandler {
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);
  private readonly translator = inject(TranslateService);
  private readonly state = inject(DcfHarnessSettingsStateService, { optional: true });
  private readonly context = inject(Injector);
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  /** Whether the screen is still there: a late answer writes nothing on one that is gone. */
  private alive = true;
  private form?: FormGroup;
  private fields?: readonly string[];

  /** Whether the plugin of the page is on. A list of the plugin binds its buttons to it. */
  readonly on = computed(() => this.state?.on() ?? true);
  /** What the first read gave: a form is drawn from it once, so a save never draws it again. */
  readonly loaded = signal<T | null>(null);
  /** What the server holds, after the last read or save. */
  readonly values = signal<T | null>(null);
  /** Why the last read or save failed; the one of a save stays until another save is done. */
  readonly error = signal("");
  /** Whether a request is on its way. */
  readonly busy = signal(false);

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => (this.alive = false));
  }

  /** Reads everything there is. */
  abstract load(api: HarnessPluginApi): Promise<T>;

  /** Saves one change, for a form the values that changed; answers everything there is. Rejects with the reason of a refusal. */
  abstract save(api: HarnessPluginApi, change: C): Promise<T>;

  /** Reads now, and once the plugin is turned on when it is off. Called once, by what draws the values. */
  open(): void {
    effect(
      () => {
        if (this.on()) untracked(() => this.loaded() || void this.read());
      },
      { injector: this.context }
    );
  }

  /** Reads again. */
  async read(): Promise<void> {
    if (!this.allows()) return;
    this.busy.set(true);
    this.error.set("");
    try {
      // A save of a screen that was just left goes first, or the old value would be read.
      await this.queue.settled(this.key());
      const values = await withinLimit(this.load(this.api()));
      if (!this.alive) return;
      this.values.set(values);
      this.loaded.set(values);
    } catch (error: unknown) {
      if (this.alive) this.error.set(formatValidationError(error));
    } finally {
      if (this.alive) this.busy.set(false);
    }
  }

  /** Gives the form whose changes are saved, and the names of the fields it draws. */
  attach(form: FormGroup, fields?: readonly string[]): void {
    this.form = form;
    this.fields = fields;
  }

  /**
   * An event of the renderer that draws the form: saves when a value is ready. The form says so for a text, a number and a switch; a
   * select has no native change event that the form could hear, only the one of the library.
   */
  override async handle(event: unknown): Promise<void> {
    const { name, event: source } = (event ?? {}) as { name?: unknown; event?: { target?: unknown } };
    const target = source?.target;
    const typed = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type !== "checkbox");
    if (name === "commitEvent" || (name === "changeEvent" && !typed)) this.commit();
  }

  /** Saves the fields of the form that changed. One that is not valid shows its error and is left out: it holds nothing else back. */
  commit(): void {
    const form = this.form;
    if (!form || !this.allows()) return;
    // What the server will hold: the stored values, then what is being sent, then what waits.
    const known: HarnessPluginSettings = {
      ...(this.values() ?? {}),
      ...this.queue.sending<object>(this.key()),
      ...this.queue.waiting<object>(this.key()),
    };
    const changed: HarnessPluginSettings = {};
    for (const field of this.fields ?? Object.keys(form.controls)) {
      const control = form.get(field);
      if (control?.invalid) control.markAsTouched();
      // Compared as text: a control may hold "5" for a number.
      else if (control && String(control.value ?? "") !== String(known[field] ?? "")) changed[field] = control.value;
    }
    if (Object.keys(changed).length) void this.submit(changed as C);
    else if (!this.queue.busy(this.key())) this.error.set("");
  }

  /** Sends a change after the ones on their way; says whether it was saved. */
  override async submit(change: C): Promise<boolean> {
    if (!this.allows(change)) return false;
    let saved = false;
    await this.queue.push(
      this.key(change),
      change,
      async (next) => {
        saved = await this.run(next);
      },
      { merge: (waiting, next) => this.merge(waiting, next) }
    );
    return saved;
  }

  /** Sends one change now. Nothing is sent when the plugin was turned off while it waited. */
  protected async run(change: C): Promise<boolean> {
    if (!this.allows(change)) return false;
    if (this.alive) this.busy.set(true);
    try {
      const values = await withinLimit(this.save(this.api(), change));
      await this.succeeded(values, change);
      return true;
    } catch (error: unknown) {
      this.failed(error, change);
      return false;
    } finally {
      if (this.alive) this.busy.set(false);
    }
  }

  /** What Retry does: sends again what was not saved, or reads again when there is no form. */
  retry(): void {
    if (this.form && this.loaded()) this.commit();
    else void this.read();
  }

  /** The change was saved. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given to what overrides it
  protected async succeeded(values: T, _change: C): Promise<void> {
    if (this.alive) {
      this.values.set(values);
      this.error.set("");
    }
    this.notify({ kind: "saved", text: "main.settingsSavedToast" });
  }

  /** The change was refused or never answered: what was typed stays, with the reason under its field, or in `error`. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given to what overrides it
  protected failed(error: unknown, _change: C): void {
    const reason = formatValidationError(error);
    if (this.alive) {
      const field = Object.keys(this.form?.controls ?? {}).find((name) => reason.startsWith(`${name} `));
      const control = field && this.form?.get(field);
      if (control) {
        control.setErrors({ ...control.errors, server: reason });
        control.markAsTouched();
      } else this.error.set(reason);
    }
    this.notify({ kind: "failed", text: "main.settingsSaveError", values: { reason }, retry: () => this.retry() });
  }

  /**
   * Tells the user what happened to a change. The only place of the settings that knows how: today a toast, which has no button for
   * `retry`. To show something else, change this method.
   */
  notify({ kind, text, values }: HarnessSettingsNotice): void {
    const message = [this.translator.instant(text, values), values?.["reason"]].filter(Boolean).join(" ");
    void (kind === "saved" ? getNgxToast().success(message) : getNgxToast().error(message));
  }

  /** Whether something may be read or saved now. The one stop of a plugin that is off. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given to what overrides it
  protected allows(_change?: C): boolean {
    return this.on();
  }

  /** What waits next when a change already waits: for a form, the newest value of each field. */
  protected merge(waiting: C, next: C): C {
    return { ...waiting, ...next };
  }

  /** Name of the queue: one request at a time under it. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given to what overrides it
  protected key(_change?: C): string {
    return `${this.constructor.name}.${this.fields?.join() ?? ""}`;
  }

  /** Where the requests go; the token is read on each one. */
  protected api(): HarnessPluginApi {
    return { baseUrl: this.baseUrl, token: this.token?.() };
  }
}
