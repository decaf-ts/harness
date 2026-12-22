import { Component, inject, provideZoneChangeDetection, signal } from "@angular/core";
import { provideHttpClient } from "@angular/common/http";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { DcfButtonComponent, DcfIconComponent, DcfInputFieldComponent, NgxMediaService, provideDecafDarkMode, provideDecafI18nConfig } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, DcfHarnessModalSectionComponent, DcfHarnessNewWorkspaceDialogComponent } from "@harness/ui";

@Component({
  selector: "ngx-harness-root",
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, DcfInputFieldComponent, DcfHarnessModalComponent, DcfHarnessModalSectionComponent, DcfHarnessNewWorkspaceDialogComponent],
  template: `
    <p>Page behind the modal. Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
    <button type="button" data-testid="probe-open" (click)="first.set(true)">open</button>
    <button type="button" data-testid="probe-headless" (click)="headless.set(true)">headless</button>
    <button type="button" data-testid="probe-long" (click)="long.set(true)">long</button>
    <button type="button" data-testid="probe-analog" (click)="analog.set(true)">analog</button>
    <ngx-decaf-harness-modal id="m1" [(open)]="first" title="Rename the workspace" description="The folder on disk keeps its name." [fullscreenToggle]="true" [resizable]="true" shortcutModal="probe">
      <ngx-decaf-icon dcfModalTitleIcon name="folder" size="small" aria-hidden="true" />
      <ngx-decaf-button dcfModalActions size="small" fill="outline" color="default">Reset</ngx-decaf-button>
      <ngx-decaf-harness-modal-section>
        <p>/home/user/development/a-very-long-path/a-very-long-path/a-very-long-path/a-very-long-path/a-very-long-path</p>
        <ngx-decaf-input data-modal-autofocus name="n" for="n" type="text" placeholder="Name"></ngx-decaf-input>
      </ngx-decaf-harness-modal-section>
      <div dcfModalFooter class="flex gap-2">
        <ngx-decaf-button color="primary" fill="solid" data-testid="probe-second" (clickEvent)="second.set(true)">Second</ngx-decaf-button>
        <ngx-decaf-button color="default" fill="outline" (clickEvent)="first.set(false)">Cancel</ngx-decaf-button>
      </div>
    </ngx-decaf-harness-modal>
    <ngx-decaf-harness-modal id="m2" [(open)]="second" title="Second modal" size="small" [fullscreenToggle]="true" [resizable]="true">
      <ngx-decaf-harness-modal-section>Stacked over the first one.</ngx-decaf-harness-modal-section>
    </ngx-decaf-harness-modal>
    <ngx-decaf-harness-modal id="m3" [(open)]="headless" title="Headless" [headless]="true">
      <div class="p-6">Only the caller content.</div>
    </ngx-decaf-harness-modal>
    <ngx-decaf-harness-modal id="m4" [(open)]="long" title="Long text" [resizable]="true">
      <ngx-decaf-harness-modal-section>@for (i of lines; track i) { <p>Line {{ i }}</p> }</ngx-decaf-harness-modal-section>
    </ngx-decaf-harness-modal>
    <ngx-decaf-harness-new-workspace-dialog [(open)]="analog" />
  `,
})
class ProbeComponent {
  readonly first = signal(false);
  readonly second = signal(false);
  readonly headless = signal(false);
  readonly long = signal(false);
  readonly analog = signal(false);
  readonly lines = Array.from({ length: 80 }, (_, i) => i);
  constructor() {
    (window as unknown as Record<string, unknown>)["probeMedia"] = inject(NgxMediaService);
  }
}

bootstrapApplication(ProbeComponent, {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideHttpClient(),
    provideRouter([]),
    provideDecafDarkMode(),
    ...provideDecafI18nConfig({ fallbackLang: "en", lang: "en" }, [{ prefix: "./assets/i18n/", suffix: ".json" }]),
  ],
});
