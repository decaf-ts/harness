import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it } from "vitest";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { DcfHarnessGitBranchLineComponent } from "./branch-line.component";

it("C32 draws no line with no branch checked out", () => {
  const status = signal({ isRepo: true, branch: "" });
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: DcfHarnessGitInfoService, useValue: { status, failed: signal(false), watch: () => () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessGitBranchLineComponent);
  fixture.componentRef.setInput("workspaceId", "w1");
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent.trim()).toBe("");
  status.set({ isRepo: true, branch: "main" });
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain("main");
});
