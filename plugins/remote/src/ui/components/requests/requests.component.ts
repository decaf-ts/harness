/**
 * @module harness-remote/ui/components/requests
 * @description The requests to enter, with Admit and Deny.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import { DcfButtonComponent, DcfInputFieldComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  harnessSettingsRowTheme,
  harnessSettingsRowsClass,
} from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { remoteRequestsTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-requests",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./requests.component.html",
  host: { class: "contents" },
})
export class DcfHarnessRemoteRequestsComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteRequestsTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowsClass = harnessSettingsRowsClass;
  /** The code typed from the phone, under Cloudflare. */
  protected readonly code = signal("");

  constructor() {
    this.page.attach(inject(DestroyRef));
  }

  protected setCode(event: unknown): void {
    const value = typeof event === "string" ? event : (event as { value?: unknown } | null)?.value;
    this.code.set(value === undefined || value === null ? "" : String(value));
  }

  /** Admits the request whose phone code the owner typed; the field has its own button. */
  protected async admitCode(): Promise<void> {
    const id = this.page.state()?.requests[0]?.id;
    if (!id) return;
    await this.page.admit(id, this.code().trim());
    if (!this.page.error() && !this.page.pinOpen()) this.code.set("");
  }

  protected secondsLeft(ms: number): number {
    return Math.max(0, Math.ceil(ms / 1000));
  }
}
