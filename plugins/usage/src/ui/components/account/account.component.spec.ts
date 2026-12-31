import { TestBed } from "@angular/core/testing";
import { TranslateParser, TranslateService, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, expect, it, vi } from "vitest";
import { USAGE_ACCOUNT_TRANSPORT } from "../../transport/account.client";
import en from "../../i18n/en.json";
import pt from "../../i18n/pt.json";
import { DcfHarnessUsageAccountComponent } from "./account.component";

afterEach(() => vi.unstubAllGlobals());

async function mount(answer: object, status = 200) {
  const fetch = vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => answer });
  vi.stubGlobal("fetch", fetch);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  const fixture = TestBed.createComponent(DcfHarnessUsageAccountComponent);
  fixture.componentRef.setInput("apiBaseUrl", "http://x");
  fixture.componentRef.setInput("provider", "my vendor");
  for (let turn = 0; turn < 3; turn++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
  return { fetch, root: fixture.nativeElement as HTMLElement, text: (fixture.nativeElement as HTMLElement).textContent!.trim() };
}

const base = { id: "p", label: "P", kind: "key", alert: "normal", stale: false };

it("C33 account of the provider", async () => {
  const full = await mount({
    ...base,
    status: "ok",
    plan: "Pro",
    balance: { remaining: 12.5, currency: "USD" },
    windows: [
      { kind: "5h", usedPercent: 40, remainingPercent: 60, resetsAt: "2026-01-02T03:00:00Z" },
      { kind: "week", model: "a very long model name that should be cut", usedPercent: 10, remainingPercent: 90, resetsAt: null },
    ],
  });
  expect(full.fetch.mock.calls[0]![0]).toBe("http://x/usage/accounts/my%20vendor");
  for (const part of ["Pro", "$12.50", "5h", "account.window.week", "account.left", "account.resets"]) expect(full.text).toContain(part);
  const week = [...full.root.querySelectorAll("span")].find((span) => span.textContent!.includes("account.window.week"))!;
  expect(week.className).toContain("truncate");
  expect(week.nextElementSibling!.className).toContain("shrink-0");
  expect(full.text).not.toContain("account.readAt");
  expect((await mount({ ...base, status: "timeout", stale: true, fetchedAt: 1_700_000_000_000 })).text).toContain("account.readAt");
  for (const status of ["unauthorized", "rate-limited", "timeout", "blocked", "unreadable", "unavailable"]) {
    expect((await mount({ ...base, status })).text).toContain(`account.status.${status}`);
  }
  expect((await mount({ ...base, status: "unsupported" })).text).toBe("");
  expect((await mount({}, 404)).text).toBe("");
});


it("uses a provided account transport even when the address inputs are set", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...base, status: "ok", plan: "Provided" }) });
  vi.stubGlobal("fetch", fetch);
  const transport = {
    account: vi.fn(async () => ({ ...base, status: "ok", plan: "Provided" })),
    accounts: vi.fn(async () => []),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), { provide: USAGE_ACCOUNT_TRANSPORT, useValue: transport }],
  });
  const fixture = TestBed.createComponent(DcfHarnessUsageAccountComponent);
  fixture.componentRef.setInput("apiBaseUrl", "http://x");
  fixture.componentRef.setInput("provider", "my vendor");
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(transport.account).toHaveBeenCalledWith("my vendor");
    expect((fixture.nativeElement as HTMLElement).textContent).toContain("Provided");
  });
  expect(fetch).not.toHaveBeenCalled();
});

it("[C52] names each window", async () => {
  const windows = [
    { kind: "5h", usedPercent: 30, remainingPercent: 70, resetsAt: null },
    { kind: "week", usedPercent: 30, remainingPercent: 70, resetsAt: null },
    { kind: "week", model: "gpt-6", usedPercent: 30, remainingPercent: 70, resetsAt: null },
    { kind: "30d", usedPercent: 30, remainingPercent: 70, resetsAt: null },
  ];
  for (const [lang, names] of [
    ["en", ["5 hours", "Week", "Week, gpt-6", "30d"]],
    ["pt", ["5 horas", "Semana", "Semana, gpt-6", "30d"]],
  ] as const) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...base, status: "ok", windows }) })
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } })],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setTranslation("pt", pt);
    translate.use(lang);
    const fixture = TestBed.createComponent(DcfHarnessUsageAccountComponent);
    fixture.componentRef.setInput("apiBaseUrl", "http://x");
    fixture.componentRef.setInput("provider", "codex-cli");
    for (let turn = 0; turn < 3; turn++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const shown = [...root.querySelectorAll("span")]
      .filter((span) => span.className.includes("truncate"))
      .map((span) => span.textContent!.trim());
    expect({ lang, shown }).toEqual({ lang, shown: names });
    fixture.destroy();
  }
});
