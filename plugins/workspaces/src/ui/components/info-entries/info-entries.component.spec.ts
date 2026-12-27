import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it } from "vitest";
import { registerInfoEntry } from "../info/info.registry";
import { DcfHarnessWorkspacesInfoEntriesComponent } from "./info-entries.component";

@Component({ selector: "ngx-test-entry", template: "loaded" })
class EntryComponent {}

let dispose: Array<() => void> = [];
afterEach(() => {
  for (const remove of dispose) remove();
  dispose = [];
  setActivePlugins(null);
});

it("C23 one failure stays in its group, and Try again loads it", async () => {
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  let attempts = 0;
  dispose.push(
    registerInfoEntry("group", {
      id: "bad",
      order: 1,
      labelKey: "bad.label",
      pluginId: "bad",
      loadComponent: async () => {
        if (++attempts === 1) throw new Error("no chunk");
        return EntryComponent;
      },
    }),
    registerInfoEntry("group", { id: "good", order: 2, labelKey: "good.label", pluginId: "good", loadComponent: async () => EntryComponent })
  );
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesInfoEntriesComponent);
  fixture.componentRef.setInput("place", "group");
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(root.textContent).toContain("loaded");
  root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
  await settle();
  expect(root.querySelector('[role="alert"]')).toBeNull();
  expect(root.querySelectorAll("ngx-test-entry")).toHaveLength(2);
});

it("C42 an entry without settingsKey leaves no line in the box while its plugin is off", async () => {
  setActivePlugins([]);
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  dispose.push(
    registerInfoEntry("environment", {
      id: "off.line",
      order: 20,
      labelKey: "off.name",
      pluginId: "off",
      loadComponent: async () => EntryComponent,
    })
  );
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesInfoEntriesComponent);
  fixture.componentRef.setInput("place", "environment");
  fixture.detectChanges();
  await fixture.whenStable();
  expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe("");
  expect(fixture.nativeElement.querySelector("ngx-test-entry")).toBeNull();
});
