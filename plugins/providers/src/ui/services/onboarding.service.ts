/**
 * @module harness-providers/ui/services/onboarding.service
 * @description Rules of the first step of the onboarding window: the default provider.
 * @summary It owns the state of the step and every call it makes: it asks the programs on this
 * computer, turns one on to read its models, lists the models of a provider with a key, asks the
 * chosen model one message with the values of the form (`POST /providers/test-model`) before
 * storing anything, then stores the provider turned off (or updates the one that exists), turns it
 * on and sets the default. The typed key lives in the memory of this service alone and is dropped
 * when the provider is stored, when the window closes and when the plugin is turned off.
 */
import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessOnboardingService } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingStepAction, OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
import { cliProviderId } from "../../cli/shared/provider-id";
import type { CliSummary, CliView } from "../../cli/shared/contracts";
import { CLI_TRANSPORT } from "../../cli/ui/transport/cli.transport";
import { providerAddress, providerHostChanged } from "../../shared/address";
import type {
  ProviderDefaultView,
  ProviderModelsRequest,
  ProviderModelsResult,
  ProviderSettingsView,
  ProviderWriteRequest,
} from "../../shared/contracts";
import {
  DEFAULT_PROVIDER_PROTOCOL,
  PROVIDER_PROTOCOLS,
  type ProviderProtocol,
} from "../../shared/models/CustomProvider";
import { mergeProviderModels, withChosenModel } from "../../shared/models/CustomProviderModel";
import type { ProviderModelRecord } from "../../shared/models/CustomProviderModel";
import { PROVIDERS_TRANSPORT } from "../transport/providers.transport";
import { reasonOf } from "../helpers/values";

/** How the person chose to connect: the key provider, or the id of a CLI. */
export const KEY_CHOICE = "key";

/** What the step knows to show before the server answers about the programs. */
const KNOWN_CLIS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "claude", label: "Claude Code" },
];

/** One program of this computer as the step draws it. */
export type OnboardingCliState =
  | "checking"
  | "ready"
  | "absent"
  | "signed-out"
  | "renewal"
  | "unanswered"
  | "reading"
  | "no-model";

/** One card of a program, with the text key of its state and the command it asks for. */
export interface OnboardingCliCard {
  readonly id: string;
  readonly label: string;
  readonly state: OnboardingCliState;
  /** Translation key of the text under the name of the program. */
  readonly textKey: string;
  /** Translation key of the line above the command. */
  readonly hintKey?: string;
  /** Command to run in a terminal: install or sign in. */
  readonly command?: string;
  /** Models that are on, after the program answered. */
  readonly models: readonly ProviderModelRecord[];
}

/** Outcome of the model list request of the form. */
export type OnboardingTestState = "idle" | "testing" | "ok" | "failed";

/** Fields of the provider form. */
export type OnboardingField = "name" | "address" | "key" | "model";

/** Where the step asks the screen to put the focus. */
export type OnboardingFocusTarget = OnboardingField | "alert";

/** A message shown above the content: a translation key and its parameters. */
export interface OnboardingAlert {
  readonly key: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/** Focus request, with a number so that asking again moves the focus again. */
export interface OnboardingFocusRequest {
  readonly target: OnboardingFocusTarget;
  readonly nonce: number;
}

/** Keys of the fields of the form. */
const FIELD_ERRORS = {
  name: "onboarding.provider.error.name",
  addressRequired: "onboarding.provider.error.addressRequired",
  addressInvalid: "onboarding.provider.error.addressInvalid",
  key: "onboarding.provider.error.key",
  model: "onboarding.provider.error.model",
} as const;

/**
 * @description Rules of the default provider step of the onboarding window
 * @summary The window owns Next, the extra button and the status line; this service owns what
 * they do. Its panel hooks load this module lazily and ask `OnboardingStepScope` of the providers
 * plugin injector for the one instance, which dies with the plugin.
 * @class DcfHarnessProvidersOnboardingService
 * @implements {OnboardingStepHooks}
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessProvidersOnboardingService {
  private readonly providers = inject(PROVIDERS_TRANSPORT);
  private readonly cli = inject(CLI_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly onboarding = inject(DcfHarnessOnboardingService, { optional: true });

  /** The protocols of the select of the API type, in their product names. */
  readonly protocols = PROVIDER_PROTOCOLS;

