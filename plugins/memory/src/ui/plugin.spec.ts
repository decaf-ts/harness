import { TestBed } from "@angular/core/testing";
import { registerPanelSlots, registerPluginPanels } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessWorkspacesInfoEntriesComponent } from "@decaf-ts/harness-workspaces/ui";
import { WORKSPACE_SLOTS } from "../../../workspaces/src/ui/slots";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it } from "vitest";
import { MemoryInfoPanel } from "./panels";

afterEach(() => setActivePlugins(null));

it("C33 memory gives a line and no component", () => {
  expect(MemoryInfoPanel.components).toEqual({});
  const remove = [registerPanelSlots(WORKSPACE_SLOTS), registerPluginPanels([MemoryInfoPanel])];
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesInfoEntriesComponent);
  fixture.componentRef.setInput("place", "environment");
  const link = (): string => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('a[href="/settings/memory"]')!.textContent!.trim();
  };
  expect(link()).toBe("harness.workspace.info.on");
  setActivePlugins([]);
  expect(link()).toBe("harness.workspace.info.off");
  for (const dispose of remove.reverse()) dispose();
});
