// OpenAI-compatible streaming model stub for the skills-parity live scenario.
// Writes every request body under EVIDENCE_DIR/requests so the scenario proves
// what the harness sends to the model.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const EVIDENCE_DIR = process.env.EVIDENCE_DIR || __dirname;
const REQUESTS_DIR = path.join(EVIDENCE_DIR, "requests");
const PORT = Number(process.env.STUB_PORT || 38915);
fs.mkdirSync(REQUESTS_DIR, { recursive: true });
let sequence = 0;

function textOf(message) {
  const content = message && message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) =>
      typeof part === "string"
        ? part
        : part && typeof part.text === "string"
          ? part.text
          : ""
    )
    .join("");
}

function pickPlan(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const last = messages[messages.length - 1];
  const lastRole = last && last.role;
  if (lastRole === "tool") {
    return {
      kind: "text",
      text: "Skill review-pr loaded. Follow its checklist.",
    };
  }
  const userMessages = messages.filter(
    (message) =>
      message &&
      message.role === "user" &&
      !textOf(message).includes("<available_skills>")
  );
  const lastUserText = textOf(userMessages[userMessages.length - 1]);
  if (lastUserText.includes("<skill_content")) {
    const match = /<skill_content name="([^"]+)"/.exec(lastUserText);
    return {
      kind: "text",
      text: `Using the ${match ? match[1] : "skill"} instructions.`,
    };
  }
  const userText = lastUserText;
  if (/fail-skill/.test(userText)) {
    return { kind: "tool", name: "skill", skill: "no-such-skill" };
  }
  if (/slow-skill/.test(userText)) {
    return { kind: "running-tools", skill: "review-pr" };
  }
  if (/hello/i.test(userText)) {
    return { kind: "tool", name: "skill", skill: "review-pr" };
  }
  if (/\/review-pr\b/.test(userText)) {
    return { kind: "text", text: "Using the review-pr instructions." };
  }
  return { kind: "text", text: `Model reply: ${userText}` };
}

function frame(model, delta, finishReason) {
  const choice = { index: 0, delta };
  if (finishReason) choice.finish_reason = finishReason;
  return { id: "stub", object: "chat.completion.chunk", model, choices: [choice] };
}

function writeFrame(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function toolCallFrame(model) {
  return {
    role: "assistant",
    tool_calls: [
      {
        index: 0,
        id: "call_stub",
        type: "function",
        function: {
          name: "skill",
          arguments: JSON.stringify({ name: "review-pr" }),
        },
      },
    ],
  };
}

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8");
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = { raw };
    }
    sequence += 1;
    const plan = pickPlan(body);
    fs.writeFileSync(
      path.join(REQUESTS_DIR, `req-${String(sequence).padStart(3, "0")}.json`),
      JSON.stringify(
        {
          sequence,
          time: new Date().toISOString(),
          method: req.method,
          url: req.url,
          headers: { authorization: req.headers.authorization ?? null },
          plan,
          body,
        },
        null,
        2
      )
    );
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    const model = String(body.model || "stub-model");
    if (plan.kind === "running-tools") {
      writeFrame(
        res,
        frame(
          model,
          {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: `call_skill_${sequence}`,
                type: "function",
                function: {
                  name: "skill",
                  arguments: JSON.stringify({ name: plan.skill }),
                },
              },
              {
                index: 1,
                id: `call_shell_${sequence}`,
                type: "function",
                function: {
                  name: "shell",
                  arguments: JSON.stringify({
                    argv: ["node", "-e", "setTimeout(() => {}, 6000)"],
                    timeoutMs: 12000,
                  }),
                },
              },
            ],
          },
          null
        )
      );
      writeFrame(res, frame(model, {}, "tool_calls"));
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    if (plan.kind === "text") {
      writeFrame(res, frame(model, { role: "assistant", content: plan.text }, null));
      writeFrame(res, frame(model, {}, "stop"));
    } else {
      const delta = toolCallFrame(model);
      delta.tool_calls[0].function.arguments = JSON.stringify({ name: plan.skill });
      delta.tool_calls[0].id = `call_stub_${sequence}`;
      writeFrame(res, frame(model, delta, null));
      writeFrame(res, frame(model, {}, "tool_calls"));
    }
    res.write("data: [DONE]\n\n");
    res.end();
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`model stub listening on http://127.0.0.1:${PORT}`);
});