  /** The language of the texts the window shows raw: the button and the status line. */
  readonly lang = signal("");
  /** The cards of the programs of this computer. */
  readonly clis = signal<readonly OnboardingCliCard[]>([]);
  /** What the person chose: nothing, `key`, or the id of a CLI. */
  readonly choice = signal("");
  /** Name, API type, address and model of the key provider. */
  readonly label = signal("");
  readonly protocol = signal<ProviderProtocol>(DEFAULT_PROVIDER_PROTOCOL);
  readonly address = signal("");
  readonly model = signal("");
  /** The model chosen for the CLI chosen. */
  readonly cliModel = signal("");
  /** Whether a key is stored for the provider on screen: a new one is typed only to change it. */
  readonly hasKey = signal(false);
  /** Id of the provider being changed; absent for one this window is about to create. */
  readonly existingId = signal<string | undefined>(undefined);
  /** State of the model list request. */
  readonly testState = signal<OnboardingTestState>("idle");
  /** The model records the test listed; empty when the provider has no list. */
  readonly testModels = signal<readonly ProviderModelRecord[]>([]);
  /** Whether the provider lists its models: false keeps the model as text typed. */
  readonly modelListed = signal(true);
  /** Messages under the fields, by field: translation keys. */
  readonly errors = signal<Partial<Record<OnboardingField, string>>>({});
  /** Message shown above the content. */
  readonly alert = signal<OnboardingAlert | null>(null);
  /** True while Next stores and tests the provider. */
  readonly saving = signal(false);
  /** Phase of the saving: storing the provider, then asking the model. */
  readonly savingPhase = signal<"saving" | "asking" | null>(null);
  /** Focus request for the component: which control to focus, with a number. */
  readonly focusRequest = signal<OnboardingFocusRequest | null>(null);
  /** Counts the times the typed key was dropped: the form empties the input. */
  readonly keyCleared = signal(0);

  /** The typed key: in the memory of this service alone, never in a signal. */
  private typedKey = "";
  /** Number of the current opening: an answer of an earlier opening is dropped. */
  private session = 0;
  /** Opening this service last read; a repeated call in the same opening does nothing. */
  private openedAt = -1;
  /** Reading of the models of a program in flight, waited by Next. */
  private reading?: Promise<void>;
  /** Fields the person touched: a late answer of the stored providers does not overwrite them. */
  private readonly touched = { label: false, protocol: false, address: false, model: false };
  /** The list of stored providers failed; a provider is not created until it is read. */
  private listFailed = false;
  /** Stored model records of the provider being changed, kept as they are. */
  private storedModels: ProviderModelRecord[] = [];
  /** CLI chosen as the default here: kept on when the window ends. */
  private chosenCli: string | null = null;
  /** The address the stored row was saved with: a kept key follows only that origin. */
  private storedAddress = "";
  /** The default selection as the server answered it when the step opened. */
  private defaultSelection?: ProviderDefaultView;
  /** CLIs this window turned on: turned off on the way out when a key is chosen instead. */
  private readonly enabledHere = new Set<string>();
  /** Numbers the test requests: a change drops the answer on its way. */
  private testNumber = 0;
  private completing?: Promise<boolean>;
  private focusNonce = 0;

  /** Extra button: Test, only with the key provider chosen. */
  readonly action = computed<OnboardingStepAction | null>(() => {
    this.lang();
    if (this.choice() !== KEY_CHOICE) return null;
    return {
      label: this.translate.instant("onboarding.provider.test"),
      // The window disables the button while Next works; the spinner inside it is for the test alone.
      busy: this.testState() === "testing",
      run: () => void this.test(),
    };
  });

