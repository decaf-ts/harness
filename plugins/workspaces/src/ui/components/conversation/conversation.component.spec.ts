import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HARNESS_WORKSPACE_API } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "../../services/workspace.service";
import { provideTranslateService } from "@ngx-translate/core";
import { expect, it, vi } from "vitest";
import { DcfHarnessWorkspacesConversationComponent } from "./conversation.component";

const page = {
  activeSession: signal({ title: "My talk", status: "active", updatedAt: "2026-01-02T03:04:05Z", provider: "p" }),
  selectedModel: signal({ name: "Model X", provider: "Vendor", reasoning: { defaultEffort: "high", efforts: [{ id: "high", name: "High" }] } }),
  selectedEffort: signal(null),
  approvalMode: signal("edits"),
};
const cost = { totalCost: 1.5, currency: "USD", inputTokens: 11, outputTokens: 22, calls: 3 };
const budget = { state: "ok", limit: 10, spent: 2, currency: "USD", usageRatio: 0.2, providerUsage: [{ provider: "capped", cap: 5, spent: 1, currency: "USD", usageRatio: 0.2 }] };

it("C22 keeps what the old card showed, and C23 a failed cost says so and asks again", async () => {
  const api = { costTotals: vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(cost), aiBudget: vi.fn().mockResolvedValue(budget) };
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: WorkspaceService, useValue: page }, { provide: HARNESS_WORKSPACE_API, useValue: api }],
  });
  const fixture = TestBed.createComponent(DcfHarnessWorkspacesConversationComponent);
  fixture.componentRef.setInput("sessionId", "session-1");
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  for (const text of ["My talk", "session-1", "info.state.active", "2026", "Model X", "Vendor", "High", "approval.mode.edits"]) {
    expect(root.textContent).toContain(text);
  }
  root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
  await settle();
  expect(api.costTotals).toHaveBeenLastCalledWith("session-1");
  for (const text of ["$1.50", "11", "22", "info.calls", "info.budgetState.ok", "capped"]) {
    expect(root.textContent).toContain(text);
  }
  const capped = [...root.querySelectorAll("span")].find((span) => span.textContent === "capped")!;
  expect(capped.className).toContain("truncate");
  expect(capped.nextElementSibling!.className).toContain("shrink-0");
});
