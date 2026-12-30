/**
 * @module harness-core/ui/handlers/settings
 * @description The one behaviour of every settings screen: how it reads, saves, fails and tells the user.
 */
import { DestroyRef, Injector, computed, effect, inject, signal, untracked } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import { NgxEventHandler, getNgxToast } from "@decaf-ts/for-angular";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../api/harness-api.service";
import { TranslateService } from "@ngx-translate/core";
import type { HarnessPluginApi, HarnessPluginSettings } from "../plugin/plugin";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "../services/save-queue.service";
import { DcfHarnessSettingsStateService } from "../services/settings-state.service";

/** What the user is told of a change. */
export interface HarnessSettingsNotice {
  readonly kind: "saved" | "failed";
  /** Translation key. */
  readonly text: string;
  /** Values of the text; `reason` is written after it: a translation key, or the text of the server. */
  readonly values?: Readonly<Record<string, unknown>>;
  /** Tries again; none when the screen is gone, or when there is nothing to try. */
  readonly retry?: () => void;
  /** The field that shows the refusal, when the server named one. */
  readonly field?: string;
}

/** What the browsers and the time limit say when there was no answer. */
const NO_ANSWER = /failed to fetch|networkerror|load failed|fetch failed|did not answer in \d+ seconds/i;

/** Translation keys of the plugin switch refusals the server names by error class; any other one gets the general text. */
const PLUGIN_REFUSAL_KEYS: Readonly<Record<string, string>> = {
  PluginDisabledByConfigError: "main.pluginRefusal.disabledByConfig",
  PluginNotTrustedError: "main.pluginRefusal.notTrusted",
  PluginNotInstalledError: "main.pluginRefusal.notInstalled",
  PluginMissingDependencyError: "main.pluginRefusal.waiting",
  PluginLoadError: "main.pluginRefusal.failedToStart",
  PluginToggleRefusedError: "main.pluginRefusal.unknown",
};

/**
 * @description Why a request failed, for the user
 * @summary A refusal of a plugin switch is named by its error class (the server masks every
 * other text in production) and becomes a translation key in `en` and `pt`; a masked refusal
 * it does not know gets the general text. Another failure keeps the readable server text,
 * without its `[Name][code]` heads, or the key of a server that did not answer.
 * @param {unknown} error - what it rejected with.
 * @returns {string} a translation key or the readable text of the server.
 * @function settingsFailureReason
 */
export function settingsFailureReason(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  for (const [name, key] of Object.entries(PLUGIN_REFUSAL_KEYS)) {
    if (raw.includes(`[${name}]`)) return key;
  }
  const reason = formatValidationError(error);
  if (NO_ANSWER.test(reason)) return "settings.failure.offline";
  // A masked answer keeps only class heads: nothing readable is left to show.
  return reason.replace(/\[[^\]\s]+\]\[\d+\]/g, "").trim() ? reason : "main.pluginRefusal.unknown";
}

/**
 * @description Base of the handler of every settings screen
 * @summary A plugin writes `load` and `save`, and nothing else unless it must. The base does the rest, the same way for all: it
 * finds what changed, sends one request at a time with the newest values last, gives up after the time limit, puts a refusal under
 * the field it names or over the page, keeps what was typed, tells the user (`notify`) and stops everything while the plugin of the page is off.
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
  /** Why nothing could be read: the card that has nothing to draw shows it. Any other failure goes to `notify`. */
  readonly error = signal("");
  /** Whether a request is on its way. */
  readonly busy = signal(false);

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => {
      this.alive = false;
      this.forget();
    });
    // A plugin that was turned off has nothing to try again.
    effect(() => {
      if (!this.on()) untracked(() => this.forget());
    });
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
      this.forget();
    } catch (error: unknown) {
      if (!this.alive) return;
      const reason = settingsFailureReason(error);
      if (this.values()) this.notify({ kind: "failed", text: "settings.failure.load", values: { reason }, retry: () => void this.read() });
      else this.error.set(reason);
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
    else if (!this.queue.busy(this.key())) this.forget();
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

  /** What Retry does with a change that failed: the form is compared again, as it may have changed; any other change is sent again. */
  protected retry(change: C): void {
    if (this.form) this.commit();
    else void this.submit(change);
  }

  /** The change was saved. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given to what overrides it
  protected async succeeded(values: T, _change: C): Promise<void> {
    if (this.alive) {
      this.values.set(values);
    }
    this.notify({ kind: "saved", text: "main.settingsSavedToast" });
  }

  /** The change was refused or never answered: what was typed stays, with the reason under its field or over the page. */
  protected failed(error: unknown, change: C): void {
    const reason = settingsFailureReason(error);
    const field = this.alive ? Object.keys(this.form?.controls ?? {}).find((name) => reason.startsWith(`${name} `)) : undefined;
    const control = field && this.form?.get(field);
    if (control) {
      control.setErrors({ ...control.errors, server: reason });
      control.markAsTouched();
    }
    const retry = this.alive ? () => this.retry(change) : undefined;
    this.notify({ kind: "failed", text: "settings.failure.save", values: { reason }, field, retry });
  }

  /**
   * Tells the user what happened to a change. The only place of the settings that knows how: a success is a toast; a failure is the
   * alert over the page, with Retry, until it works. A refusal with a `field` is already under it. A failure with nothing to retry,
   * as one of a page that was left, is a toast. To show something else, change or override this method.
   */
  notify({ kind, text, values, retry, field }: HarnessSettingsNotice): void {
    const reason = String(values?.["reason"] ?? "");
    if (kind === "saved" || field) this.forget();
    if (field) return;
    if (kind === "failed" && retry && this.state) {
      this.state.fail({ owner: this, text, reason, retry });
      return;
    }
    const message = [text, reason].filter(Boolean).map((part) => this.translator.instant(part, values) as string).join(" ");
    void (kind === "saved" ? getNgxToast().success(message) : getNgxToast().error(message));
  }

  /** Takes the failure of this screen away from the page. */
  forget(): void {
    this.state?.recover(this);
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
