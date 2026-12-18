// Message round-trip proof (real compiled harness + built Angular client).
//
// Proves from the UI that a typed message reaches the backend and the reply
// comes back rendered: the composer is filled, "Send" is clicked, the user
// bubble and the deterministic `Mock response: <prompt>` bubble appear.
//
// Collected evidence (attached to the report, and asserted where it matters):
//  - browser console errors and uncaught page errors
//  - failed network requests (a CORS block surfaces here as `net::ERR_FAILED`)
//  - every HTTP response with status >= 400
//  - the `POST /sessions/:id/messages` status observed on the wire
//
// Run: `npx playwright test -c tests/e2e/playwright.message-roundtrip.config.ts`

import { expect, test, type Page, type TestInfo } from "@playwright/test";

const API_PORT = Number(process.env.HARNESS_PROOF_API_PORT ?? 3098);
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const PROMPT = "prove que a mensagem chega ao servidor";

interface Collected {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  httpErrors: string[];
  messagePosts: number[];
}

function collect(page: Page): Collected {
  const collected: Collected = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    messagePosts: [],
  };
  page.on("console", (message) => {
    if (message.type() === "error") collected.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => collected.pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    const error = request.failure()?.errorText ?? "";
    // The live event streams are aborted by the client on teardown; an
    // `ERR_ABORTED` on a stream is the normal disconnect, not a blocked call.
    if (error.includes("net::ERR_ABORTED") && /\/(events|sse)\/|\/sse\//.test(request.url())) {
      return;
    }
    collected.failedRequests.push(
      `${request.method()} ${request.url()} — ${error}`
    );
  });
  page.on("response", (response) => {
    const request = response.request();
    const status = response.status();
    if (status >= 400) {
      collected.httpErrors.push(`${status} ${request.method()} ${response.url()}`);
    }
    if (
      request.method() === "POST" &&
      /\/sessions\/[^/]+\/messages$/.test(response.url())
    ) {
      collected.messagePosts.push(status);
    }
  });
  return collected;
}

/** Point the built client at the proof API before bootstrap. */
async function pointClientAtApi(page: Page): Promise<void> {
  await page.addInitScript((base: string) => {
    (globalThis as unknown as Record<string, unknown>)["HARNESS_API_BASE_URL"] = base;
  }, API_BASE);
}

async function createSession(title: string): Promise<string> {
  const response = await fetch(`${API_BASE}/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  });
  expect(response.status).toBeLessThan(300);
  const session = (await response.json()) as { sessionId?: string; id?: string };
  const id = session.sessionId ?? session.id;
  expect(id).toBeTruthy();
  return id as string;
}

async function attachEvidence(
  testInfo: TestInfo,
  collected: Collected
): Promise<void> {
  await testInfo.attach("browser-collected.json", {
    contentType: "application/json",
    body: Buffer.from(JSON.stringify(collected, null, 2)),
  });
}

test.describe("chat message round-trip", () => {
  test("a message typed in the composer reaches the API and the reply renders", async ({
    page,
  }, testInfo) => {
    const collected = collect(page);
    const sessionId = await createSession("message round-trip proof");

    await pointClientAtApi(page);
    await page.goto(`/chat/${sessionId}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".harness-shell", { timeout: 60_000 });

    const composer = page.getByRole("textbox", { name: /message/i });
    await expect(composer).toBeVisible();
    await composer.fill(PROMPT);
    await page.getByRole("button", { name: /^send/i }).click();

    // The user bubble renders from the durable log.
    await expect(page.getByText(PROMPT, { exact: false })).toBeVisible();
    // The assistant bubble proves the model reply came back and rendered.
    await expect(page.getByText(`Mock response: ${PROMPT}`)).toBeVisible();

    // The transport really hit the API with a success status...
    expect(collected.messagePosts.length).toBeGreaterThan(0);
    for (const status of collected.messagePosts) {
      expect(status).toBeLessThan(400);
    }
    // ...and no request was blocked (CORS, DNS, aborted) or answered with an error.
    expect(collected.failedRequests).toEqual([]);
    expect(collected.httpErrors).toEqual([]);
    expect(collected.pageErrors).toEqual([]);
    expect(collected.consoleErrors).toEqual([]);

    await attachEvidence(testInfo, collected);
    await testInfo.attach("transcript.png", {
      contentType: "image/png",
      body: await page.screenshot({ fullPage: true }),
    });
  });
});
