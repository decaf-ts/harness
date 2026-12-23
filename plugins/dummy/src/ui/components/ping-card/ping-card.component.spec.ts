import { TestBed } from "@angular/core/testing";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { DcfHarnessDummyPingCardComponent } from "./ping-card.component";

afterEach(() => vi.unstubAllGlobals());

it("draws the ping as one row of a card, on the address and token of the application", async () => {
  const request = vi.fn().mockResolvedValue(new Response("HI\nHI"));
  vi.stubGlobal("fetch", request);
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => "t" },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessDummyPingCardComponent);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector('[data-testid="settings-card-title"]')!.textContent!.trim()).toBe("dummy.card.title");
  root.querySelector<HTMLElement>('[data-testid="settings-item"] ngx-decaf-harness-dummy-ping button')!.click();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')!.textContent!.trim()).toBe("HI\nHI");
  });
  expect(request).toHaveBeenCalledExactlyOnceWith("http://x/dummy/ping", { headers: { Authorization: "Bearer t" } });
});
