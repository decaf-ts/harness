import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { WorkspaceService } from "../../services/workspace.service";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateService } from "@ngx-translate/core";
import { WORKSPACE_FILES_TABS } from "@decaf-ts/harness-files/ui/shell";
import { afterEach, expect, it, vi } from "vitest";
import { SESSION_INFO_TRANSPORT } from "../../transport/session-info.transport";
import { INFO_BOX } from "../info/info.registry";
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

afterEach(() => setActivePlugins(null));

async function withFiles(provider: string) {
  const openFile = vi.fn();
  const close = vi.fn();
  const instructions = vi.fn().mockResolvedValue({ files: [{ name: "AGENTS.md", path: "AGENTS.md" }, { name: "~/CLAUDE.md" }] });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: WorkspaceService, useValue: { workspaces: signal([]) } },
      { provide: SESSION_INFO_TRANSPORT, useValue: { instructions } },
      { provide: WORKSPACE_FILES_TABS, useValue: { openFile } },
      { provide: INFO_BOX, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesEnvironmentComponent);
  fixture.componentRef.setInput("sessionId", "s1");
  fixture.componentRef.setInput("provider", provider);
  for (let turn = 0; turn < 3; turn++) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  return { fixture, openFile, close, instructions, root: fixture.nativeElement as HTMLElement };
}

it("C28 opens an instruction file", async () => {
  const { fixture, openFile, close, root } = await withFiles("vendor");
  expect(root.querySelectorAll("li button")).toHaveLength(1);
  const file = root.querySelector<HTMLButtonElement>("li button")!;
  expect(file.className).toContain("truncate");
  expect(file.className).not.toContain("inline-flex");
  expect(root.textContent).toContain("~/CLAUDE.md");
  root.querySelector<HTMLButtonElement>("li button")!.click();
  expect(openFile).toHaveBeenCalledWith("AGENTS.md");
  expect(close).toHaveBeenCalled();
  setActivePlugins([]);
  fixture.componentRef.setInput("workspaceId", "w");
  fixture.detectChanges();
  expect(root.querySelector("li button")).toBeNull();
});

it("C31 asks for no instruction file of a program of this computer", async () => {
  const { root, instructions } = await withFiles("x-cli");
  expect(instructions).not.toHaveBeenCalled();
  expect(root.querySelector("li")).toBeNull();
});
