// SAA-3214: the reference plugin (`plugins/dummy`) against a REAL running harness backend, no mocking.
//
// Run via `playwright.dummy-plugin.config.ts`, which boots `harness-dummy-server.mjs`. No browser: the
// application does not have the screens of the plugin (`decaf.plugin.reference`); its Angular specs,
// beside their source in `plugins/dummy/src/ui`, cover them.

import { test, expect } from "@playwright/test";

const API_BASE = `http://127.0.0.1:${
  process.env.HARNESS_DUMMY_API_PORT ?? process.env.HARNESS_REAL_PORT ?? 3191
}`;
const EXPECTED = "DUMMY PLUGIN OK";

test("GET /dummy/ping returns the exact plain-text reply", async ({ request }) => {
  const response = await request.get(`${API_BASE}/dummy/ping`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"] ?? "").toContain("text/plain");
  expect(await response.text()).toBe(EXPECTED);
});

test("the route is gone while the plugin is off", async ({ request }) => {
  const plugin = `${API_BASE}/plugins/${encodeURIComponent("@decaf-ts/harness-dummy")}`;
  expect((await request.post(`${plugin}/disable`)).ok()).toBe(true);
  try {
    expect((await request.get(`${API_BASE}/dummy/ping`)).status()).toBe(404);
  } finally {
    await request.post(`${plugin}/enable`);
  }
});
