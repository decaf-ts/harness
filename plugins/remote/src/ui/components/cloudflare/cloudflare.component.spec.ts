/**
 * @module harness-remote/ui/components/cloudflare.spec
 * @summary The Cloudflare setup: token field, dashboard service URL and the download box.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import type { RemoteState } from "../../../shared/contracts";
import { DcfHarnessRemoteCloudflareComponent } from "./cloudflare.component";
import { REMOTE_TRANSPORT, type RemoteActionRunner } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function build(overrides: Partial<RemoteState> = {}, settings: Record<string, unknown> = {}) {
  const state: RemoteState = {
    status: "on",
    way: "cloudflare",
    tunnel: "named",
    address: "https://box.example.com",
    missing: null,
    reason: null,
    port: 3085,
    terminal: false,
    pin: false,
    pinTurnedOff: false,
    qrExpiresAt: null,
    tokenSaved: false,
    download: null,
    install: null,
    access: "limited",
    device: false,
    devices: [],
    requests: [],
    ...overrides,
  };
  const transport = {
    setTunnelToken: vi.fn().mockResolvedValue({ saved: true }),
    startCloudflared: vi.fn().mockResolvedValue(state),
    cancelCloudflared: vi.fn().mockResolvedValue(state),
  };
  const runner = vi.fn<RemoteActionRunner>(async (action) => action());
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteCloudflareComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) }), { provide: REMOTE_TRANSPORT, useValue: transport }],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteCloudflareComponent);
  fixture.componentRef.setInput("state", state);
  fixture.componentRef.setInput("settings", {
    way: "cloudflare",
    tunnel: "named",
    hostname: "box.example.com",
    port: 3085,
    ...settings,
  });
  fixture.componentRef.setInput("run", runner);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, transport, runner };
}

describe("DcfHarnessRemoteCloudflareComponent", () => {
  it("saves the token in a password field, clears it and shows saved", async () => {
    const { fixture, root, transport } = build();
    const input = root.querySelector<HTMLInputElement>('input[name="remote-tunnel-token"]')!;
    expect(input).not.toBeNull();
    expect(input.getAttribute("aria-label")).toBe("Tunnel token");
    expect(input.type).toBe("password");
    input.value = "tunnel-token-value";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector<HTMLElement>('[data-testid="remote-token-save"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-token-save"]'))!.click();
    await vi.waitFor(() => expect(transport.setTunnelToken).toHaveBeenCalledWith("tunnel-token-value"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector<HTMLInputElement>('input[name="remote-tunnel-token"]')!.value).toBe("");
      expect(root.querySelector('[data-testid="remote-token-saved"]')).not.toBeNull();
    });
  });

  it("shows the three dashboard steps and copies the service URL with 127.0.0.1", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { fixture, root } = build({ port: 3099 }, { port: 3099 });
    const text = root.textContent ?? "";
    expect(text).toContain("Open the Cloudflare dashboard");
    expect(root.querySelector('[data-testid="remote-service-url"]')!.textContent).toContain("http://127.0.0.1:3099");
    expect(text).not.toContain("localhost");
    (root.querySelector<HTMLElement>('[data-testid="remote-service-copy"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-service-copy"]'))!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("http://127.0.0.1:3099"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-service-copied"]')).not.toBeNull();
    });
  });

  it("S4 temporary address: no token or dashboard steps, title names it, download still shown", async () => {
    const download = {
      version: "2026.12.2",
      source: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-linux-amd64",
      bytes: 40_733_367,
      state: "absent" as const,
      progress: 0,
    };
    const { root } = build({ tunnel: "quick", download }, { tunnel: "quick", hostname: "" });
    expect(root.querySelector('[data-testid="remote-token"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-service-url"]')).toBeNull();
    expect(root.textContent).toContain("temporary address");
    expect(root.querySelector('[data-testid="remote-download"]')).not.toBeNull();
  });

  it("shows the download box, starts, shows progress, cancels and names the failure code", async () => {
    const download = {
      version: "2026.12.2",
      source: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-linux-amd64",
      bytes: 40_733_367,
      state: "absent" as const,
      progress: 0,
    };
    const { fixture, root, transport } = build({ download });
    expect(root.querySelector('[data-testid="remote-download-version"]')!.textContent).toContain("2026.12.2");
    expect(root.querySelector('[data-testid="remote-download-source"]')!.textContent).toContain("cloudflared-linux-amd64");
    expect(root.querySelector('[data-testid="remote-download-size"]')!.textContent).toContain("MB");
    for (const testId of ["remote-download-version", "remote-download-source", "remote-download-size"]) {
      const line = root.querySelector(`[data-testid="${testId}"]`)!.textContent ?? "";
      expect(line, testId).not.toContain("{");
      expect(line, testId).not.toContain("}");
    }
    (root.querySelector<HTMLElement>('[data-testid="remote-download-start"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-download-start"]'))!.click();
    await vi.waitFor(() => expect(transport.startCloudflared).toHaveBeenCalledWith(true));

    fixture.componentRef.setInput("state", {
      way: "cloudflare",
      port: 3085,
      tokenSaved: false,
      download: { ...download, state: "downloading", progress: 0.5 },
    } as RemoteState);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-download-progress"]')!.textContent).toContain("50%");
    expect(root.querySelector('[data-testid="remote-download-progress"]')!.textContent).not.toContain("{");
    (root.querySelector<HTMLElement>('[data-testid="remote-download-cancel"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-download-cancel"]'))!.click();
    await vi.waitFor(() => expect(transport.cancelCloudflared).toHaveBeenCalled());

    fixture.componentRef.setInput("state", {
      way: "cloudflare",
      port: 3085,
      tokenSaved: false,
      download: { ...download, state: "failed", progress: 0, code: "network" },
    } as RemoteState);
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-download-error"]')!.textContent).toContain("network could not be reached");
  });
});