  /** Status line: the test or Next working, and the result of a passing test. */
  readonly status = computed<OnboardingStepStatus | null>(() => {
    this.lang();
    if (this.saving()) {
      const phase = this.savingPhase();
      if (!phase) return null;
      const key = phase === "asking" ? "onboarding.provider.askingModel" : "onboarding.provider.savingProvider";
      return { kind: "busy", text: this.translate.instant(key) };
    }
    const state = this.testState();
    if (state === "testing") return { kind: "busy", text: this.translate.instant("onboarding.provider.testing") };
    if (state !== "ok") return null;
    if (!this.modelListed()) return { kind: "ok", text: this.translate.instant("onboarding.provider.connected") };
    const count = this.testModels().length;
    const key = count === 1 ? "onboarding.provider.connectedOne" : "onboarding.provider.connectedMany";
    return { kind: "ok", text: this.translate.instant(key, { count }) };
  });

  /** The typed key, for the form to fill the field again when the step is drawn anew. */
  get currentKey(): string {
    return this.typedKey;
  }

  constructor() {
    this.lang.set(this.translate.currentLang ?? "");
    this.translate.onLangChange?.subscribe(({ lang }) => this.lang.set(lang));
    effect(() => {
      // Every opening of the window is a new one: read the stored state again.
      const opening = this.onboarding?.opening();
      if (opening === undefined) return;
      untracked(() => void this.open(opening));
    });
  }

  /**
   * @description Read the state of the step: the stored providers, the default, and the programs
   * @summary It runs once for each opening of the window. A stored default provider is chosen and
   * filled in; with no default, a stored provider that is off is picked up. Then the programs
   * are asked, and a ready one is chosen unless another option was already chosen.
   * @return {Promise<void>} resolves when both answers are applied.
   * @method
   */
  async open(opening = this.onboarding?.opening() ?? 0): Promise<void> {
    if (this.openedAt === opening) return;
    this.openedAt = opening;
    const session = ++this.session;
    this.reset();
    this.clis.set(KNOWN_CLIS.map(({ id, label }) => this.card(id, label, "checking")));
    await this.loadStored(session);
    if (session !== this.session) return;
    await this.askCli(session);
  }

  /**
   * @description The window is left without finishing the step
   * @summary The typed key is dropped, the state is forgotten and a CLI this window turned on is
   * turned off; a failure of that call does not hold the page.
   * @return {void}
   * @method
   */
  closed(): void {
    const off = [...this.enabledHere].filter((id) => id !== this.chosenCli);
    // Taken out before the request: a late answer of the opening already ended asks nothing.
    for (const id of off) this.enabledHere.delete(id);
    this.enabledHere.clear();
    this.chosenCli = null;
    this.session += 1;
    this.openedAt = -1;
    this.reset();
    for (const id of off) void this.cli.update(id, { on: false }).catch(() => undefined);
  }

  /**
   * @description The plugin was turned off: clears the state and the typed key, asking the server nothing
   * @return {void}
   * @method
   */
  dispose(): void {
    this.enabledHere.clear();
    this.chosenCli = null;
    this.session += 1;
    this.openedAt = -1;
    this.reset();
  }

  /** Choose the key provider or a ready CLI card. */
  choose(target: string): void {
    if (target === KEY_CHOICE) {
      this.choice.set(KEY_CHOICE);
      this.alert.set(null);
      return;
    }
    const card = this.cliCard(target);
    if (!card || card.state !== "ready") return;
    this.choice.set(target);
    this.alert.set(null);
    if (!card.models.length) this.reading = this.enableCli(target, this.session);
  }

  /**
   * Ask the programs again, by "Check again"
   * @summary Once a program is ready it is chosen, also when the key had been chosen for the person
   * because the program was absent.
   * @return {Promise<void>} resolves when the new state is applied.
   * @method
   */
  async checkAgain(): Promise<void> {
    const before = this.choice();
    const session = this.session;
    await this.askCli();
    if (session !== this.session) return;
    const ready = this.clis().find((card) => card.state === "ready");
    if (ready && this.choice() !== ready.id && (before === "" || before === KEY_CHOICE)) {
      this.choice.set(ready.id);
      if (!ready.models.length) {
        this.reading = this.enableCli(ready.id, this.session);
        await this.reading;
      }
    }
  }

  /** The name of the provider. */
  setLabel(value: string): void {
    this.touched.label = true;
    this.label.set(value);
    this.clearError("name");
  }

