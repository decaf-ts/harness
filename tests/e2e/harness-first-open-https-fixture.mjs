#!/usr/bin/env node
/* global process, Buffer */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { dirname, join, resolve, sep } from "node:path";

const PORT = Number(process.env.HARNESS_FIRST_OPEN_HTTPS_PORT ?? 8471);
const HOST = "127.0.0.1";
const CERT_DIR = process.env.HARNESS_FIRST_OPEN_CERT_DIR;
const WORKSPACE_ROOT = resolve(
  process.env.HARNESS_FIRST_OPEN_WORKSPACE_ROOT ?? "/tmp/saa4622-first-open-workspace"
);
const MODEL = process.env.HARNESS_FIRST_OPEN_MODEL ?? "e2e-pdm-model";
const SYNTHETIC_KEY =
  process.env.HARNESS_FIRST_OPEN_SYNTHETIC_KEY ??
  "saa-4622-synthetic-pdm-key-not-a-real-secret";
const LOG_FILE =
  process.env.HARNESS_FIRST_OPEN_FIXTURE_LOG ??
  join(dirname(WORKSPACE_ROOT), "fixture-requests.json");

if (!CERT_DIR) {
  console.error("HARNESS_FIRST_OPEN_CERT_DIR is required");
  process.exit(1);
}

const requests = [];

function contentText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (typeof block === "string") return block;
      return block && typeof block === "object" && typeof block.text === "string"
        ? block.text
        : "";
    })
    .filter((text) => text.length > 0)
    .join("\n");
}

function persistRequests() {
  mkdirSync(dirname(LOG_FILE), { recursive: true });
  writeFileSync(LOG_FILE, JSON.stringify(requests, null, 2), "utf8");
}

function readBody(request) {
  return new Promise((resolveBody) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    request.on("error", () => resolveBody(""));
  });
}

function readReferencedFile(referencePath) {
  const absolute = resolve(WORKSPACE_ROOT, referencePath);
  if (
    absolute !== WORKSPACE_ROOT &&
    !absolute.startsWith(`${WORKSPACE_ROOT}${sep}`)
  ) {
    return undefined;
  }
  try {
    return readFileSync(absolute, "utf8");
  } catch {
    return undefined;
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  response.end(body);
}

function sendSse(response, model, answer) {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  const frame = (payload) => `data: ${JSON.stringify(payload)}\n\n`;
  response.write(
    frame({
      id: "saa-4622-fixture",
      object: "chat.completion.chunk",
      model,
      choices: [
        {
          index: 0,
          delta: { role: "assistant", content: answer },
          finish_reason: null,
        },
      ],
    })
  );
  response.write(
    frame({
      id: "saa-4622-fixture",
      object: "chat.completion.chunk",
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    })
  );
  response.write(
    frame({
      id: "saa-4622-fixture",
      object: "chat.completion.chunk",
      model,
      choices: [],
      usage: {
        prompt_tokens: 16,
        completion_tokens: 24,
        total_tokens: 40,
      },
    })
  );
  response.write("data: [DONE]\n\n");
  response.end();
}

const server = createServer(
  {
    key: readFileSync(join(CERT_DIR, "key.pem")),
    cert: readFileSync(join(CERT_DIR, "cert.pem")),
  },
  async (request, response) => {
    const url = new URL(String(request.url ?? "/"), `https://${HOST}:${PORT}`);
    const path = url.pathname;
    if (request.method === "GET" && path === "/health") {
      sendJson(response, 200, { ok: true });
      return;
    }
    if (
      request.method === "GET" &&
      (path === "/v1/models" || path === "/models")
    ) {
      sendJson(response, 200, {
        object: "list",
        data: [{ id: MODEL, object: "model", owned_by: "saa-4622-e2e" }],
      });
      return;
    }
    if (
      request.method === "POST" &&
      (path === "/v1/chat/completions" || path === "/chat/completions")
    ) {
      const raw = await readBody(request);
      let body;
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        body = {};
      }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const lastUser = [...messages]
        .reverse()
        .find((message) => message && message.role === "user");
      const userText = contentText(lastUser?.content);
      const marker = /<workspace-reference\s+path="([^"]+)"\s+kind="file"\s*\/>/.exec(
        userText
      );
      const authorization = String(request.headers.authorization ?? "");
      const authorized = authorization === `Bearer ${SYNTHETIC_KEY}`;
      const model = typeof body.model === "string" ? body.model : MODEL;
      const record = {
        at: Date.now(),
        path,
        model,
        authorized,
        marker: marker ? marker[1] : null,
        userText,
        messages: messages.map((message) => ({
          role: message?.role,
          content: contentText(message?.content),
        })),
      };
      requests.push(record);
      persistRequests();
      if (!authorized) {
        sendJson(response, 401, {
          error: { message: "fixture authorization mismatch" },
        });
        return;
      }
      let answer;
      if (marker) {
        const referencePath = marker[1];
        const content = readReferencedFile(referencePath);
        answer =
          content === undefined
            ? `The referenced workspace file ${referencePath} could not be read from the workspace.`
            : `Fixture completion OK. The agent reviewed the referenced workspace file ${referencePath}. It contains:\n\n${content.trim()}\n\nThis response describes the real file ${referencePath} from the workspace.`;
      } else {
        answer = `Fixture completion OK. The user said: ${userText.slice(0, 300)}`;
      }
      sendSse(response, model, answer);
      return;
    }
    sendJson(response, 404, { error: { message: "not found" } });
  }
);

server.listen(PORT, HOST, () => {
  console.log(`HARNESS_FIRST_OPEN_HTTPS_READY https://${HOST}:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
