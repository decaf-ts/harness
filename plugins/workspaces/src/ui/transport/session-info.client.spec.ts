import { afterEach, expect, it, vi } from "vitest";
import { SessionInfoClient } from "./session-info.client";

afterEach(() => vi.unstubAllGlobals());

it("asks the routes of the conversation with the token, and rejects a refusal", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ stopped: true }) });
  vi.stubGlobal("fetch", fetch);
  const client = new SessionInfoClient("http://x", "t");
  await client.stopTask("s 1", "job/1");
  expect(fetch).toHaveBeenCalledWith("http://x/sessions/s%201/tasks/job%2F1/stop", {
    method: "POST",
    headers: { accept: "application/json", Authorization: "Bearer t" },
  });
  fetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
  await expect(client.tasks("s")).rejects.toThrow("404");
});
