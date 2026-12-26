import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { WorkspaceService } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it } from "vitest";
import { DcfHarnessWorkspacesEnvironmentComponent } from "./environment.component";

it("C22 keeps what the old card showed: the folder and its path", () => {
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: WorkspaceService, useValue: { workspaces: signal([{ workspaceId: "w1", title: "Project", path: "/srv/project" }]) } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesEnvironmentComponent);
  fixture.componentRef.setInput("workspaceId", "w1");
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain("Project");
  expect(fixture.nativeElement.textContent).toContain("/srv/project");
});
