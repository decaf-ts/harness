/**
 * @module harness-remote/ui/transport/remote.transport.spec
 * @summary The remote control client reads the error name of a 401 without putting it in the message.
 */
import { describe, expect, it } from "vitest";
import { RemoteClient, RemoteClientError } from "./remote.transport";

function client(body: unknown): RemoteClient {
  return new RemoteClient({
    baseUrl: "http://127.0.0.1:3085/api",
    fetchImpl: (async () =>
      new Response(JSON.stringify(body), {
        status: 401,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch,
  });
}

async function refusal(body: unknown): Promise<RemoteClientError> {
  const error = await client(body)
    .showQr("0000")
    .catch((failure: unknown) => failure);
  expect(error).toBeInstanceOf(RemoteClientError);
  return error as RemoteClientError;
}

describe("RemoteClient errors", () => {
  it("reads the error name from the production error field and keeps it out of the message", async () => {
    const error = await refusal({ status: 401, error: "[RemoteUnauthorizedError][401]" });
    expect(error.status).toBe(401);
    expect(error.errorName).toBe("RemoteUnauthorizedError");
    expect(error.message).not.toContain("RemoteUnauthorizedError");
    expect(error.message).not.toContain("[RemoteUnauthorizedError][401]");
  });

  it("reads the error name from the development message too", async () => {
    const error = await refusal({
      status: 401,
      error: "[RemoteEntryPinRequiredError][401] The entry PIN is required",
    });
    expect(error.errorName).toBe("RemoteEntryPinRequiredError");
    expect(error.message).not.toContain("RemoteEntryPinRequiredError");
  });
});
