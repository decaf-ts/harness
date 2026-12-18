import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { HttpRequest, HttpResponse } from "@angular/common/http";
import { firstValueFrom, of } from "rxjs";
import { harnessApiBaseInterceptor } from "../../../src/frontend/src/app/services/harness-api-base.interceptor";

const harnessScope = globalThis as unknown as Record<string, unknown>;

function runInterceptor(url: string): Promise<string> {
  const request = new HttpRequest<unknown>("GET", url);
  const next = (forwarded: HttpRequest<unknown>) =>
    of(new HttpResponse({ status: 200, body: forwarded.url }));
  return firstValueFrom(harnessApiBaseInterceptor(request, next)).then(
    (response) => response.body as string,
  );
}

describe("harnessApiBaseInterceptor", () => {
  const original = harnessScope["HARNESS_API_BASE_URL"];

  afterEach(() => {
    if (original === undefined) delete harnessScope["HARNESS_API_BASE_URL"];
    else harnessScope["HARNESS_API_BASE_URL"] = original;
  });

  it("prefixes root-relative /files routes with the resolved harness API base", async () => {
    harnessScope["HARNESS_API_BASE_URL"] = "http://harness.example:9999";

    await expect(runInterceptor("/files/settings")).resolves.toBe(
      "http://harness.example:9999/files/settings",
    );
    await expect(runInterceptor("/files/search?sessionId=abc")).resolves.toBe(
      "http://harness.example:9999/files/search?sessionId=abc",
    );
    await expect(runInterceptor("/files")).resolves.toBe(
      "http://harness.example:9999/files",
    );
  });

  it("trims trailing slashes from the configured base", async () => {
    harnessScope["HARNESS_API_BASE_URL"] = "http://harness.example:9999///";

    await expect(runInterceptor("/files/settings")).resolves.toBe(
      "http://harness.example:9999/files/settings",
    );
  });

  it("leaves non-files requests untouched", async () => {
    harnessScope["HARNESS_API_BASE_URL"] = "http://harness.example:9999";

    await expect(runInterceptor("/sessions/abc")).resolves.toBe("/sessions/abc");
    await expect(runInterceptor("/settings")).resolves.toBe("/settings");
    await expect(runInterceptor("/filesx/settings")).resolves.toBe("/filesx/settings");
  });

  it("falls back to the default harness API base when unset", async () => {
    delete harnessScope["HARNESS_API_BASE_URL"];

    await expect(runInterceptor("/files/settings")).resolves.toBe(
      "http://127.0.0.1:3080/files/settings",
    );
  });
});
