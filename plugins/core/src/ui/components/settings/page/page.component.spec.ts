import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it } from "vitest";
import { DcfHarnessSettingsPageComponent } from "./page.component";
import { harnessSettingsPageTheme } from "./theme";

@Component({
  imports: [DcfHarnessSettingsPageComponent],
  template: `<ngx-decaf-harness-settings-page title="Settings" [tabs]="tabs()" [(activeIndex)]="active">
    <ng-template let-tab><p>{{ tab ? tab.title : "single" }}</p></ng-template>
  </ngx-decaf-harness-settings-page>`,
})
class HostComponent {
  readonly tabs = signal<{ title: string }[] | undefined>(undefined);
  readonly active = signal(1);
}

describe("DcfHarnessSettingsPageComponent", () => {
  it("draws the content once, or once per tab with the asked one open", async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const texts = (): string[] => [...root.querySelectorAll("p")].map((p) => p.textContent!);
    expect(root.querySelector('[data-testid="settings-card-title"]')?.textContent).toContain("Settings");
    expect(texts()).toEqual(["single"]);
    for (const name of harnessSettingsPageTheme.root.split(" "))
      expect(root.querySelector(".dcf-page-settings")!.innerHTML).toContain(name);

    fixture.componentInstance.tabs.set([{ title: "One" }, { title: "Two" }]);
    await fixture.whenStable();
    expect(texts()).toEqual(["One", "Two"]);
    expect([...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map(({ hidden }) => hidden)).toEqual([true, false]);
    root.querySelectorAll<HTMLElement>('[role="tab"]')[0].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.active()).toBe(0);
  });
});
