/**
 * @module harness-remote/ui/components/entry-pin.spec
 * @summary The entry PIN row: switch, two equal PINs to turn on, Change PIN and the turned-off alert.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import type { RemoteState } from "../../../shared/contracts";
import { DcfHarnessRemoteEntryPinComponent } from "./entry-pin.component";
import { REMOTE_TRANSPORT, type RemoteActionRunner } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function build(state: Partial<RemoteState> = {}) {
  const transport = {
    setPin: vi.fn().mockResolvedValue({}),
  };
  const runner = vi.fn<RemoteActionRunner>(async (action) => action());
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteEntryPinComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) }), { provide: REMOTE_TRANSPORT, useValue: transport }],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteEntryPinComponent);
  fixture.componentRef.setInput("state", {
    status: "off",
    pin: false,
    pinTurnedOff: false,
    install: null,
    qrExpiresAt: null,
    ...state,
  } as RemoteState);
  fixture.componentRef.setInput("run", runner);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const switchInput = (): HTMLInputElement =>
    root.querySelector<HTMLInputElement>('[data-testid="remote-entry-pin-switch"] input')!;
  const password = (index: number): HTMLInputElement =>
    root.querySelectorAll<HTMLInputElement>('[data-testid="remote-entry-pin-dialog"] input[type="password"]')[index]!;
  const type = async (index: number, value: string): Promise<void> => {
    const input = password(index);
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
  };
  const click = (testId: string): void => {
    const node = root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    (node?.querySelector<HTMLElement>("button") ?? node)!.click();
  };
  return { fixture, root, transport, runner, changed, switchInput, type, click };
}

describe("DcfHarnessRemoteEntryPinComponent", () => {
  it("turns on only with two equal PINs", async () => {
    const { fixture, root, transport, changed, switchInput, type, click } = build();
    expect(root.textContent).toContain("At least 4 digits");
    expect(switchInput().getAttribute("aria-label")).toBe("Entry PIN");
    expect(root.querySelector('[data-testid="remote-entry-pin-change"]')).toBeNull();
    switchInput().click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).not.toBeNull());

    await type(0, "4821");
    await type(1, "4822");
    click("remote-entry-pin-save");
    fixture.detectChanges();
    expect(transport.setPin).not.toHaveBeenCalled();
    expect(root.querySelector('[data-testid="remote-entry-pin-error"]')!.textContent).toContain("not the same");

    await type(0, "12");
    await type(1, "12");
    click("remote-entry-pin-save");
    fixture.detectChanges();
    expect(transport.setPin).not.toHaveBeenCalled();
    expect(root.querySelector('[data-testid="remote-entry-pin-error"]')!.textContent).toContain("4 to 12");

    await type(0, "4821");
    await type(1, "4821");
    click("remote-entry-pin-save");
    await vi.waitFor(() => expect(transport.setPin).toHaveBeenCalledWith(true, "4821", undefined));
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).toBeNull());
    expect(changed).toHaveBeenCalled();
  });

  it("says that it turned itself off", () => {
    const { root } = build({ pin: false, pinTurnedOff: true });
    expect(root.querySelector('[data-testid="remote-entry-pin-off-alert"]')!.textContent).toContain(
      "The entry PIN was turned off after 10 wrong tries. Turn it on again to use it."
    );
  });

  it("shows Change PIN while on and turns the entry PIN off", async () => {
    const { fixture, root, transport, changed, switchInput, click } = build({ pin: true });
    expect(root.querySelector('[data-testid="remote-entry-pin-change"]')).not.toBeNull();
    click("remote-entry-pin-change");
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).not.toBeNull());
    click("remote-entry-pin-cancel");
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).toBeNull());

    switchInput().click();
    await vi.waitFor(() => expect(transport.setPin).toHaveBeenCalledWith(false, undefined, undefined));
    expect(changed).toHaveBeenCalled();
  });

  it("puts the switch back to the server value when the window is cancelled", async () => {
    const { fixture, root, switchInput, click } = build({ pin: false });
    switchInput().click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).not.toBeNull());
    expect(switchInput().checked).toBe(true);
    click("remote-entry-pin-cancel");
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).toBeNull());
    expect(switchInput().checked).toBe(false);
  });

  it("shows why the server refused the entry PIN inside the window", async () => {
    const { fixture, root, transport, switchInput, type, click } = build({ pin: false });
    transport.setPin.mockRejectedValueOnce(
      Object.assign(new Error("The entry PIN could not be saved"), { status: 500 })
    );
    switchInput().click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).not.toBeNull());
    await type(0, "4821");
    await type(1, "4821");
    click("remote-entry-pin-save");
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(root.querySelector('[data-testid="remote-entry-pin-error"]')?.textContent).toContain(
        "The entry PIN could not be saved"
      )
    );
    expect(root.querySelector('[data-testid="remote-entry-pin-dialog"]')).not.toBeNull();
  });
});
