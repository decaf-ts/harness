/**
 * @module harness-remote/ui/components/qr.spec
 * @summary The QR code control draws once, copies its link, cancels and leaves at zero or when state ends it.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessRemoteQrComponent } from "./qr.component";
import { REMOTE_TRANSPORT, type RemoteActionRunner } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function build(status: "on" | "off" = "on", qrExpiresAt: number | null = null, expiresAt = Date.now() + 120_000) {
  const transport = {
    showQr: vi.fn().mockResolvedValue({ link: "https://box.tail1234.ts.net/sign-in#code=abc", expiresAt }),
    cancelQr: vi.fn().mockResolvedValue({ status: "on", qrExpiresAt: null }),
  };
  const runner = vi.fn<RemoteActionRunner>(async (action) => action());
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteQrComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: REMOTE_TRANSPORT, useValue: transport },
    ],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteQrComponent);
  fixture.componentRef.setInput("state", { status, qrExpiresAt, pin: false, pinTurnedOff: false, install: null });
  fixture.componentRef.setInput("run", runner);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, transport, runner };
}

describe("DcfHarnessRemoteQrComponent", () => {
  it("shows the button only while remote control is on", () => {
    const off = build("off");
    expect(off.root.querySelector('[data-testid="remote-show-qr"]')).toBeNull();
    const on = build("on");
    expect(on.root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull();
  });

  it("shows the drawing with the time left, copies the link and cancels", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { fixture, root, transport, runner } = build("on");
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    expect(transport.showQr).toHaveBeenCalled();
    expect(runner).toHaveBeenCalled();
    const drawing = root.querySelector('[data-testid="remote-qr-drawing"] [role="img"]');
    expect(drawing).not.toBeNull();
    expect(drawing!.getAttribute("aria-label")).toBe("QR code to enter this computer");
    expect(root.querySelector('[data-testid="remote-qr-time"]')!.textContent).toContain("120 s left");
    (root.querySelector<HTMLElement>('[data-testid="remote-qr-copy"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-qr-copy"]'))!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("https://box.tail1234.ts.net/sign-in#code=abc"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-copied"]')).not.toBeNull();
    });
    (root.querySelector<HTMLElement>('[data-testid="remote-qr-cancel"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-qr-cancel"]'))!.click();
    await vi.waitFor(() => expect(transport.cancelQr).toHaveBeenCalled());
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
    });
  });

  it("leaves when qrExpiresAt of the state becomes null", async () => {
    const { fixture, root } = build("on", Date.now() + 120_000);
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button'))!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    fixture.componentRef.setInput("state", { status: "on", qrExpiresAt: null, pin: false, pinTurnedOff: false, install: null });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
  });

  it("leaves when the time runs out", async () => {
    const { fixture, root } = build("on", null, Date.now() + 50);
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button'))!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
    }, 3000);
  });
});
