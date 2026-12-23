import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { DUMMY_PING_REPLY } from "../../../shared/ping";
import { DcfHarnessDummyPingComponent } from "../../public-api";

afterEach(() => vi.unstubAllGlobals());

it("shows the answer of the server after a click, and says when there is none", async () => {
  const request = vi.fn().mockResolvedValue(new Response(DUMMY_PING_REPLY));
  vi.stubGlobal("fetch", request);
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(DcfHarnessDummyPingComponent);
  fixture.componentRef.setInput("apiBaseUrl", "http://x");
  fixture.componentRef.setInput("apiToken", "t");
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const click = () => root.querySelector("button")!.click();
  const shows = (text: string) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[role="status"]')?.textContent?.trim()).toBe(text);
    });

  expect(root.querySelector("button")!.textContent?.trim()).toBe("dummy.ping.click");
  click();
  await shows(DUMMY_PING_REPLY);
  expect(request).toHaveBeenCalledExactlyOnceWith("http://x/dummy/ping", { headers: { Authorization: "Bearer t" } });

  request.mockResolvedValue(new Response("", { status: 404 }));
  click();
  await shows("dummy.ping.failed");
});
