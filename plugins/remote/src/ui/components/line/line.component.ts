/**
 * @module harness-remote/ui/components/line
 * @description The remote control line of the Environment group in the session info box.
 */
import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { DcfCheckboxComponent, Dynamic } from "@decaf-ts/for-angular";
import { harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessRemoteInfoService } from "../../services/info.service";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-info-line",
  standalone: true,
  imports: [DcfCheckboxComponent, TranslatePipe],
  templateUrl: "./line.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "contents" },
})
export class DcfHarnessRemoteInfoLineComponent {
  protected readonly info = inject(DcfHarnessRemoteInfoService);
  protected readonly rows = harnessInfoRowTheme;
  protected readonly settingsHref = "/settings/remote";
  protected readonly on = computed(() => this.info.state()?.status === "on");

  protected handleToggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const next = value === true || String(value) === "true";
    void this.info.toggle(next);
  }
}
