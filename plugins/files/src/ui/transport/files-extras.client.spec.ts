import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";

import { WORKSPACE_FILES_EXTRAS } from "./files-extras.transport";

const BASE = "http://harness.test";

describe("DcfHarnessFilesExtrasService", () => {
  it("authenticates every extras route", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: HARNESS_UI_API_BASE, useValue: BASE },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => "secret-token" },
      ],
    });
    const extras = TestBed.inject(WORKSPACE_FILES_EXTRAS);
    const http = TestBed.inject(HttpTestingController);
    const cases: Array<[() => Promise<unknown>, string, string]> = [
      [() => extras.list(), "GET", "/files/extras"],
      [() => extras.install("pdf"), "POST", "/files/extras/pdf/install"],
      [() => extras.cancel("pdf"), "DELETE", "/files/extras/pdf/install"],
      [() => extras.remove("pdf"), "DELETE", "/files/extras/pdf"],
      [() => extras.file("pdf", "pdf.min.mjs"), "GET", "/files/extras/pdf/files/pdf.min.mjs"],
    ];
    for (const [call, method, url] of cases) {
      const answer = call();
      const request = http.expectOne(`${BASE}${url}`);
      expect(request.request.method).toBe(method);
      expect(request.request.headers.get("Authorization")).toBe("Bearer secret-token");
      request.flush(request.request.responseType === "blob" ? new Blob() : { extras: [] });
      await answer;
    }
    http.verify();
  });
});
