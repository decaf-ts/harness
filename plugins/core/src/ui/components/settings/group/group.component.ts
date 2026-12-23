/**
 * @module harness-core/ui/components/settings/group
 * @description The card of one group of settings, in a layout.
 * @summary What the settings page does with a model it draws by itself, for a page that is a layout: the settings form with some
 * fields of the model, saved on each change by a `HarnessSettingsHandler`. A field is declared in the model; the plugin writes only the
 * `load` and `save` of the handler.
 */
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, model, runInInjectionContext, untracked } from "@angular/core";
import { FormGroup } from "@angular/forms";
import type { Model } from "@decaf-ts/decorator-validation";
import { DcfRendererComponent, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { HarnessSettingsHandler } from "../../../handlers/settings.handler";
import type { HarnessPluginSettings } from "../../../plugin/plugin";
import { DcfHarnessSettingsCardComponent } from "../card/card.component";
import { DcfHarnessSettingsFormComponent } from "../form/form.component";

/**
 * @description Card of a group of settings (`ngx-decaf-harness-settings-group`)
 * @class DcfHarnessSettingsGroupComponent
 * @category Harness UI
 * @example
 * @uislot(DcfHarnessSettingsGroupComponent, {
 *   title: "x.groups.answer", settings: XSettings, fields: ["reply"], handler: XSettingsHandler,
 * })
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-group",
  standalone: true,
  imports: [DcfHarnessSettingsCardComponent, DcfRendererComponent],
  templateUrl: "./group.component.html",
  styleUrl: "./group.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsGroupComponent implements IDecafComponent {
  private readonly injector = inject(Injector);

  /** Title over the card, as text or translation key. */
  readonly title = input("");
  /** Class of the settings model. */
  readonly settings = input.required<new (values?: HarnessPluginSettings) => Model>();
  /** Names of the fields of the model in this card; all of them when absent. */
  readonly fields = input<readonly string[]>();
  /** What reads and saves the settings. */
  readonly handler = input.required<new () => HarnessSettingsHandler>();
  /** Caller-provided classes, on the card. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-settings-group-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the card inside follows the palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly formTag = DcfHarnessSettingsFormComponent;
  protected readonly globals = computed(() => ({ operation: "update", autosave: true, fields: this.fields() }));
  protected readonly state = computed(() => {
    const type = this.handler();
    return untracked(() =>
      runInInjectionContext(this.injector, () => {
        const handler = new type();
        handler.open();
        return handler;
      })
    );
  });
  /** What the form draws: the values read, or the defaults of the model for a plugin that is off, whose routes do not exist. */
  protected readonly view = computed(() => {
    const handler = this.state();
    const values = handler.loaded();
    if (!values && handler.on()) return null;
    // The renderer puts the controls of the fields in the group it is given.
    const form = new FormGroup({});
    handler.attach(form, this.fields());
    return { model: new (this.settings())(values ?? undefined), form };
  });
}
