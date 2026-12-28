/**
 * @module app/guards/onboarding.guard.spec
 * @description C52: when the guard of Home opens the onboarding window.
 */
import { EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, type UrlTree } from "@angular/router";
import { HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService, ONBOARDING_STEP_SLOT, registerOnboardingStep } from "@decaf-ts/harness-core/ui/shell";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onboardingGuard } from "./onboarding.guard";

interface Case {
  readonly name: string;
  readonly onboarding: string;
  readonly generalRead?: boolean;
  readonly providers?: () => Promise<unknown[]>;
  readonly required?: boolean;
  readonly asksProviders?: boolean;
  readonly generalReady?: Promise<void>;
  readonly noticesReady?: Promise<void>;
  readonly opens: boolean;
}

const CASES: readonly Case[] = [
  { name: "empty and no provider opens the window", onboarding: "", providers: async () => [], opens: true, asksProviders: true },
  {
    name: "empty and a provider listed opens Home",
    onboarding: "",
    providers: async () => [{ id: "provider", models: ["model"] }],
    opens: false,
    asksProviders: true,
  },
  { name: "done with no provider opens Home and asks for no provider", onboarding: "done", opens: false, asksProviders: false },
  { name: "settings unreadable opens Home", onboarding: "", generalRead: false, providers: async () => [], opens: false },
  {
    name: "providers unreadable opens Home",
    onboarding: "",
    providers: async () => Promise.reject(new Error("offline")),
    opens: false,
  },
  {
    name: "no required step on opens Home",
    onboarding: "",
    providers: async () => [],
    required: false,
    opens: false,
    asksProviders: false,
  },
  {
    name: "a stored step opens the window with a provider listed too",
    onboarding: "core.onboarding",
    providers: async () => [{ id: "provider", models: ["model"] }],
    opens: true,
    asksProviders: false,
  },
];

describe("onboardingGuard", () => {
  const disposers: Array<() => void> = [];

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
    TestBed.resetTestingModule();
  });

  async function enter(entry: Case): Promise<true | UrlTree> {
    const aiProviders = vi.fn(entry.providers ?? (async () => []));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: HarnessPreferencesService,
          useValue: {
            loaded: Promise.resolve(),
            generalReady: entry.generalReady ?? Promise.resolve(),
            generalLoaded: signal(entry.generalRead ?? true),
            general: signal({ onboarding: entry.onboarding }),
          },
        },
        { provide: DcfHarnessNoticesService, useValue: { ready: entry.noticesReady ?? Promise.resolve() } },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders } },
      ],
    });
    disposers.push(
      registerOnboardingStep({
        panel: {
          kind: "panel",
          id: "providers.onboarding",
          slot: ONBOARDING_STEP_SLOT,
          title: "test.title",
          description: "",
          order: 10,
          ...(entry.required === false ? {} : { props: { required: true } }),
        },
        injector: TestBed.inject(EnvironmentInjector),
        siblings: [],
      })
    );
    const result = await TestBed.runInInjectionContext(() =>
      onboardingGuard({} as never, {} as never)
    );
    if (entry.asksProviders === true) expect(aiProviders).toHaveBeenCalledTimes(1);
    if (entry.asksProviders === false) expect(aiProviders).not.toHaveBeenCalled();
    return result as true | UrlTree;
  }

  it.each(CASES)("C52 when the window opens: $name", async (entry) => {
    const result = await enter(entry);
    if (entry.opens) {
      expect(result).not.toBe(true);
      expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/onboarding");
    } else {
      expect(result).toBe(true);
    }
  });

  it("C52 done goes Home as soon as the general settings answer, without waiting for plugins or providers", async () => {
    const never = new Promise<void>(() => undefined);
    const result = await enter({
      name: "done waits for nothing else",
      onboarding: "done",
      noticesReady: never,
      providers: async () => [],
      opens: false,
      asksProviders: false,
    });
    expect(result).toBe(true);
  });

  it("C52 empty goes Home after the time limit when the general settings never answer", async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<void>(() => undefined);
      const aiProviders = vi.fn(async () => []);
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          {
            provide: HarnessPreferencesService,
            useValue: {
              loaded: never,
              generalReady: never,
              generalLoaded: signal(true),
              general: signal({ onboarding: "" }),
            },
          },
          { provide: DcfHarnessNoticesService, useValue: { ready: Promise.resolve() } },
          { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders } },
        ],
      });
      disposers.push(
        registerOnboardingStep({
          panel: {
            kind: "panel",
            id: "providers.onboarding",
            slot: ONBOARDING_STEP_SLOT,
            title: "test.title",
            description: "",
            order: 10,
            props: { required: true },
          },
          injector: TestBed.inject(EnvironmentInjector),
          siblings: [],
        })
      );
      const pending = TestBed.runInInjectionContext(() =>
        onboardingGuard({} as never, {} as never)
      );
      await vi.advanceTimersByTimeAsync(3100);
      await expect(pending).resolves.toBe(true);
      expect(aiProviders).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
