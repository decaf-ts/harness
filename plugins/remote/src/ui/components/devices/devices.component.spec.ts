/**
 * @module harness-remote/ui/components/devices.spec
 * @summary The admitted devices, or the empty state.
 */
import { TestBed } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REMOTE_TRANSPORT } from "../../transport/remote.transport";
import { DcfHarnessRemoteDevicesComponent } from "./devices.component";

afterEach(() => document.body.replaceChildren());

async function draw(state: Record<string, unknown>) {
  const answer = { status: "off", way: "tailscale", access: "full", device: false, devices: [], requests: [], ...state };
  const transport = {
    state: vi.fn().mockResolvedValue(answer),
    settings: vi.fn().mockResolvedValue({ way: "tailscale", tunnel: "quick", port: 3085, access: "full" }),
    start: vi.fn().mockResolvedValue(answer),
  };
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteDevicesComponent],
    providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) }), { provide: REMOTE_TRANSPORT, useValue: transport }],
  });
  const fixture = TestBed.createComponent(DcfHarnessRemoteDevicesComponent);
  const root: HTMLElement = fixture.nativeElement;
  const until = (check: () => void) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  return { root, transport, until };
}

describe("DcfHarnessRemoteDevicesComponent", () => {
  it("offers no Put everybody out without a device", async () => {
    const { root, until } = await draw({});
    await until(() => expect(root.querySelector("[data-testid=remote-empty]")).not.toBeNull());
    expect(root.querySelector("[data-testid=remote-put-out-all]")).toBeNull();
  });
});