  /** The API type; a change drops the test and its answer. */
  setProtocol(value: string): void {
    const protocol = PROVIDER_PROTOCOLS.some((option) => option.value === value)
      ? (value as ProviderProtocol)
      : DEFAULT_PROVIDER_PROTOCOL;
    this.touched.protocol = true;
    this.protocol.set(protocol);
    this.dropTest();
  }

  /** The address; a change drops the test and its answer. */
  setAddress(value: string): void {
    this.touched.address = true;
    this.address.set(value);
    this.clearError("address");
    this.dropTest();
  }

  /** The typed key; a change drops the test and its answer. */
  setKey(value: string): void {
    this.typedKey = value;
    this.clearError("key");
    this.dropTest();
  }

  /** The chosen model; clears the error of the field. */
  setModel(value: string): void {
    this.touched.model = true;
    this.model.set(value);
    this.clearError("model");
  }

  /** The chosen model of the CLI. */
  setCliModel(value: string): void {
    this.cliModel.set(value);
  }

  /**
   * @description Ask the provider for its models, by Test
   * @summary Nothing is stored. A field that is missing or wrong is marked and no call is made;
   * a change while the answer is on its way drops it.
   * @return {Promise<void>} resolves when the answer was applied or dropped.
   * @method
   */
  async test(): Promise<void> {
    if (this.testState() === "testing" || this.saving()) return;
    await this.runTest();
  }

  /**
   * @description Gate of Next
   * @summary With a CLI chosen it sets the CLI and its model as the default. With the key it
   * validates the fields, runs the test when there is no passing one, asks for the model, stores
   * the provider turned off, sends one message to the model, turns the provider on, sets the
   * default and turns off a CLI this window turned on. Any refusal keeps the page with its text.
   * @return {Promise<boolean>} whether the page may change.
   * @method
   */
  complete(): Promise<boolean> {
    if (this.completing) return this.completing;
    this.completing = this.runComplete().finally(() => (this.completing = undefined));
    return this.completing;
  }

  private async runComplete(): Promise<boolean> {
    if (this.saving()) return false;
    this.alert.set(null);
    const choice = this.choice();
    if (!choice) {
      this.alert.set({ key: "onboarding.provider.error.choose" });
      this.requestFocus("alert");
      return false;
    }
    return choice === KEY_CHOICE ? this.completeKey() : this.completeCli(choice);
  }

  private async completeCli(id: string): Promise<boolean> {
    const session = this.session;
    let card = this.cliCard(id);
    if (card?.state === "reading" || card?.state === "checking") {
      if (this.reading) await this.reading;
      if (session !== this.session) return false;
      card = this.cliCard(id);
    }
    const model = this.cliModel();
    if (!card || card.state !== "ready" || !model) {
      this.alert.set({ key: "onboarding.provider.error.choose" });
      this.requestFocus("alert");
      return false;
    }
    try {
      await this.providers.setDefault(cliProviderId(id), model);
      if (session !== this.session) return false;
      // Chosen here: kept on when the window ends; it stays in the list until then.
      this.chosenCli = id;
      return true;
    } catch (error) {
      this.fail({ key: "onboarding.provider.error.other", params: { reason: reasonOf(error) } });
      return false;
    }
  }

  private async completeKey(): Promise<boolean> {
    if (this.listFailed) {
      await this.loadStored(this.session);
      if (this.listFailed) {
        this.requestFocus("alert");
        return false;
      }
    }
    if (!this.validate()) {
      this.focusFirstError();
      return false;
    }
    if (this.testState() !== "ok") {
      await this.runTest();
      if (this.testState() !== "ok") {
        if (this.alert()) this.requestFocus("alert");
        return false;
      }
      // The test just passed: the page stays so the person sees the result and the model.
      this.requestFocus("model");
      return false;
    }
    if (!this.model().trim()) {
      this.errors.update((errors) => ({ ...errors, model: FIELD_ERRORS.model }));
      this.requestFocus("model");
      return false;
    }
    return this.saveProvider();
  }

