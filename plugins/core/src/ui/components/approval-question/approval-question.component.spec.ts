/**
 * @module harness-core/ui/components/approval-question/spec
 * @summary The one approval question and its flow: the PIN once, the credential for the page, only on a 401 with a secret.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessApprovalService } from "../../services/approval.service";
import { DcfHarnessApprovalQuestionComponent } from "./approval-question.component";

let fixture: ComponentFixture<DcfHarnessApprovalQuestionComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  TestBed.resetTestingModule();
});

function mount(
  prompt: { secret: "pin" | "token"; pinLength: number },
  testId: string,
  pinLabel?: string
): ComponentFixture<DcfHarnessApprovalQuestionComponent> {
  TestBed.configureTestingModule({
    imports: [DcfHarnessApprovalQuestionComponent],
    providers: [provideTranslateService()],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", {
    harness: {
      approval: { pin: "Confirmation PIN", token: "Approval credential", save: "Approve", cancel: "Cancel" },
    },
    probe: { entryPin: "Entry PIN" },
  });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessApprovalQuestionComponent);
  fixture.componentRef.setInput("prompt", prompt);
  fixture.componentRef.setInput("testId", testId);
  if (pinLabel !== undefined) fixture.componentRef.setInput("pinLabel", pinLabel);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return fixture;
}

describe("the shared approval question", () => {
  it("sends the credential typed and cancels", () => {
    const host = mount({ secret: "token", pinLength: 0 }, "probe-question");
    const submitted = vi.fn();
    const cancelled = vi.fn();
    host.componentInstance.submitEvent.subscribe(submitted);
    host.componentInstance.cancelEvent.subscribe(cancelled);

    const input = document.querySelector<HTMLInputElement>('[data-testid="probe-question-token"] input')!;
    input.value = " the-secret ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    host.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-testid="probe-question-submit"] button')!.click();
    expect(submitted).toHaveBeenCalledWith("the-secret");

    document.querySelector<HTMLButtonElement>('[data-testid="probe-question-cancel"] button')!.click();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it("draws the PIN field with its own label", () => {
    mount({ secret: "pin", pinLength: 6 }, "probe-pin");
    const pin = document.querySelector('[data-testid="probe-pin-pin"]');
    expect(pin).not.toBeNull();
    expect(pin!.textContent).toContain("Confirmation PIN");
  });

  it("uses the PIN label input when given, keeping the confirmation PIN as the default", () => {
    mount({ secret: "pin", pinLength: 6 }, "probe-pin-entry", "probe.entryPin");
    expect(document.querySelector('[data-testid="probe-pin-entry-pin"]')!.textContent).toContain("Entry PIN");
    expect(document.querySelector('[data-testid="probe-pin-entry-pin"]')!.textContent).not.toContain("Confirmation PIN");
  });
});

describe("the shared approval flow", () => {
  it("asks only on a 401 that names a secret; the PIN goes once, the credential for the screen", async () => {
    const service = new DcfHarnessApprovalService();
    const owner = service.owner();
    const retry = vi.fn();
    const pin = { secret: "pin" as const, pinLength: 4 };

    expect(await owner.request({ status: 403 }, async () => pin, retry)).toBe(false);
    expect(await owner.request({ status: 401 }, async () => ({ secret: null }), retry)).toBe(false);
    expect(owner.prompt()).toBeNull();

    expect(await owner.request({ status: 401 }, async () => pin, retry)).toBe(true);
    expect(owner.prompt()).toEqual({ secret: "pin", pinLength: 4 });
    expect(owner.headers()).toEqual({});
    owner.submit(" 1234 ");
    expect(retry).toHaveBeenCalledTimes(1);
    expect(owner.headers()).toEqual({ pin: "1234" });
    expect(owner.headers()).toEqual({});

    expect(await owner.request({ code: 401 }, async () => ({ secret: "token" }), retry)).toBe(true);
    owner.submit("the-token");
    expect(retry).toHaveBeenCalledTimes(2);
    expect(owner.headers()).toEqual({ token: "the-token" });
    expect(owner.headers()).toEqual({ token: "the-token" });
  });

  it("keeps each screen's question and credential to that screen and drops them on release", async () => {
    const service = new DcfHarnessApprovalService();
    const workflow = service.owner();
    const run = service.owner();
    const workflowRetry = vi.fn();
    const runRetry = vi.fn();

    expect(await workflow.request({ status: 401 }, async () => ({ secret: "token" }), workflowRetry)).toBe(true);
    expect(workflow.prompt()).not.toBeNull();
    expect(run.prompt()).toBeNull();
    workflow.submit("workflow-token");
    expect(workflow.headers()).toEqual({ token: "workflow-token" });
    expect(run.headers()).toEqual({});
    expect((await run.request({ status: 401 }, async () => ({ secret: "token" }), runRetry))).toBe(true);
    expect(run.prompt()).not.toBeNull();

    workflow.release();
    expect(workflow.prompt()).toBeNull();
    expect(workflow.headers()).toEqual({});
    expect(run.prompt()).not.toBeNull();
    expect(run.headers()).toEqual({});

    workflow.submit("late");
    expect(workflowRetry).toHaveBeenCalledTimes(1);
    run.cancel();
    run.release();
    expect(run.prompt()).toBeNull();
  });

  it("ignores an access read that answers after the screen was released", async () => {
    const service = new DcfHarnessApprovalService();
    const owner = service.owner();
    let resolveAccess!: (value: { secret: "token" }) => void;
    const pending = new Promise<{ secret: "token" }>((resolve) => {
      resolveAccess = resolve;
    });
    const retry = vi.fn();

    const asked = owner.request({ status: 401 }, () => pending, retry);
    owner.release();
    resolveAccess({ secret: "token" });
    expect(await asked).toBe(false);
    expect(owner.prompt()).toBeNull();
    owner.submit("typed");
    expect(retry).not.toHaveBeenCalled();
  });
});
