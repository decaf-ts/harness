/**
 * @module harness-core/ui/services/settings-state
 * @description Whether the plugin of a settings page is on, for everything drawn in that page.
 * @summary The page of the application provides one for each section and writes it; the settings parts of the core read it. A plugin
 * writes nothing: its fields, its cards and its handler follow it. Only a component of the plugin itself reads `on`, through its handler.
 */
import { Injectable, computed, signal } from "@angular/core";

/** The row that turns the plugin of the page on and off. */
export interface HarnessSettingsSwitch {
  /** Whether a change is on its way. */
  readonly busy: boolean;
  /** Turns the plugin on or off. */
  readonly toggle: (on: boolean) => void;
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

  private readonly cards = signal<readonly HTMLElement[]>([]);
  /** The first card of the page, which holds the row. */
  readonly firstCard = computed(() =>
    this.cards().reduce<HTMLElement | undefined>(
      (first, card) => (first && first.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING ? first : card),
      undefined
    )
  );

  /** Tells that a card is on the page; gives how to take it back. */
  addCard(card: HTMLElement): () => void {
    this.cards.update((all) => [...all, card]);
    return () => this.cards.update((all) => all.filter((other) => other !== card));
  }
}
