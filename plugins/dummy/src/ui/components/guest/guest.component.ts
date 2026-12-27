/**
 * @module harness-dummy/ui/components/guest
 * @description The place of the settings page for the cards of the other plugins.
 * @summary It names no plugin: the cards come from the slot `settings.dummy.card` (`../../slots.ts`), by their `order`. Each one is loaded
 * when the page is drawn and created in the injector of its plugin. With none, nothing is drawn.
 */
import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, effect, input, model } from "@angular/core";
import {
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, harnessSettingsCardsClass } from "@decaf-ts/harness-core/ui";
import { componentFailed, componentOf, requestComponent, retryComponent } from "@decaf-ts/harness-core/ui/common";
import { guestCards } from "./guest.registry";

/**
 * @description Cards of the other plugins (`ngx-decaf-harness-dummy-guest`)
 * @class DcfHarnessDummyGuestComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-guest",
  standalone: true,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfTranslatePipe,
    NgComponentOutlet,
  ],
  templateUrl: "./guest.component.html",
  styleUrl: "./guest.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyGuestComponent implements IDecafComponent {
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-guest-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the cards inside follow the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly cardsClass = harnessSettingsCardsClass;
  protected readonly cards = guestCards;
  protected readonly componentOf = componentOf;
  protected readonly componentFailed = componentFailed;
  protected readonly retryComponent = retryComponent;

  constructor() {
    effect(() => {
      for (const entry of this.cards()) requestComponent(entry);
    });
  }
}
