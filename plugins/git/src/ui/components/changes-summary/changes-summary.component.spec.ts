import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it, vi } from "vitest";
import { DcfHarnessGitInfoService } from "../../helpers/info.service";
import { GIT_TRANSPORT } from "../../transport/git.transport";
import { DcfHarnessGitBranchLineComponent } from "../branch-line/branch-line.component";
import { DcfHarnessGitChangesSummaryComponent } from "./changes-summary.component";

@Component({
  imports: [DcfHarnessGitBranchLineComponent, DcfHarnessGitChangesSummaryComponent],
  template: `<ngx-decaf-harness-git-branch-line workspaceId="w1" /><ngx-decaf-harness-git-changes-summary workspaceId="w1" />`,
})
class HostComponent {}

const entries = [
  { path: "a", xy: "MM", staged: { additions: 3, deletions: 1 }, unstaged: { additions: 2, deletions: 2 } },
  { path: "new", xy: "??" },
  { path: "img", xy: " M", unstaged: { binary: true } },
];

it("F3 says it is waiting while the changes cannot be followed", async () => {
  TestBed.configureTestingModule({
    providers: [
      DcfHarnessGitInfoService,
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      { provide: GIT_TRANSPORT, useValue: { status: vi.fn(() => new Promise(() => undefined)) } },
      { provide: HARNESS_UPDATES, useValue: { observe: () => () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessGitChangesSummaryComponent);
  fixture.componentRef.setInput("workspaceId", "w1");
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector('[role="status"]')).not.toBeNull();
  expect(root.textContent).toContain("harness.workspace.rightPanel.loading");
  fixture.destroy();
});

it("C32 branch and changes from one read", async () => {
  let changed = (): void => undefined;
  const status = vi.fn().mockResolvedValue({ isRepo: true, branch: "main", entries, truncated: false });
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: [
      DcfHarnessGitInfoService,
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      { provide: GIT_TRANSPORT, useValue: { status } },
      {
        provide: HARNESS_UPDATES,
        useValue: {
          observe: (_name: string, _id: string, call: () => void) => {
            changed = call;
            call();
            return () => undefined;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(HostComponent);
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  const root = fixture.nativeElement as HTMLElement;
  const text = () => root.textContent!.replace(/\s+/g, " ");
  await settle();
  expect(status).toHaveBeenCalledTimes(1);
  expect(text()).toContain("main");
  expect(text()).toContain("info.files");
  expect(text()).toContain("+5 −3");

  const answer = async (value: object): Promise<void> => {
    status.mockResolvedValue({ isRepo: true, branch: "main", entries, truncated: false, ...value });
    changed();
    await settle();
  };
  await answer({ truncated: true });
  expect(status).toHaveBeenCalledTimes(2);
  expect(text()).toContain("info.moreThan");
  await answer({ entries: [] });
  expect(text()).toContain("info.clean");
  await answer({ isRepo: false, entries: [] });
  expect(text().trim()).toBe("");
});
