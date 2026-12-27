/**
 * @module harness-remote/ui/components/entry-pin.spec
 * @summary The entry PIN control turns on, shows the new PIN once, acknowledges, makes a new one and turns off.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessRemoteEntryPinComponent } from "./entry-pin.component";
import { REMOTE_TRANSPORT, type RemoteActionRunner } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function build(pin: boolean) {
  const transport = {
    setPin: vi.fn().mockResolvedValue({ pin: "1234567890" }),
  };
  const runner = vi.fn<RemoteActionRunner>(async (action) => action());
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteEntryPinComponent],
    providers: [
      provideTranslateService(),
      { provide: REMOTE_TRANSPORT, useValue: transport },
    ],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteEntryPinComponent);
  fixture.componentRef.setInput("state", { status: "on", pin, qrExpiresAt: null });
  fixture.componentRef.setInput("run", runner);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  return { fixture, root, transport, runner, changed };
}

describe("DcfHarnessRemoteEntryPinComponent", () => {
  it("shows off, turns the entry PIN on, shows it once and accepts I wrote it down", async () => {
    const { fixture, root, transport, runner, changed } = build(false);
    expect(root.textContent).toContain("Entry PIN");
    expect(root.querySelector('[data-testid="remote-entry-pin-state"]')!.textContent).toContain("new 10-digit");
    expect(root.textContent).not.toContain("New entry PIN");
    expect(root.querySelector('[data-testid="remote-entry-pin-disable"]')).toBeNull();
    (root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-enable"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-enable"]'))!.click();
    await vi.waitFor(() => expect(transport.setPin).toHaveBeenCalledWith(true));
    expect(runner).toHaveBeenCalled();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-entry-pin-shown"]')).not.toBeNull();
    });
    expect(root.querySelector('[data-testid="remote-entry-pin-value"]')!.textContent).toContain("1234567890");
    expect(root.querySelector('[data-testid="remote-entry-pin-value"]')!.textContent).toContain("Entry PIN");
    expect(changed).toHaveBeenCalled();
    (root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-written"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-written"]'))!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-entry-pin-shown"]')).toBeNull();
    });
    expect(changed.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("shows on with New entry PIN and turns it off", async () => {
    const { fixture, root, transport, changed } = build(true);
    expect(root.querySelector('[data-testid="remote-entry-pin-state"]')!.textContent).toContain("entry PIN is on");
    expect(root.querySelector('[data-testid="remote-entry-pin-enable"]')!.textContent).toContain("New entry PIN");
    expect(root.querySelector('[data-testid="remote-entry-pin-disable"]')).not.toBeNull();
    transport.setPin.mockResolvedValueOnce({});
    (root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-disable"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-disable"]'))!.click();
    await vi.waitFor(() => expect(transport.setPin).toHaveBeenCalledWith(false));
    expect(changed).toHaveBeenCalled();
    (root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-enable"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-entry-pin-enable"]'))!.click();
    await vi.waitFor(() => expect(transport.setPin).toHaveBeenLastCalledWith(true));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-entry-pin-value"]')!.textContent).toContain("1234567890");
    });
  });
});
