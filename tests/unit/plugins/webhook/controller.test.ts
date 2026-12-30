import { createHmac } from "node:crypto";
import { EventEmitter } from "node:events";
import { createGithubWebhookController } from "../../../../plugins/webhook/src/backend/github/GithubWebhookController";
import { describe, it, expect } from "vitest";

function signBody(secret: string, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

const SECRET = "controller-unit-secret";
const SECRET_ENV = "UNIT_WEBHOOK_SECRET";
const BODY = JSON.stringify({ action: "opened" });

class FakeRequest extends EventEmitter {
  headers: Record<string, string> = {
    "content-type": "application/json",
    "x-github-delivery": "delivery-unit",
    "x-github-event": "pull_request",
    "x-hub-signature-256": signBody(SECRET, BODY),
  };
  method = "POST";
  params: Record<string, string>;
  url: string;
  readableEnded = false;
  complete = false;
  aborted = false;
  destroyed = false;
  readable: boolean | undefined = true;

  constructor(url: string, segment: string) {
    super();
    this.url = url;
    this.params = { segment };
  }

  pause(): void {
    // The controller pauses oversized requests; no stream to pause here.
  }
}

function fakeResponse(): {
  response: any;
  result: Promise<{ status: number; body: string }>;
} {
  let resolve!: (value: { status: number; body: string }) => void;
  const result = new Promise<{ status: number; body: string }>((res) => {
    resolve = res;
  });
  let status = 500;
  const response: any = {
    writeHead(code: number): void {
      status = code;
    },
    end(body?: string): void {
      resolve({ status, body: body ?? "" });
    },
  };
  return { response, result };
}

function controller(request: FakeRequest) {
  const dispatched: any[] = [];
  const instance = createGithubWebhookController({
    getSettings: () => ({
      enabled: true,
      source: "primary",
      path: "/webhooks/github/MyHook",
      secretEnv: SECRET_ENV,
      maxBodyBytes: 1024,
    }),
    runtime: {
      dispatch(delivery: any) {
        dispatched.push(delivery);
      },
    },
    env: () => ({ [SECRET_ENV]: SECRET }) as NodeJS.ProcessEnv,
  });
  return { instance, dispatched, request };
}

async function settle(
  request: FakeRequest,
  action: () => void = () => {}
): Promise<{ timedOut: boolean; response?: { status: number; body: string } }> {
  const { instance, request: req } = controller(request);
  const { response, result } = fakeResponse();
  const pending = instance.handle(req, response);
  action();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<{ timedOut: boolean }>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), 250);
  });
  const outcome = await Promise.race([
    pending.then(async () => ({ timedOut: false, response: await result })),
    timeout,
  ]);
  if (timer) clearTimeout(timer);
  return outcome;
}

describe("GithubWebhookController path and body states", () => {
  it("serves the configured uppercase path exactly", async () => {
    const request = new FakeRequest(
      "/webhooks/github/MyHook",
      "MyHook"
    );
    const { instance, dispatched } = controller(request);
    const { response, result } = fakeResponse();
    const pending = instance.handle(request, response);
    request.emit("data", Buffer.from(BODY, "utf8"));
    request.emit("end");
    await pending;
    expect(await result).toEqual({ status: 202, body: "" });
    expect(dispatched).toHaveLength(1);
  });

  it("compares the delivery path exactly with the configured path", async () => {
    for (const [url, segment] of [
      ["/webhooks/github/myhook", "myhook"],
      ["/webhooks/github/My%48ook", "MyHook"],
      ["/webhooks/github/MyHook/", "MyHook"],
      ["/webhooks/github/MyHook?x=1", "MyHook"],
    ]) {
      const request = new FakeRequest(url, segment);
      const { instance } = controller(request);
      const { response, result } = fakeResponse();
      const pending = instance.handle(request, response);
      request.emit("data", Buffer.from(BODY, "utf8"));
      request.emit("end");
      await pending;
      expect((await result).status).toBe(404);
    }
  });

  it("answers at once when the body was already read or stream ended", async () => {
    const request = new FakeRequest("/webhooks/github/MyHook", "MyHook");
    request.readableEnded = true;
    request.complete = true;
    request.readable = false;
    const outcome = await settle(request);
    expect(outcome.timedOut).toBe(false);
    expect(outcome.response?.status).toBe(400);
  });

  it("answers at once when the request was already aborted", async () => {
    const request = new FakeRequest("/webhooks/github/MyHook", "MyHook");
    request.aborted = true;
    request.destroyed = true;
    request.readable = false;
    const outcome = await settle(request);
    expect(outcome.timedOut).toBe(false);
    expect(outcome.response?.status).toBe(400);
  });

  it("answers at once when the request aborts in the middle of the body", async () => {
    const request = new FakeRequest("/webhooks/github/MyHook", "MyHook");
    const outcome = await settle(request, () => {
      request.emit("data", Buffer.from(BODY.slice(0, 5), "utf8"));
      request.aborted = true;
      request.destroyed = true;
      request.emit("close");
    });
    expect(outcome.timedOut).toBe(false);
    expect(outcome.response?.status).toBe(400);
  });
});