  private async saveProvider(): Promise<boolean> {
    const validated = providerAddress(this.address());
    if (validated.problem) return false;
    const address = validated.address;
    const model = this.model().trim();
    const key = this.typedKey.trim();
    const models = this.modelsToSave(model);
    const fields = {
      label: this.label().trim(),
      protocol: this.protocol(),
      baseUrl: address,
      models,
    };
    const session = this.session;
    const existing = this.existingId();
    this.saving.set(true);
    try {
      // The model answers before anything is stored: a refused model stores nothing.
      this.savingPhase.set("asking");
      const tested = await this.providers
        .testModelInForm({
          model,
          baseUrl: address,
          protocol: fields.protocol,
          ...(existing ? { id: existing } : {}),
          ...(key ? { apiKey: key, apiKeyOrigin: address } : {}),
        })
        .catch((error: unknown) => ({
          ok: false,
          providerId: existing ?? "",
          model,
          latencyMs: 0,
          reason: reasonOf(error),
        }));
      if (session !== this.session) return false;
      if (!tested.ok) {
        this.fail({ key: "onboarding.provider.error.modelRefused", params: { model } });
        return false;
      }
      this.savingPhase.set("saving");
      const id = await this.storeProvider(fields, key, address);
      if (session !== this.session) return false;
      await this.providers.update(id, { enabled: true });
      if (session !== this.session) return false;
      try {
        await this.providers.setDefault(id, model);
      } catch {
        if (session !== this.session) return false;
        this.fail({ key: "onboarding.provider.error.savedNoDefault" });
        return false;
      }
      if (session !== this.session) return false;
      this.afterSave(address);
      await this.turnOffEnabledHere();
      return true;
    } catch (error) {
      if (session !== this.session) return false;
      this.fail({ key: "onboarding.provider.error.other", params: { reason: reasonOf(error) } });
      return false;
    } finally {
      if (session === this.session) {
        this.saving.set(false);
        this.savingPhase.set(null);
      }
    }
  }

  /** Stores the provider off, or changes the one that exists without turning it off first. */
  private async storeProvider(
    fields: Pick<ProviderWriteRequest, "label" | "protocol" | "baseUrl" | "models">,
    key: string,
    address: string
  ): Promise<string> {
    const credentials = key ? { apiKey: key, apiKeyOrigin: address } : {};
    const id = this.existingId();
    if (id) {
      await this.providers.update(id, { ...fields, ...credentials });
      return id;
    }
    const saved = await this.providers.create({ ...fields, ...credentials, enabled: false });
    this.existingId.set(saved.id);
    return saved.id;
  }

  /** Drops the typed key once Next finished; the test and its models stay. */
  private afterSave(address: string): void {
    this.typedKey = "";
    this.hasKey.set(true);
    this.storedAddress = address;
    this.keyCleared.update((count) => count + 1);
  }

  /**
   * The list to store: a provider that exists keeps its records as they are, with the chosen one on
   * and the new ones off (the rule of Settings); a new one has the chosen first and on, the others off.
   */
  private modelsToSave(chosen: string): ProviderModelRecord[] {
    const listed = this.modelListed() ? this.testModels() : [];
    if (this.existingId()) {
      const merged = mergeProviderModels(this.storedModels, listed).models;
      return withChosenModel(merged, chosen);
    }
    if (!listed.length) return [{ id: chosen, enabled: true }];
    const first = listed.find((model) => model.id === chosen) ?? { id: chosen };
    return [
      { ...first, enabled: true },
      ...listed.filter((model) => model.id !== chosen).map((model) => ({ ...model, enabled: false })),
    ];
  }

  /** Turns off the CLIs this window turned on, last; a failure does not hold the page. */
  private async turnOffEnabledHere(): Promise<void> {
    const off = [...this.enabledHere];
    this.enabledHere.clear();
    this.chosenCli = null;
    for (const id of off) {
      try {
        await this.cli.update(id, { on: false });
      } catch {
        // a CLI left on is not worth holding the page for
      }
    }
  }

