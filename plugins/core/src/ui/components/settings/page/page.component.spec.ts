import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it } from "vitest";
import { DcfHarnessSettingsPageComponent } from "./page.component";
import { harnessSettingsPageTheme } from "./theme";

@Component({
  imports: [DcfHarnessSettingsPageComponent],
  template: `<ngx-decaf-harness-settings-page title="Settings" [bare]="bare()" [tabs]="tabs()" [(activeIndex)]="active">
    <ng-template let-tab><p>{{ tab ? tab.title : "single" }}</p></ng-template>
  </ngx-decaf-harness-settings-page>`,
})
class HostComponent {
  readonly tabs = signal<{ title: string }[] | undefined>(undefined);
  readonly active = signal(1);
  readonly bare = signal(false);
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
    const headings = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('h1, [role="heading"][aria-level="1"]')];
    expect(headings().map((heading) => heading.textContent!.trim())).toEqual(["Settings"]);
    expect(headings()[0].className).not.toContain("sr-only");
    // The groups in it bring the cards.
    expect(root.querySelector(".dcf-card")).toBeNull();
    expect(texts()).toEqual(["single"]);
    for (const name of harnessSettingsPageTheme.root.split(" "))
      expect(root.querySelector(".dcf-page-settings")!.innerHTML).toContain(name);

    fixture.componentInstance.tabs.set([{ title: "One" }, { title: "Two" }]);
    await fixture.whenStable();
    expect(texts()).toEqual(["One", "Two"]);
    expect([...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map(({ hidden }) => hidden)).toEqual([true, false]);
    // The tabs are the title one sees; screen readers still get the heading.
    expect(headings()).toHaveLength(1);
    expect(headings()[0].className).toContain("sr-only");
    root.querySelectorAll<HTMLElement>('[role="tab"]')[0].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.active()).toBe(0);

    fixture.componentInstance.bare.set(true);
    await fixture.whenStable();
    expect(headings()).toEqual([]);
    expect(root.querySelector('[role="tablist"]')).toBeNull();
    expect(texts()).toEqual(["single"]);
  });

  it("starts with what could not be saved, once, on screen while the page scrolls, for a section with its own frame too", () => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    for (const bare of [false, true]) {
      fixture.componentInstance.bare.set(bare);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const [failure, ...more] = root.querySelectorAll("ngx-decaf-harness-settings-failure");
      expect(more).toEqual([]);
      expect(failure.previousElementSibling).toBeNull();
      // A direct child of the page: in a box of its own height it would scroll away.
      expect(failure.parentElement!.contains(root.querySelector("p"))).toBe(true);
      for (const name of ["sticky", "top-0", "z-10"]) expect(failure.classList).toContain(name);
    }
  });
});
