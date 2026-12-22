/**
 * @module harness-files/ui/components/harness-file-frame/harness-file-frame.component.spec
 * @description Coverage of the sandboxed document frame (C74).
 */
import { ElementRef, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessFileFrameComponent } from "./harness-file-frame.component";

describe("DcfHarnessFileFrameComponent", () => {
  const dark = signal(false);
  let fixture: ComponentFixture<DcfHarnessFileFrameComponent>;
  let frameWindow: { postMessage: ReturnType<typeof vi.fn> };
  let iframe: HTMLIFrameElement;
  const data = new Uint8Array([1, 2, 3]).buffer;
  let nonce = "";

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (id: string): HTMLElement | null => root().querySelector(`[data-testid="${id}"]`);
  const send = (payload: unknown, source: unknown = frameWindow): void => {
    window.dispatchEvent(new MessageEvent("message", { data: payload, source: source as Window }));
    fixture.detectChanges();
  };

  async function mount(
    inputs: Record<string, unknown> = {},
    translate: Partial<Record<string, unknown>> = {}
  ): Promise<void> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessFileFrameComponent],
      providers: [
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: Record<string, unknown>) =>
              params ? `${key} ${Object.values(params).join(" ")}` : key,
            get: (key: string) => of(key),
            getCurrentLang: () => "en",
            getFallbackLang: () => "en",
            onLangChange: of({ lang: "en" }),
            onTranslationChange: of({}),
            onDefaultLangChange: of({}),
            onFallbackLangChange: of({}),
            ...translate,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessFileFrameComponent);
    fixture.componentRef.setInput("viewer", "word");
    fixture.componentRef.setInput("files", [{ name: "docx-preview.min.js", source: "code" }]);
    fixture.componentRef.setInput("data", data);
    fixture.componentRef.setInput("filename", "a.docx");
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    document.body.appendChild(root());
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector("iframe")).not.toBeNull();
    });
    adopt();
  }

  /** Puts a fake window behind the frame on screen and reads the value its page holds. */
  function adopt(): void {
    fixture.detectChanges();
    iframe = root().querySelector("iframe")!;
    frameWindow = { postMessage: vi.fn() };
    Object.defineProperty(iframe, "contentWindow", { value: frameWindow, configurable: true });
    nonce = /var NONCE = "([^"]+)"/.exec(iframe.srcdoc)?.[1] ?? "";
  }

  const ready = (): void => send({ type: "dcf-document:ready", nonce });

  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    fixture?.destroy();
    root().remove();
    vi.useRealTimers();
  });

  it("C74 documents run in a frame without access to the page", async () => {
    await mount();
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.srcdoc).toContain("Content-Security-Policy");
    expect(nonce).toHaveLength(32);

    ready();
    expect(frameWindow.postMessage).toHaveBeenCalledTimes(1);
    const [message, target] = frameWindow.postMessage.mock.calls[0] as [Record<string, unknown>, string];
    expect(target).toBe("*");
    expect(message).toMatchObject({
      type: "dcf-document:init",
      viewer: "word",
      files: [{ name: "docx-preview.min.js", source: "code" }],
      filename: "a.docx",
    });
    expect(message["data"]).toBe(data);
    expect(message["labels"]).toMatchObject({
      htmlLeftOut: "harness.files.document.htmlLeftOut",
      pageFailed: "harness.files.document.pageFailed",
    });

    const foreign = { postMessage: vi.fn() };
    send({ type: "dcf-document:done", nonce }, foreign);
    send({ type: "dcf-document:done" });
    expect(find("workspace-files-document-loading")).not.toBeNull();
    send({ type: "dcf-document:done", nonce });
    expect(find("workspace-files-document-loading")).toBeNull();
  });

  it("shows the reason and the download when the frame fails or goes silent for 30 s", async () => {
    await mount();
    const download = vi.fn();
    fixture.componentInstance.downloadEvent.subscribe(download);
    ready();
    send({ type: "dcf-document:error", message: "broken zip", nonce });
    expect(find("workspace-files-document-failure")?.getAttribute("role")).toBe("alert");
    expect(find("workspace-files-document-failure")?.textContent).toContain("broken zip");
    (find("workspace-files-document-download")!.querySelector("button") as HTMLButtonElement).click();
    expect(download).toHaveBeenCalledTimes(1);

    fixture.destroy();
    vi.useFakeTimers();
    await mount();
    await vi.advanceTimersByTimeAsync(30000);
    fixture.detectChanges();
    expect(find("workspace-files-document-failure")?.textContent).toContain("harness.files.document.timeout");
  });

  it("draws the extra notice when a viewer is missing and the PDF controls", async () => {
    await mount({ viewer: "pdf" });
    const zoomOut = find("workspace-files-pdf-zoom-out")!.querySelector("button") as HTMLButtonElement;
    const zoomIn = find("workspace-files-pdf-zoom-in")!.querySelector("button") as HTMLButtonElement;
    expect(zoomOut.disabled).toBe(false);
    expect(find("workspace-files-pdf-zoom")?.textContent).toContain("100%");
    ready();
    zoomIn.click();
    fixture.detectChanges();
    expect(find("workspace-files-pdf-zoom")?.textContent).toContain("125%");
    expect(frameWindow.postMessage).toHaveBeenLastCalledWith({ type: "dcf-document:zoom", zoom: 125 }, "*");
    (find("workspace-files-pdf-fit")!.querySelector("button") as HTMLButtonElement).click();
    expect(frameWindow.postMessage).toHaveBeenLastCalledWith({ type: "dcf-document:fit" }, "*");
    const browser = vi.fn();
    fixture.componentInstance.browserViewerEvent.subscribe(browser);
    (find("workspace-files-pdf-browser")!.querySelector("button") as HTMLButtonElement).click();
    expect(browser).toHaveBeenCalledTimes(1);
  });

  it("waits for code and bytes, then gives every new document a new frame and limit", async () => {
    await mount({ viewer: "sheets" });
    fixture.componentRef.setInput("files", []);
    fixture.componentRef.setInput("data", null);
    fixture.detectChanges();
    expect(root().querySelector("iframe")).toBeNull();
    expect(find("workspace-files-document-loading")).not.toBeNull();

    fixture.componentRef.setInput("files", [{ name: "xlsx.full.min.js", source: "code" }]);
    fixture.componentRef.setInput("data", data);
    adopt();
    const first = iframe;
    expect(first.srcdoc).toContain("dcf-document:ready");
    ready();
    send({ type: "dcf-document:error", message: "broken", nonce });
    expect(root().querySelector("iframe")).toBeNull();

    vi.useFakeTimers();
    fixture.componentRef.setInput("data", new Uint8Array([4]).buffer);
    fixture.detectChanges();
    adopt();
    expect(iframe).not.toBe(first);
    expect(iframe.srcdoc).toContain("dcf-document:ready");
    expect(find("workspace-files-document-failure")).toBeNull();
    await vi.advanceTimersByTimeAsync(30000);
    fixture.detectChanges();
    expect(find("workspace-files-document-failure")?.textContent).toContain("harness.files.document.timeout");
  });

  it("gives the code once, and drops a frame that says ready or loads a second time", async () => {
    for (const again of ["ready", "stranger", "load"] as const) {
      await mount();
      if (again === "stranger") {
        send({ type: "dcf-document:ready" });
        expect(frameWindow.postMessage).not.toHaveBeenCalled();
      } else {
        ready();
        if (again === "ready") ready();
        else {
          iframe.dispatchEvent(new Event("load"));
          iframe.dispatchEvent(new Event("load"));
          fixture.detectChanges();
        }
        expect(frameWindow.postMessage).toHaveBeenCalledTimes(1);
      }
      expect(root().querySelector("iframe"), again).toBeNull();
      expect(find("workspace-files-document-failure")?.textContent, again).toContain("harness.files.document.navigated");
      fixture.destroy();
      root().remove();
    }
  });

  it("shows the address of a link and opens only http and https, on the click", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    await mount();
    ready();
    send({ type: "dcf-document:link", href: "javascript:alert(1)", nonce });
    expect(find("workspace-files-document-link")?.textContent).toContain("javascript:alert(1)");
    expect(find("workspace-files-document-link-open")).toBeNull();
    // The theme slots of the frame box and the link bar, and the name of the icon-only control.
    const { theme } = fixture.componentInstance;
    const bar = find("workspace-files-document-link")!;
    for (const [element, slot] of [
      [bar, theme.linkBar],
      [bar.querySelector("span")!, theme.linkAddress],
      [iframe.parentElement!, theme.frameHost],
      [iframe, theme.frame],
    ] as const) {
      for (const token of slot.split(" ")) expect(element.classList.contains(token), slot).toBe(true);
    }
    expect(find("workspace-files-document-link-close")!.querySelector("button")!.getAttribute("aria-label")).toBe(
      "harness.files.document.dismissLink"
    );
    send({ type: "dcf-document:link", href: "https://example.org/a", nonce });
    expect(open).not.toHaveBeenCalled();
    (find("workspace-files-document-link-open")!.querySelector("button") as HTMLButtonElement).click();
    expect(open).toHaveBeenCalledWith("https://example.org/a", "_blank", "noopener,noreferrer");
    open.mockRestore();
  });
});