  /**
   * Reads the stored providers and the default, and fills the form or chooses the CLI.
   * A failure is told and leaves the step unable to create a provider until the list answers;
   * a late answer never overwrites a field the person typed.
   */
  private async loadStored(session: number): Promise<void> {
    this.listFailed = false;
    let rows: ProviderSettingsView[];
    let present: ProviderDefaultView | undefined;
    try {
      [rows, present] = await Promise.all([
        this.providers.list(),
        this.providers.getDefault().catch(() => undefined),
      ]);
    } catch {
      if (session !== this.session) return;
      this.listFailed = true;
      this.alert.set({ key: "onboarding.provider.error.list" });
      return;
    }
    if (session !== this.session) return;
    if (this.alert()?.key === "onboarding.provider.error.list") this.alert.set(null);
    this.defaultSelection = present;
    const byDefault = present ? rows.find((row) => row.id === present?.provider) : undefined;
    const off = present ? undefined : rows.find((row) => row.enabled === false);
    const row = byDefault ?? off;
    if (!row) return;
    this.existingId.set(row.id);
    this.storedModels = Array.isArray(row.models)
      ? row.models.map((model) => (typeof model === "string" ? { id: model } : { ...model }))
      : [];
    if (!this.touched.label) this.label.set(row.label);
    if (!this.touched.protocol) this.protocol.set(row.protocol ?? DEFAULT_PROVIDER_PROTOCOL);
    if (!this.touched.address) this.address.set(row.baseUrl);
    this.storedAddress = row.baseUrl;
    this.hasKey.set(!!row.hasCredential);
    if (!this.touched.model)
      this.model.set((present?.provider === row.id ? present?.model : row.defaultModel) ?? "");
    if (!this.choice()) this.choice.set(KEY_CHOICE);
  }

  /** Asks the programs on this computer and chooses a ready one when nothing was chosen. */
  private async askCli(session: number = this.session): Promise<void> {
    const known = this.clis().length
      ? this.clis().map(({ id, label }) => ({ id, label }))
      : KNOWN_CLIS;
    this.clis.set(known.map(({ id, label }) => this.card(id, label, "checking")));
    let summaries: CliSummary[];
    try {
      summaries = await this.cli.list();
    } catch {
      if (session !== this.session) return;
      this.isOn = {};
      this.clis.set(known.map(({ id, label }) => this.card(id, label, "unanswered")));
      return;
    }
    if (session !== this.session) return;
    this.remember(summaries);
    const cards = summaries.map((summary) => {
      const id = summary.id;
      const label = summary.label || known.find((entry) => entry.id === id)?.label || id;
      return this.fromSummary(id, label, summary);
    });
    this.clis.set(cards);
    const ready = cards.find((card) => card.state === "ready");
    if (!this.choice() && ready) {
      this.choice.set(ready.id);
      this.reading = this.enableCli(ready.id, session);
      await this.reading;
      return;
    }
    if (!this.choice() && (cards.length === 0 || cards.every((card) => card.state === "absent"))) {
      this.choice.set(KEY_CHOICE);
    }
  }

  /** The card of a program from what the server answered about it. */
  private fromSummary(id: string, label: string, summary: CliSummary): OnboardingCliCard {
    if (!summary.installed) {
      return {
        ...this.card(id, label, "absent"),
        hintKey: "onboarding.provider.absentHint",
        command: this.installCommand(id),
      };
    }
    if (summary.stale) {
      return summary.reason === "renewal"
        ? this.card(id, label, "renewal")
        : this.card(id, label, "unanswered");
    }
    if (!summary.signedIn) {
      return {
        ...this.card(id, label, "signed-out"),
        hintKey: "onboarding.provider.signedOutHint",
        ...(summary.signInCommand ? { command: summary.signInCommand } : {}),
      };
    }
    return this.card(id, label, "ready");
  }

  /** The command that installs a program, from its own text. */
  private installCommand(id: string): string {
    const key = `harness.ai.cli.install.${id}`;
    const command = this.translate.instant(key);
    return command === key ? "" : command;
  }

