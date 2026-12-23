/**
 * @module harness-core/ui/components/settings/empty
 * @description Empty state for the inside of a card.
 * @summary The library empty state draws a card of its own, which inside a card makes a second border. This one
 * draws the same content without that surface; the card or the framed section around it is the only border.
 */
import { ChangeDetectionStrategy, Component, computed, input, model } from "@angular/core";
import { DcfEmptyStateComponent, Dynamic, generateRandomValue, mergeTheme } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { IHarnessSettingsEmptyTheme } from "./theme";
import { harnessSettingsEmptyTheme } from "./theme";

/**
 * @description Settings empty state (`ngx-decaf-harness-settings-empty`)
 * @class DcfHarnessSettingsEmptyComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-empty",
  standalone: true,
  imports: [DcfEmptyStateComponent],
  templateUrl: "./empty.component.html",
  styleUrl: "./empty.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsEmptyComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsEmptyTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsEmptyTheme>(() =>
    mergeTheme<IHarnessSettingsEmptyTheme>(harnessSettingsEmptyTheme, this.theme())
  );

  /** Title, as text or translation key. */
  readonly title = input("");
  /** Text under the title, as text or translation key. */
  readonly subtitle = input("");
  /** Icon name. */
  readonly icon = input("folder-open");
  /** Whether the icon is drawn. */
  readonly showIcon = input(true);
  /** Caller-provided classes joined to the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-empty-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
}
