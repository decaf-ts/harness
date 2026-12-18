/**
 * Regression tests for DECAF-895 (G15 / SAA-3830) — `/terminal` interactions
 * undefined payload.
 *
 * The terminal REST surface could return a body that is not an array (notably
 * `undefined` when the transport produced no body). The client used to forward
 * that value straight into the page signal, where `.filter`/`.some` then threw
 * a `TypeError` and blanked the surface.
 *
 * These tests pin the two guards:
 *  - `HarnessApiClient.terminalInteractions()` resolves `[]` for a non-array
 *    transport body instead of the raw value.
 *  - `TerminalPage.loadInteractions()` normalizes a non-array response to `[]`
 *    before writing the signal, so the page stays `ready` and never throws.
 *
 * Both classes use `inject(...)`, so each case runs in a plain Angular injector
 * with a fake transport — no TestBed, no template compilation, no DOM.
 */
import "@angular/compiler";
import "reflect-metadata";
import { HttpClient } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { of } from "rxjs";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../../src/client/app/services/harness-approval-access.service";
import { TerminalPage } from "../../../../src/client/app/pages/terminal/terminal.page";

// The page pulls Angular components through the built `@decaf-ts/for-angular`
// entry points; they are irrelevant to this pure guard and loading their
// browser bundles in Node is both slow and unnecessary.
jest.mock("@decaf-ts/for-angular", () => ({ DecafTranslatePipe: class {} }));
jest.mock("@decaf-ts/for-angular/terminal", () => ({
  TerminalSurfaceComponent: class {},
}));
jest.mock("@decaf-ts/for-angular/agent", () => ({
  AgentTranslateFallbackPipe: class {},
}));

function createApi(body: unknown): {
  client: HarnessApiClient;
  get: jest.Mock;
} {
  const get = jest.fn(() => of(body));
  const http = { get };
  const injector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  const client = runInInjectionContext(injector, () => new HarnessApiClient());
  return { client, get };
}

function createPage(terminalInteractions: jest.Mock): TerminalPage {
  const route = { paramMap: { subscribe: () => ({ unsubscribe: () => {} }) } };
  const api = { terminalInteractions, startEventStream: jest.fn() };
  const approvalAccess = {
    ready: () => false,
    actionCredential: () => undefined,
    consume: () => undefined,
    invalidate: () => undefined,
  };
  const injector = Injector.create({
    providers: [
      { provide: ActivatedRoute, useValue: route },
      { provide: Router, useValue: {} },
      { provide: HarnessApiClient, useValue: api },
      { provide: HarnessApprovalAccessService, useValue: approvalAccess },
    ],
  });
  return runInInjectionContext(injector, () => new TerminalPage());
}

describe("HarnessApiClient.terminalInteractions", () => {
  it("resolves [] when the transport body is undefined", async () => {
    const { client, get } = createApi(undefined);

    await expect(client.terminalInteractions("session-1")).resolves.toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("resolves [] when the transport body is a non-array object", async () => {
    const { client } = createApi({ error: "no interactions" });

    await expect(client.terminalInteractions()).resolves.toEqual([]);
  });

  it("passes a real array through unchanged", async () => {
    const body = [{ id: "i-1", status: "pending" }];
    const { client } = createApi(body);

    await expect(client.terminalInteractions("session-1")).resolves.toBe(body);
  });
});

describe("TerminalPage.loadInteractions", () => {
  async function load(
    terminalInteractions: jest.Mock,
    sessionId = "session-1",
  ): Promise<TerminalPage> {
    const page = createPage(terminalInteractions);
    page.sessionId.set(sessionId);
    await (page as unknown as {
      loadInteractions(id: string): Promise<void>;
    }).loadInteractions(sessionId);
    return page;
  }

  it("leaves interactions() as [] without throwing for an undefined payload", async () => {
    const terminalInteractions = jest.fn().mockResolvedValue(undefined);

    const page = await load(terminalInteractions);

    expect(page.interactions()).toEqual([]);
    expect(page.status()).toBe("ready");
  });

  it("leaves interactions() as [] without throwing for a non-array payload", async () => {
    const terminalInteractions = jest.fn().mockResolvedValue({ not: "an array" });

    const page = await load(terminalInteractions);

    expect(page.interactions()).toEqual([]);
    expect(page.status()).toBe("ready");
  });

  it("stores a real array and selects its first pending interaction", async () => {
    const body = [
      { id: "i-1", status: "pending" },
      { id: "i-2", status: "pending" },
    ];
    const terminalInteractions = jest.fn().mockResolvedValue(body);

    const page = await load(terminalInteractions);

    expect(page.interactions()).toBe(body);
    expect(page.activeId()).toBe("i-1");
    expect(page.status()).toBe("ready");
  });
});
