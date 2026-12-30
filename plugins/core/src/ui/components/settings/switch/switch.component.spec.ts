import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { describe, expect, it } from "vitest";
import { DcfHarnessSettingsSwitchComponent } from "./switch.component";

describe("DcfHarnessSettingsSwitchComponent", () => {
  it("says whether the plugin is on, and keeps the chosen position, locked, while the change is on its way", () => {
    TestBed.configureTestingModule({ imports: [DcfHarnessSettingsSwitchComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DcfHarnessSettingsSwitchComponent);
    const chosen: boolean[] = [];
    fixture.componentInstance.toggleEvent.subscribe((on) => chosen.push(on));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const status = (): string => root.querySelector('[role="status"]')!.textContent!.trim();
    const control = (): HTMLInputElement => root.querySelector('input[name="enabled"]')!;
    expect([status(), control().checked]).toEqual(["settings.active.off", false]);
    control().click();
    fixture.componentRef.setInput("busy", true);
    fixture.detectChanges();
    expect([chosen, control().checked, control().disabled]).toEqual([[true], true, true]);
    fixture.componentRef.setInput("on", true);
    fixture.componentRef.setInput("busy", false);
    fixture.detectChanges();
    expect([status(), control().checked, control().disabled]).toEqual(["settings.active.on", true, false]);
    fixture.destroy();
  });
});