  /** Turns the program on (when it is off) and reads the models that are on. */
  private async enableCli(id: string, session: number): Promise<void> {
    const card = this.cliCard(id);
    if (!card) return;
    this.setCli(this.card(id, card.label, "reading"));
    const summary = this.summaryOf(id);
    // The intention is noted before the call: leaving meanwhile still turns the program off.
    const turnedOn = !(summary && summary.on);
    if (turnedOn) this.enabledHere.add(id);
    try {
      let view: CliView;
      if (!turnedOn) {
        view = await this.cli.get(id);
        if (session !== this.session) return;
        if (!view.models.some((model) => model.enabled !== false)) {
          view = await this.cli.update(id, { on: true });
        }
      } else {
        view = await this.cli.update(id, { on: true });
      }
      if (session !== this.session) {
        // The window ended while the program was being turned on: turn it off once, unless the
        // end of the opening already took it out and asked for it.
        if (turnedOn && this.enabledHere.delete(id)) void this.cli.update(id, { on: false }).catch(() => undefined);
        return;
      }
      const models = view.models.filter((model) => model.enabled !== false);
      if (!models.length) {
        this.setCli(this.card(id, card.label, "no-model"));
        if (this.choice() === id) this.choice.set("");
        return;
      }
      this.setCli({ ...this.card(id, card.label, "ready"), models });
      if (!this.choice() || this.choice() === id) this.choice.set(id);
      const preferred =
        this.defaultSelection?.provider === cliProviderId(id) &&
        models.some((model) => model.id === this.defaultSelection?.model)
          ? this.defaultSelection.model
          : models[0].id;
      if (!models.some((model) => model.id === this.cliModel())) this.cliModel.set(preferred);
    } catch {
      if (session !== this.session) return;
      this.enabledHere.delete(id);
      this.setCli(this.card(id, card.label, "unanswered"));
      if (this.choice() === id) this.choice.set("");
    }
  }

  /** The summary of the last list answer, if the card came from one. */
  private summaryOf(id: string): CliSummary | undefined {
    return this.isOn[id] ?? undefined;
  }

  /** Whether the program is on, as the last list answer said. */
  private isOn: Record<string, CliSummary | undefined> = {};

  /** Synchronous note of the summaries: `fromSummary` already turned them into cards. */
  private remember(summaries: readonly CliSummary[]): void {
    this.isOn = Object.fromEntries(summaries.map((summary) => [summary.id, summary]));
  }

  /** The card of one program. */
  private card(id: string, label: string, state: OnboardingCliState): OnboardingCliCard {
    const textKeys: Record<OnboardingCliState, string> = {
      checking: "onboarding.provider.checking",
      ready: "onboarding.provider.ready",
      absent: "onboarding.provider.absent",
      "signed-out": "onboarding.provider.signedOut",
      renewal: "onboarding.provider.renewal",
      unanswered: "onboarding.provider.unanswered",
      reading: "onboarding.provider.reading",
      "no-model": "onboarding.provider.noModel",
    };
    return { id, label, state, textKey: textKeys[state], models: [] };
  }

  private cliCard(id: string): OnboardingCliCard | undefined {
    return this.clis().find((card) => card.id === id);
  }

  private setCli(card: OnboardingCliCard): void {
    this.clis.update((cards) => cards.map((entry) => (entry.id === card.id ? card : entry)));
  }

  /** Validates the fields the key provider needs; keeps the errors found. */
  private validate(): boolean {
    const errors: Partial<Record<OnboardingField, string>> = {};
    if (!this.label().trim()) errors.name = FIELD_ERRORS.name;
    const { address, problem } = providerAddress(this.address());
    if (problem === "required") errors.address = FIELD_ERRORS.addressRequired;
    else if (problem === "invalid") errors.address = FIELD_ERRORS.addressInvalid;
    const moved = !!(address && this.hasKey() && this.storedAddress && providerHostChanged(this.storedAddress, address));
    if (!this.typedKey.trim() && (!this.hasKey() || moved)) errors.key = FIELD_ERRORS.key;
    this.errors.set(errors);
    return Object.keys(errors).length === 0;
  }

  /** Marks the fields and asks for the focus on the first of them. */
  private focusFirstError(): void {
    const order: OnboardingField[] = ["name", "address", "key", "model"];
    const first = order.find((field) => this.errors()[field]);
    if (first) this.requestFocus(first);
  }

  private clearError(field: OnboardingField): void {
    if (!this.errors()[field]) return;
    this.errors.update((errors) => {
      const next = { ...errors };
      delete next[field];
      return next;
    });
  }

