import { DOCUMENT } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { of } from "rxjs";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { describe, expect, it, vi } from "vitest";
import { DcfHarnessWorkspacesFirstComponent } from "./first.component";

describe("DcfHarnessWorkspacesFirstComponent", () => {
  it("opens the dialog at once and loads the page of the created workspace", async () => {
    const assign = vi.fn();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideRouter([]), { provide: HarnessUiApi, useValue: { projects: () => of([]), hostDirectoryPickAvailable: () => of({ available: false }) } }],
    });
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesFirstComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance;
    expect(component.open()).toBe(true);
    const document = TestBed.inject(DOCUMENT);
    vi.spyOn(document, "defaultView", "get").mockReturnValue({ location: { assign } } as never);
    component["onCreated"]({ workspaceId: "ws 1" } as never);
    expect(assign).toHaveBeenCalledWith("/orchestration/ws%201");
  });
});
