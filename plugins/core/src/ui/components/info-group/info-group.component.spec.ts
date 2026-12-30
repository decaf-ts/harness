import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it } from "vitest";
import { DcfHarnessInfoGroupComponent } from "./info-group.component";

@Component({
  imports: [DcfHarnessInfoGroupComponent],
  template: `<ngx-decaf-harness-info-group title="group.title" [loading]="loading()" [failed]="failed()" [empty]="empty()" (retryEvent)="retried()"><p>row</p></ngx-decaf-harness-info-group>`,
})
class HostComponent {
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly empty = signal<string | null>(null);
  retries = 0;
  retried(): void {
    this.retries += 1;
  }
}

it("C23 draws rows, or the waiting, empty and failed state with Try again", () => {
  TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(HostComponent);
  const root = fixture.nativeElement as HTMLElement;
  const host = fixture.componentInstance;
  fixture.detectChanges();
  expect(root.querySelector("h3")!.textContent).toContain("group.title");
  expect(root.textContent).toContain("row");
  host.loading.set(true);
  fixture.detectChanges();
  expect(root.querySelector('[role="status"]')).not.toBeNull();
  expect(root.textContent).not.toContain("row");
  host.loading.set(false);
  host.empty.set("group.empty");
  fixture.detectChanges();
  expect(root.textContent).toContain("group.empty");
  host.failed.set(true);
  fixture.detectChanges();
  root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
  expect(host.retries).toBe(1);
});
