import { afterEach, expect, it, vi } from "vitest";
import { DummyNotesClient } from "./notes.client";

afterEach(() => vi.unstubAllGlobals());

it("calls the routes of the notes with the token, and rejects with the text of the server", async () => {
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("[]"));
  vi.stubGlobal("fetch", request);
  const client = new DummyNotesClient("http://x", () => "t");
  expect([await client.list(), await client.add("hi"), await client.remove("a/b")]).toEqual([[], [], []]);
  expect(request.mock.calls.map(([url, { method, body }]) => [method, url, body])).toEqual([
    ["GET", "http://x/dummy/notes", undefined],
    ["POST", "http://x/dummy/notes", '{"text":"hi"}'],
    ["DELETE", "http://x/dummy/notes/a%2Fb", undefined],
  ]);
  for (const [, { headers }] of request.mock.calls) expect(headers).toMatchObject({ Authorization: "Bearer t" });
  request.mockResolvedValueOnce(new Response('{"message":"too many"}', { status: 409 }));
  await expect(client.add("one more")).rejects.toThrow("too many");
  request.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
  await expect(client.list()).rejects.toThrow("The notes did not answer");
});
