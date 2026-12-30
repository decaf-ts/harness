import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormControl, FormGroup } from "@angular/forms";
import { Dynamic } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it } from "vitest";
import { DcfHarnessSettingsSectionComponent } from "./section.component";

/** Stand-in for a control the renderer knows, so the section draws its rows without one. */
@Dynamic()
@Component({ selector: "section-probe-field", standalone: true, template: "" })
class ProbeFieldComponent {
  readonly name = input("");
}

/** Used by name only: the list keeps it registered. */
const REGISTERED = [ProbeFieldComponent];

@Component({
  imports: [DcfHarnessSettingsSectionComponent],
  template: `<ngx-decaf-harness-settings-section [children]="fields" [parentForm]="form" [gate]="gate()" />`,
})
class HostComponent {
  readonly fields = ["on", "second", "last"].map((name) => ({ tag: "section-probe-field", props: { name, label: name } })) as never;
  readonly form = new FormGroup({ on: new FormControl(true) });
  readonly gate = signal("on");
}

it("draws a line only between the rows that show", () => {
  TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const section = root.querySelector<HTMLElement>('[data-testid="settings-section"]')!;
  // The selector of the class that draws the line, applied here because the runner has no stylesheet.
  const line = /\[&(\S+)\]:border-t(?=\s|$)/.exec(section.className)![1].replaceAll("_", " ");
  const rows = (): boolean[] => {
    const lined = new Set(section.querySelectorAll(`:scope ${line}`));
    return [...section.querySelectorAll('[data-testid="settings-item"]')]
      .filter((row) => !row.closest("[hidden]"))
      .map((row) => lined.has(row));
  };
  expect(section.className).toContain("[&_[data-testid=settings-item]]:border-b-0");
  expect(REGISTERED).toHaveLength(1);
  expect(rows()).toEqual([false, true, true]);

  fixture.componentInstance.form.setValue({ on: false });
  fixture.detectChanges();
  expect(rows()).toEqual([false]);
});
