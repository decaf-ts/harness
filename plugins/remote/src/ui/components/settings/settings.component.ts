/**
 * @module harness-remote/ui/components/settings
 * @description The settings card of remote control: one row for each field, saved on change.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import {
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { switchPosition } from "../../helpers/switch";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { remoteSettingsTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-settings",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./settings.component.html",
  host: { class: "contents" },
})
export class DcfHarnessRemoteSettingsComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteSettingsTheme;
  /** Position of the restore switch: clicked while the save runs, then the saved value. */
  protected readonly restoreShown = switchPosition(() => ({
    value: this.page.settings()?.restore ?? true,
    busy: this.page.busy(),
  }));
  /** Position of the terminal switch: clicked while the save runs, then the saved value. */
  protected readonly terminalShown = switchPosition(() => ({
    value: this.page.settings()?.terminal ?? false,
    busy: this.page.busy(),
  }));

  protected readonly wayOptions = [
    { value: "tailscale", text: "Tailscale" },
    { value: "cloudflare", text: "Cloudflare" },
  ];
  protected readonly accessOptions = [
    { value: "full", text: "remote.panel.accessOptions.full" },
    { value: "limited", text: "remote.panel.accessOptions.limited" },
  ];
  protected readonly tunnelOptions = [
    { value: "quick", text: "remote.panel.tunnels.quick" },
    { value: "named", text: "remote.panel.tunnels.named" },
  ];

  constructor() {
    this.page.attach(inject(DestroyRef));
  }

  protected inputValue(event: unknown): string {
    if (typeof event === "string" || typeof event === "number") return String(event);
    const value = (event as { value?: unknown } | null)?.value;
    return value === undefined || value === null ? "" : String(value);
  }

  protected toggle(field: "restore" | "terminal", event: unknown): void {
    void this.page.save(field, this.inputValue(event) === "true" || event === true);
  }

  /** Saves the domain when the field is left or on Enter. */
  protected commitHostname(): void {
    void this.page.save("hostname", this.page.form()?.hostname ?? "");
  }

  /** Saves the port when the field is left or on Enter. */
  protected commitPort(): void {
    void this.page.save("port", Number(this.page.form()?.port ?? 3085));
  }
}
