/**
 * @module app/components/main/section.handler
 * @description The settings handler of a section drawn from its model.
 */
import { HarnessSettingsHandler, settingsFailureReason } from "@decaf-ts/harness-core/ui";
import type { Model } from "@decaf-ts/decorator-validation";
import type { PluginSettingsEntry } from "../../pages/settings/plugin-settings.registry";

/** One save of a section. A page saves the whole form, with the names of the fields that changed. */
export interface SectionSave {
  readonly section: string;
  readonly save: NonNullable<PluginSettingsEntry["save"]>;
  readonly model: Model;
  readonly values: Record<string, unknown>;
  /** What the form held when it was sent, by field of the model. */
  readonly submitted: Record<string, unknown>;
  readonly changed?: readonly string[];
}

/** What the page does around a save. */
export interface SectionPage {
  /** Sends it, on the client and the store of the application. */
  send(save: SectionSave): Promise<void>;
  /** Refreshes the form after it. */
  saved(save: SectionSave): Promise<void>;
  /** Shows a refusal under the field it names; else gives how to try again, when the form is still on screen. */
  refused(reason: string, save: SectionSave): { field?: string; retry?: () => void };
  /** Whether the plugin of the section is on. */
  allows(save: SectionSave): boolean;
}

/**
 * @description Handler of `app-main`
 * @summary The queue, the time limit, the stop of a plugin that is off and the notice are those of every settings screen. The values
 * come from the settings menu and live in the page store, where a section returned to finds them, so reading, comparing and the
 * nested models stay with the page.
 * @class SectionHandler
 */
export class SectionHandler extends HarnessSettingsHandler<void, SectionSave> {
  constructor(private readonly page: SectionPage) {
    super();
  }

  /** The settings menu reads the sections. */
  async load(): Promise<void> {}

  save(_api: unknown, change: SectionSave): Promise<void> {
    return this.page.send(change);
  }

  /** Saves now, for a form with an Update button. */
  saveNow(change: SectionSave): Promise<boolean> {
    return this.run(change);
  }

  protected override async succeeded(_values: void, change: SectionSave): Promise<void> {
    await this.page.saved(change);
    return super.succeeded(undefined, change);
  }

  protected override failed(error: unknown, change: SectionSave): void {
    const reason = settingsFailureReason(error);
    this.notify({ kind: "failed", text: "settings.failure.save", values: { reason }, ...this.page.refused(reason, change) });
  }

  protected override allows(change?: SectionSave): boolean {
    return !change || this.page.allows(change);
  }

  /** Each save has the whole form: the newest one replaces the one that waits. */
  protected override merge(_waiting: SectionSave, next: SectionSave): SectionSave {
    return next;
  }

  protected override key(change?: SectionSave): string {
    return change?.section ?? "";
  }
}
