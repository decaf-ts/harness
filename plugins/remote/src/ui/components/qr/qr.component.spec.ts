/**
 * @module harness-remote/ui/components/qr.spec
 * @summary The QR code control draws a square fluid code, copies its link, hides it and leaves at zero or when state ends it.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { BarcodeTypes, renderBarcodeSvg } from "@decaf-ts/for-angular/barcode";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessRemoteQrComponent, REMOTE_QR_OPTIONS } from "./qr.component";
import { REMOTE_TRANSPORT, type RemoteActionRunner } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const LINK = "https://box.tail1234.ts.net/sign-in#code=abc";

function build(
  status: "on" | "off" = "on",
  qrExpiresAt: number | null = null,
  expiresAt = Date.now() + 120_000,
  runner?: RemoteActionRunner
) {
  const transport = {
    showQr: vi.fn().mockResolvedValue({ link: LINK, expiresAt }),
    cancelQr: vi.fn().mockResolvedValue({ status: "on", qrExpiresAt: null }),
  };
  const actionRunner = vi.fn<RemoteActionRunner>(runner ?? (async (action) => action()));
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
  fixture.componentRef.setInput("run", actionRunner);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const button = (id: string) =>
    (root.querySelector<HTMLElement>(`[data-testid="${id}"] button`) ?? root.querySelector<HTMLElement>(`[data-testid="${id}"]`))!;
  return { fixture, root, transport, runner: actionRunner, button };
}

describe("DcfHarnessRemoteQrComponent", () => {
  it("shows the button only while remote control is on", () => {
    const off = build("off");
    expect(off.root.querySelector('[data-testid="remote-show-qr"]')).toBeNull();
    const on = build("on");
    expect(on.root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull();
  });

  it("shows the drawing with the time left, copies the link and hides it, asking nothing more", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { fixture, root, transport, runner, button } = build("on");
    button("remote-show-qr").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    expect(transport.showQr).toHaveBeenCalledTimes(1);
    expect(runner).toHaveBeenCalled();
    const drawing = root.querySelector('[data-testid="remote-qr-drawing"] [role="img"]');
    expect(drawing).not.toBeNull();
    expect(drawing!.getAttribute("aria-label")).toBe("QR code to enter this computer");
    const box = root.querySelector<HTMLElement>('[data-testid="remote-qr-drawing"]')!;
    expect(box.className).toContain("max-w-[15rem]");
    expect(box.className).toContain("[&_svg]:w-full");
    expect(box.className).not.toContain("bg-white");
    expect(root.querySelector('[data-testid="remote-qr-time"]')!.textContent).toContain("120 s left");
    button("remote-qr-copy").click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(LINK));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-copied"]')).not.toBeNull();
    });
    button("remote-qr-hide").click();
    await vi.waitFor(() => expect(transport.cancelQr).toHaveBeenCalled());
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
      expect(root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull();
    });
    expect(transport.showQr).toHaveBeenCalledTimes(1);
  });

  it("keeps the address row and the Show button row at the right, only the QR block centred", () => {
    const { fixture, root } = build("on");
    fixture.componentRef.setInput("state", {
      status: "on",
      address: "https://box.tail1234.ts.net",
      qrExpiresAt: null,
      pin: false,
      pinTurnedOff: false,
      install: null,
    });
    fixture.componentRef.setInput("quick", true);
    fixture.detectChanges();
    const address = root.querySelector<HTMLElement>('[data-testid="remote-address"]')!;
    expect(address).not.toBeNull();
    expect(address.className).toContain("break-words");
    expect(address.className).not.toContain("text-center");
    const copy = root.querySelector<HTMLElement>('[data-testid="remote-copy-address"]')!.parentElement!;
    expect(copy.className).toContain("justify-end");
    expect(copy.className).not.toContain("justify-center");
    const row = root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]')!.parentElement!;
    expect(row.className).toContain("justify-end");
    expect(row.className).not.toContain("justify-center");
  });

  it("draws a square QR with only its quiet zone", async () => {
    const svg = await renderBarcodeSvg(LINK, { bcid: BarcodeTypes.qrcode, options: REMOTE_QR_OPTIONS });
    const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1]?.trim().split(/\s+/).map(Number) ?? [];
    expect(viewBox).toHaveLength(4);
    expect(viewBox).toEqual([0, 0, viewBox[2], viewBox[2]]);
    expect(svg).not.toContain("<text");
    expect(svg).toContain('fill="#ffffff"');
  });

  it("asks the PIN the page gives when the server refuses without it, then shows the code", async () => {
    const expiresAt = Date.now() + 120_000;
    const asked: Array<unknown[]> = [];
    const runner: RemoteActionRunner = async (action) => {
      asked.push([]);
      try {
        await action();
      } catch (error) {
        if ((error as { status?: number })?.status !== 401) throw error;
        await action("4821");
      }
    };
    const { fixture, root, transport, button } = build("on", null, expiresAt, runner);
    transport.showQr
      .mockRejectedValueOnce({ status: 401, message: "The entry PIN is required" })
      .mockResolvedValueOnce({ link: LINK, expiresAt });
    button("remote-show-qr").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    expect(transport.showQr).toHaveBeenCalledTimes(2);
    expect(transport.showQr.mock.calls[0]).toEqual([]);
    expect(transport.showQr.mock.calls[1]).toEqual(["4821"]);
    expect(asked).toHaveLength(1);
  });

  it("leaves when qrExpiresAt of the state becomes null", async () => {
    const { fixture, root, button } = build("on", Date.now() + 120_000);
    button("remote-show-qr").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    fixture.componentRef.setInput("state", { status: "on", qrExpiresAt: null, pin: false, pinTurnedOff: false, install: null });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
  });

  it("leaves when the time runs out", async () => {
    const { fixture, root, button } = build("on", null, Date.now() + 50);
    button("remote-show-qr").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
    }, 3000);
  });

  it("drops a late answer when remote control ends while the code is asked", async () => {
    let resolve!: (value: { link: string; expiresAt: number }) => void;
    const pending = new Promise<{ link: string; expiresAt: number }>((done) => {
      resolve = done;
    });
    const { fixture, root, transport, button } = build("on");
    transport.showQr.mockReturnValueOnce(pending);
    button("remote-show-qr").click();
    fixture.componentRef.setInput("state", { status: "off", qrExpiresAt: null, pin: false, pinTurnedOff: false, install: null });
    fixture.detectChanges();
    resolve({ link: LINK, expiresAt: Date.now() + 120_000 });
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
  });

  it("cancels the code when the page is left while the answer is still in flight", async () => {
    let resolve!: (value: { link: string; expiresAt: number }) => void;
    const pending = new Promise<{ link: string; expiresAt: number }>((done) => {
      resolve = done;
    });
    const { fixture, transport, button } = build("on");
    transport.showQr.mockReturnValueOnce(pending);
    button("remote-show-qr").click();
    expect(transport.showQr).toHaveBeenCalledTimes(1);
    fixture.destroy();
    resolve({ link: LINK, expiresAt: Date.now() + 120_000 });
    await Promise.resolve();
    await Promise.resolve();
    await vi.waitFor(() => expect(transport.cancelQr).toHaveBeenCalled());
  });

  it("ends the code in the server when the page is left", async () => {
    const { fixture, root, transport, button } = build("on");
    button("remote-show-qr").click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    fixture.destroy();
    expect(transport.cancelQr).toHaveBeenCalled();
  });
});
