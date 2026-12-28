/**
 * @module harness-remote/ui/components/settings.spec
 * @summary One row for each field, shown by way and access.
 */
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REMOTE_TRANSPORT } from "../../transport/remote.transport";
import { DcfHarnessRemoteSettingsComponent } from "./settings.component";

afterEach(() => document.body.replaceChildren());

async function draw(state: Record<string, unknown>) {
  const answer = { status: "off", way: "tailscale", access: "full", device: false, devices: [], requests: [], ...state };
  const transport = {
    state: vi.fn().mockResolvedValue(answer),
    settings: vi.fn().mockResolvedValue({ way: "tailscale", tunnel: "quick", port: 3085, access: "full" }),
    start: vi.fn().mockResolvedValue(answer),
  };
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteSettingsComponent],
    providers: [provideTranslateService(), { provide: REMOTE_TRANSPORT, useValue: transport }],
  });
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
});
