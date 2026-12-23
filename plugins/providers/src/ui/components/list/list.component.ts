/**
 * @module harness-providers/ui/components/list
 * @description The registered providers: edit, test, remove and set default.
 * @summary A settings section with one row per provider and, for an enabled one, the row of its
 * default model. Shows the state of `DcfHarnessProvidersService`, which does the requests and puts the
 * provider to edit in the form. A removal is confirmed in a dialog that names the sessions that run
 * on the provider.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  inject,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsSectionComponent,
} from "@decaf-ts/harness-settings/ui";
import { DcfHarnessModalComponent } from "@harness/ui";
import type { ProviderSettingsView } from "../../../shared/contracts";
import { PROVIDER_PROTOCOLS } from "../../../shared/models/CustomProvider";
import { textOf } from "../../helpers/values";
import { DcfHarnessProvidersService } from "../../services/providers.service";
import {
  harnessProvidersListTheme,
  type IHarnessProvidersListTheme,
} from "./theme";

/**
 * @description Provider list (`ngx-decaf-harness-providers-list`)
 * @class DcfHarnessProvidersListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-list",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsSectionComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersListComponent implements OnInit {
  /** Theme slots of the list. */
  readonly theme: IHarnessProvidersListTheme = harnessProvidersListTheme;
  protected readonly state = inject(DcfHarnessProvidersService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly uid = `dcf-harness-providers-list-${generateRandomValue()}`;

  /** Model picked in a row for the default, by provider id. */
  private readonly picked = signal<Readonly<Record<string, string>>>({});

  /** Reads the providers. */
  ngOnInit(): void {
    void this.state.load();
  }

  protected pick(provider: ProviderSettingsView, event: unknown): void {
    this.picked.update((picked) => ({ ...picked, [provider.id]: textOf(event) }));
  }

  /** Model a row makes the default: the picked one, the current default, or the provider's own. */
  protected modelOf(provider: ProviderSettingsView): string {
    const selected = this.state.selected();
    return (
      this.picked()[provider.id] ||
      (selected?.provider === provider.id ? selected.model : provider.defaultModel)
    );
  }

  protected modelOptions(
    provider: ProviderSettingsView
  ): Array<{ value: string; text: string }> {
    return provider.models.map(({ id }) => ({ value: id, text: id }));
  }

  protected protocolName(provider: ProviderSettingsView): string {
    return (
      PROVIDER_PROTOCOLS.find(({ value }) => value === provider.protocol)?.text ?? ""
    );
  }

  /** Removes the confirmed provider; its row is gone, so the title takes the focus. */
  protected async remove(): Promise<void> {
    await this.state.remove();
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`#${this.uid}-title`)?.focus()
    );
  }
}
