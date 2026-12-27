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

function mount(prompt: { secret: "pin" | "token"; pinLength: number }, testId: string): ComponentFixture<DcfHarnessApprovalQuestionComponent> {
  TestBed.configureTestingModule({
    imports: [DcfHarnessApprovalQuestionComponent],
    providers: [provideTranslateService()],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", {
    harness: {
      approval: { pin: "Confirmation PIN", token: "Approval credential", save: "Approve", cancel: "Cancel" },
    },
  });
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessApprovalQuestionComponent);
  fixture.componentRef.setInput("prompt", prompt);
  fixture.componentRef.setInput("testId", testId);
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
});

describe("the shared approval flow", () => {
  it("asks only on a 401 that names a secret; the PIN goes once, the credential for the page", async () => {
    const service = new DcfHarnessApprovalService();
    const retry = vi.fn();
    const pin = { secret: "pin" as const, pinLength: 4 };

    expect(await service.request({ status: 403 }, async () => pin, retry)).toBe(false);
    expect(await service.request({ status: 401 }, async () => ({ secret: null }), retry)).toBe(false);
    expect(service.prompt()).toBeNull();

    expect(await service.request({ status: 401 }, async () => pin, retry)).toBe(true);
    expect(service.prompt()).toEqual({ secret: "pin", pinLength: 4 });
    expect(service.headers()).toEqual({});
    service.submit(" 1234 ");
    expect(retry).toHaveBeenCalledTimes(1);
    expect(service.headers()).toEqual({ pin: "1234" });
    expect(service.headers()).toEqual({});

    expect(await service.request({ code: 401 }, async () => ({ secret: "token" }), retry)).toBe(true);
    service.submit("the-token");
    expect(retry).toHaveBeenCalledTimes(2);
    expect(service.headers()).toEqual({ token: "the-token" });
    expect(service.headers()).toEqual({ token: "the-token" });
  });
});
