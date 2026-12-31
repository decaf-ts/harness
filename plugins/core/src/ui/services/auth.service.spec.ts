/**
 * @module harness-core/ui/services/auth.spec
 * @description C22 and C23: a refused answer redirects from the page already open, never
 * from the start address while the first navigation is still being guarded.
 */
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { of } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessUiApi } from "../api/harness-api.service";
import { DcfHarnessAuthService } from "./auth.service";

const REFUSED = {
  admitted: false,
  account: true,
  session: false,
  token: false,
  limited: false,
};

function routerStub(navigated: boolean, url: string) {
  return {
    navigated,
    url,
    createUrlTree: vi.fn((commands: unknown[], extras: unknown) => ({ commands, extras })),
    navigateByUrl: vi.fn(() => Promise.resolve(true)),
  };
}

function configure(router: ReturnType<typeof routerStub>): void {
  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: router },
      { provide: HarnessUiApi, useValue: { authSession: vi.fn(() => of(REFUSED)) } },
    ],
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
});

describe("DcfHarnessAuthService redirect [C22/C23]", () => {
  it("[C22/C23] a refused recheck during the first navigation leaves returnTo to the guard", async () => {
    const router = routerStub(false, "/");
    configure(router);
    const auth = TestBed.inject(DcfHarnessAuthService);

    await auth.recheck();

    expect(router.createUrlTree).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it("[C23] a refused recheck after navigation goes to login with the open address", async () => {
    const router = routerStub(true, "/projects?tab=1");
    configure(router);
    const auth = TestBed.inject(DcfHarnessAuthService);

    await auth.recheck();

    expect(router.createUrlTree).toHaveBeenCalledWith(["/login"], {
      queryParams: { returnTo: "/projects?tab=1" },
    });
    expect(router.navigateByUrl).toHaveBeenCalledWith(expect.anything(), { replaceUrl: true });
  });
});
