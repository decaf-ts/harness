/**
 * @module harness-core/ui/services/settings-state
 * @description Whether the plugin of a settings page is on, for everything drawn in that page.
 * @summary The page of the application provides one for each section and writes it; the settings parts of the core read it. A plugin
 * writes nothing: its fields, its cards and its handler follow it. Only a component of the plugin itself reads `on`, through its handler.
 */
import { Injectable, computed, inject, signal, type WritableSignal } from "@angular/core";

/** The row that turns the plugin of the page on and off. */
export interface HarnessSettingsSwitch {
  /** Whether a change is on its way. */
  readonly busy: boolean;
  /** Turns the plugin on or off. */
  readonly toggle: (on: boolean) => void;
}

/** What could not be saved, shown over the page until it is. */
export interface HarnessSettingsFailure {
  /** What failed: a new failure of the same one takes its place, and only its own success takes it away. */
  readonly owner: object;
  /** Translation key of what failed. */
  readonly text: string;
  /** Why: a translation key, or the text of the server. */
  readonly reason: string;
  readonly retry: () => void;
}

/**
 * @description State of the plugin of a settings page
 * @class DcfHarnessSettingsStateService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessSettingsStateService {
  /** Whether the plugin is on. While it is off nothing of the page is read or saved. */
  readonly on = signal(true);
  /** What the row does; none for a plugin that is always on, whose page has no such row. */
  readonly switch = signal<HarnessSettingsSwitch | null>(null);

  /** What failed in the whole page, the newest last. A section inside a tab or a group shares the list of the page. */
  readonly failures: WritableSignal<readonly HarnessSettingsFailure[]>;

  private readonly cards = signal<readonly HTMLElement[]>([]);
  /** The first card of the page, which holds the row. */
  readonly firstCard = computed(() =>
    this.cards().reduce<HTMLElement | undefined>(
      (first, card) => (first && first.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING ? first : card),
      undefined
    )
  );

  constructor() {
    this.failures = inject(DcfHarnessSettingsStateService, { optional: true, skipSelf: true })?.failures ?? signal([]);
  }

  /** Shows a failure over the page. */
  fail(failure: HarnessSettingsFailure): void {
    this.failures.update((all) => [...all.filter(({ owner }) => owner !== failure.owner), failure]);
  }

  /** Takes away the failure of an owner, when it has one. */
  recover(owner: object): void {
    if (this.failures().some((failure) => failure.owner === owner))
      this.failures.update((all) => all.filter((failure) => failure.owner !== owner));
  }

  /** Tells that a card is on the page; gives how to take it back. */
  addCard(card: HTMLElement): () => void {
    this.cards.update((all) => [...all, card]);
    return () => this.cards.update((all) => all.filter((other) => other !== card));
  }
}
