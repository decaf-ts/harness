/**
 * @module harness-remote/ui/components/devices
 * @description The admitted devices, with Put out on each and Put everybody out at the right of the title.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { remoteDevicesTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-devices",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
  ],
  templateUrl: "./devices.component.html",
  host: { class: "contents" },
})
export class DcfHarnessRemoteDevicesComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteDevicesTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  protected readonly titleId = `dcf-harness-remote-devices-${generateRandomValue()}`;

  constructor() {
    this.page.attach(inject(DestroyRef));
  }

  protected when(ms: number): string {
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return String(ms);
    }
  }
}
