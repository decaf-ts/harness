import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it } from "vitest";
import { DcfHarnessSettingsTabsComponent } from "./tabs.component";

@Component({
  imports: [DcfHarnessSettingsTabsComponent],
  template: `<ngx-decaf-harness-settings-tabs [tabs]="tabs" [(activeIndex)]="active"
    ><ng-template let-tab><input [name]="tab.title" /></ng-template></ngx-decaf-harness-settings-tabs>`,
})
class HostComponent {
  readonly tabs = [{ title: "First" }, { title: "Second" }];
  readonly active = signal(1);
}

it("draws each panel once, keeps the hidden one mounted, and reports the open tab", () => {
  TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const panels = (): boolean[] => [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => panel.hidden === true);
  expect([...root.querySelectorAll("input")].map((input) => input.name)).toEqual(["First", "Second"]);
  expect(panels()).toEqual([true, false]);

  const input = root.querySelector("input")!;
  input.value = "typed";
  root.querySelector<HTMLElement>('[role="tab"]')!.click();
  fixture.detectChanges();
  expect(fixture.componentInstance.active()).toBe(0);
  expect(panels()).toEqual([false, true]);
  expect(root.querySelector("input")).toBe(input);
  expect(input.value).toBe("typed");
  // The tabs line up with the edges of the cards under them.
  expect(root.querySelector('[role="tablist"]')!.className).not.toMatch(/(^|\s)(p|px)-/);
  expect(root.querySelector('[role="tabpanel"]')!.className).not.toMatch(/(^|\s)(p|px|py)-/);
});
