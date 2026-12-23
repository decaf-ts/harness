/**
 * @module harness-providers/ui/services/state
 * @description What the list, the header and the models of the providers section read.
 * @summary Three components draw a list on the left and the selected item on the right. They take
 * their state through {@link PROVIDERS_STATE}: the providers by key by default, another state where
 * a part of the screen provides one.
 */
import { InjectionToken, inject, type Signal, type WritableSignal } from "@angular/core";
import type {
  ProviderConnectionTestResult,
  ProviderModelTestResult,
  ProviderPinnedSession,
  ProviderSettingsView,
  ProviderUpdateRequest,
} from "../../shared/contracts";
import { DcfHarnessProvidersService, type ProviderSaveState, type ProviderStatus } from "./providers.service";

/** One item of the list: what the three components read of it. */
export type ProvidersViewRow = Pick<ProviderSettingsView, "id" | "label" | "baseUrl" | "enabled" | "models"> &
  Partial<Pick<ProviderSettingsView, "protocol" | "hasCredential">> & {
    /** Key typed for a draft. */
    apiKey?: string;
  };

/**
 * @description State of a list of providers and of the one on screen
 * @interface ProvidersViewState
 * @category Harness UI
 */
export interface ProvidersViewState {
  /** Id of the right position of the section, which the tabs of the list control. */
  readonly panelId: string;
  readonly entries: Signal<readonly ProvidersViewRow[]>;
  readonly current: Signal<ProvidersViewRow | undefined>;
  readonly selectedId: Signal<string>;
  readonly loading: Signal<boolean>;
  readonly loadError: Signal<string>;
  /** Why the last action other than a save failed. */
  readonly failure: Signal<string>;
  /** Save state of the item on screen. */
  readonly save: Signal<ProviderSaveState>;
  readonly tests: Signal<Readonly<Record<string, ProviderConnectionTestResult | null>>>;
  readonly modelTests: Signal<Readonly<Record<string, ProviderModelTestResult | null>>>;
  readonly removal: WritableSignal<{ provider: ProviderSettingsView; sessions: readonly ProviderPinnedSession[] } | null>;
  readonly editingModel: WritableSignal<{ index: number } | null>;
  load(): Promise<void>;
  select(id: string): void;
  status(row: ProvidersViewRow): ProviderStatus;
  commitForm(): void;
  discardDraft(): void;
  cancelDraft(): void;
  patch(change: ProviderUpdateRequest): void;
  retry(): void;
  test(): Promise<void>;
  testModel(model: string): Promise<void>;
  askRemoval(): Promise<void>;
  remove(): Promise<void>;
  settled(): Promise<void>;
  created(): Promise<string | undefined>;
}

/**
 * @description The state the list, the header and the models of the section read
 * @summary `DcfHarnessProvidersService` unless a part of the screen provides another one.
 * @const PROVIDERS_STATE
 */
export const PROVIDERS_STATE = new InjectionToken<ProvidersViewState>("PROVIDERS_STATE", {
  providedIn: "root",
  factory: () => inject(DcfHarnessProvidersService),
});