  /** Drops the test, its models and the model; an answer on its way is dropped by its number. */
  private dropTest(): void {
    this.testNumber += 1;
    this.testState.set("idle");
    this.testModels.set([]);
    this.modelListed.set(true);
    this.model.set("");
    this.alert.set(null);
    this.clearError("model");
  }

  /** Lists the models of the form; stores nothing. */
  private async runTest(): Promise<void> {
    if (!this.validate()) {
      this.focusFirstError();
      return;
    }
    const validated = providerAddress(this.address());
    if (validated.problem) return;
    const address = validated.address;
    const key = this.typedKey.trim();
    const existing = this.existingId();
    const body: ProviderModelsRequest = {
      baseUrl: address,
      protocol: this.protocol(),
      ...(existing ? { id: existing } : {}),
      ...(key ? { apiKey: key } : {}),
    };
    const number = ++this.testNumber;
    this.errors.set({});
    this.alert.set(null);
    this.testState.set("testing");
    this.testModels.set([]);
    this.modelListed.set(true);
    let result: ProviderModelsResult;
    try {
      result = await this.providers.models(body);
    } catch (error) {
      if (number !== this.testNumber) return;
      this.testState.set("failed");
      this.fail({ key: "onboarding.provider.error.other", params: { reason: reasonOf(error) } });
      return;
    }
    if (number !== this.testNumber) return;
    this.applyResult(result);
  }

  /** Applies the answer of the model list to the state of the form. */
  private applyResult(result: ProviderModelsResult): void {
    if (!result.supported) {
      this.modelListed.set(false);
      this.testModels.set([]);
      this.testState.set("ok");
      return;
    }
    if (result.models.length) {
      this.modelListed.set(true);
      this.testModels.set(result.models);
      this.testState.set("ok");
      const current = this.model();
      if (result.models.length === 1) {
        this.touched.model = true;
        this.model.set(result.models[0].id);
      } else if (!result.models.some((model) => model.id === current)) this.model.set("");
      return;
    }
    this.testState.set("failed");
    this.alert.set(this.failureAlert(result));
  }

  /** The message of a refused test, one for each of the five reasons. */
  private failureAlert(result: ProviderModelsResult): OnboardingAlert {
    if (result.timedOut) return { key: "onboarding.provider.error.timeout" };
    if (result.status === 401 || result.status === 403) return { key: "onboarding.provider.error.refused" };
    if (result.status !== undefined && result.status >= 400) {
      return { key: "onboarding.provider.error.status", params: { status: result.status } };
    }
    if (result.status !== undefined) return { key: "onboarding.provider.error.noModels" };
    return { key: "onboarding.provider.error.unreachable" };
  }

  /** Shows a message above the content and puts the focus on it. */
  private fail(alert: OnboardingAlert): void {
    this.alert.set(alert);
    this.requestFocus("alert");
  }

  private requestFocus(target: OnboardingFocusTarget): void {
    this.focusRequest.set({ target, nonce: ++this.focusNonce });
    // The window is the one place that moves the focus; the step names the control.
    this.onboarding?.requestFocus(target === "alert" ? '[data-focus="alert"]' : `[data-focus="${target}"]`);
  }

  /** Forgets everything the step holds; the typed key included. */
  private reset(): void {
    this.choice.set("");
    this.label.set("");
    this.protocol.set(DEFAULT_PROVIDER_PROTOCOL);
    this.address.set("");
    this.model.set("");
    this.cliModel.set("");
    this.hasKey.set(false);
    this.existingId.set(undefined);
    this.errors.set({});
    this.alert.set(null);
    this.focusRequest.set(null);
    this.saving.set(false);
    this.savingPhase.set(null);
    this.defaultSelection = undefined;
    this.storedAddress = "";
    this.storedModels = [];
    this.listFailed = false;
    this.reading = undefined;
    this.chosenCli = null;
    this.touched.label = false;
    this.touched.protocol = false;
    this.touched.address = false;
    this.touched.model = false;
    this.isOn = {};
    this.enabledHere.clear();
    this.clis.set([]);
    this.dropTest();
    this.typedKey = "";
    this.keyCleared.update((count) => count + 1);
  }
}
