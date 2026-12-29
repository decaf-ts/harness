/**
 * @module harness-remote/ui/components/settings.spec
 * @summary One row for each field, shown by way and access.
 */
import { TestBed } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { REMOTE_TRANSPORT } from "../../transport/remote.transport";
import { DcfHarnessRemoteSettingsComponent } from "./settings.component";

afterEach(() => document.body.replaceChildren());

async function draw(state: Record<string, unknown>, settings: Record<string, unknown> = {}) {
  const answer = { status: "off", way: "tailscale", access: "full", device: false, devices: [], requests: [], ...state };
  const saved = { way: "tailscale", tunnel: "quick", port: 3085, access: "full", ...settings };
  const transport = {
    state: vi.fn().mockResolvedValue(answer),
    settings: vi.fn().mockResolvedValue(saved),
    start: vi.fn().mockResolvedValue(answer),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteSettingsComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: REMOTE_TRANSPORT, useValue: transport },
    ],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteSettingsComponent);
  const root: HTMLElement = fixture.nativeElement;
  const until = (check: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  return { root, transport, until };
}

describe("DcfHarnessRemoteSettingsComponent", () => {
  it("shows no tunnel under Tailscale and no terminal switch under full access", async () => {
    const { root, until } = await draw({});
    await until(() => expect(root.querySelector("[data-testid=remote-setting-port]")).not.toBeNull());
    expect(root.querySelector("[data-testid=remote-setting-tunnel]")).toBeNull();
    expect(root.querySelector("[data-testid=remote-setting-terminal]")).toBeNull();
  });

  it("shows short option labels and keeps each explanation as the help of its row", async () => {
    const named = await draw({ way: "cloudflare", tunnel: "named" }, { way: "cloudflare", tunnel: "named", access: "limited" });
    await named.until(() => expect(named.root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull());
    const access = named.root.querySelector('[data-testid="remote-setting-access"]')!;
    expect(access.textContent).toContain("Limited access");
    expect(access.textContent).not.toContain("restricted list");
    expect(named.root.querySelector('[data-testid="remote-access-help"]')!.textContent).toContain("restricted list");
    const tunnel = named.root.querySelector('[data-testid="remote-setting-tunnel"]')!;
    expect(tunnel.textContent).toContain("My domain");
    expect(tunnel.textContent).not.toContain("(no account)");
    expect(named.root.querySelector('[data-testid="remote-tunnel-help"]')!.textContent).toContain("Your own domain");

    const quick = await draw({ way: "cloudflare", tunnel: "quick" }, { way: "cloudflare", tunnel: "quick" });
    await quick.until(() => expect(quick.root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull());
    expect(quick.root.querySelector('[data-testid="remote-setting-tunnel"]')!.textContent).toContain("Temporary address");
    expect(quick.root.querySelector('[data-testid="remote-setting-tunnel"]')!.textContent).not.toContain("no account");
    expect(quick.root.querySelector('[data-testid="remote-tunnel-help"]')!.textContent).toContain("No account");
  });

  it("names each select, field and switch for a screen reader", async () => {
    const named = await draw({ way: "cloudflare", tunnel: "named" }, { way: "cloudflare", tunnel: "named", access: "limited" });
    await named.until(() => expect(named.root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull());
    expect(named.root.querySelector('[data-testid="remote-setting-access"] [role="combobox"]')!.getAttribute("aria-label")).toBe("Device access");
    expect(named.root.querySelector('[data-testid="remote-setting-way"] [role="combobox"]')!.getAttribute("aria-label")).toBe("Way");
    expect(named.root.querySelector('[data-testid="remote-setting-tunnel"] [role="combobox"]')!.getAttribute("aria-label")).toBe("Tunnel");
    expect(named.root.querySelector('[data-testid="remote-setting-hostname"] input')!.getAttribute("aria-label")).toBe("Domain");
    expect(named.root.querySelector('[data-testid="remote-setting-port"] input')!.getAttribute("aria-label")).toBe("Port");
    expect(named.root.querySelector('[data-testid="remote-setting-restore"] input')!.getAttribute("aria-label")).toBe("Open again when the server starts");
    expect(named.root.querySelector('[data-testid="remote-setting-terminal"] input')!.getAttribute("aria-label")).toBe("Terminal on devices");
  });
});
