/**
 * Proof script of the pure rules of the spec `conversation-body-parity` (checks C14-C17, C30-C35).
 *
 * Written by the planner from the criteria, before any implementation, so it fails until the
 * implementer builds the three modules it imports. It is not a test of the implementation's
 * internals: every case is an example the plan states. The later regression round turns each case
 * into a `tests/unit` test.
 *
 * Usage (repository root): npx tsx workdocs/ai/specs/features/conversation-body-parity/evidence/pure-rules-check.ts
 * Output: one `ok - <case>` line per passing case, `not ok - <case>: <why>` per failure.
 * Exit: 0 when every case passes, 1 otherwise.
 */
import { projectSessionTurns } from "../../../../../../src/shared/session/projections";
import { formatTurnDuration } from "../../../../../../src/ui/agent/utils/turnDuration";
import { parseChatMarkdown } from "../../../../../../src/ui/agent/utils/markdown";

let failures = 0;

function check(name: string, condition: boolean, why = "unexpected value"): void {
  if (condition) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.log(`not ok - ${name}: ${why}`);
  }
}

let seq = 0;
function event(type: string, ts: number, payload: Record<string, unknown> = {}): any {
  const current = seq++;
  return { id: `e${current}`, sessionId: "s1", seq: current, type, ts, payload };
}

// ---- AC 20: duration format ------------------------------------------------------------------
check("duration 400ms -> 1s", formatTurnDuration(400) === "1s", formatTurnDuration(400));
check("duration 3400ms -> 3s", formatTurnDuration(3_400) === "3s", formatTurnDuration(3_400));
check("duration 65000ms -> 1m 5s", formatTurnDuration(65_000) === "1m 5s", formatTurnDuration(65_000));
check("duration 3720000ms -> 1h 2m", formatTurnDuration(3_720_000) === "1h 2m", formatTurnDuration(3_720_000));

// ---- AC 19-25, 30: per-turn projection ---------------------------------------------------------
seq = 0;
const completed = projectSessionTurns(
  [
    event("turn/start", 1_000, { turnId: "t1", model: "m1", inputId: "u1" }),
    event("step/start", 1_010, { turnId: "t1", step: 0, stepId: "t1:0" }),
    event("user/message", 1_020, { id: "u1", role: "user", content: "hello" }),
    event("system/message", 1_030, { message: { id: "system-t1", role: "system", content: "You are the harness.\nSecond line." } }),
    event("context/latest-reminder", 1_040, { message: { role: "system", content: "Today is Monday." } }),
    event("assistant/message", 2_000, {
      message: { role: "assistant", content: [{ type: "reasoning", text: "think" }, { type: "text", text: "hi" }] },
      usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 40 },
      provider: "mock",
      model: "m1",
      stepId: "t1:0",
    }),
    event("step/end", 2_010, { turnId: "t1", step: 0, stepId: "t1:0", usage: { inputTokens: 100, outputTokens: 20 } }),
    event("turn/end", 4_400, { turnId: "t1", status: "done", steps: 1, usage: { inputTokens: 100, outputTokens: 20 } }),
  ],
  { sessionId: "s1" }
);
const t1 = completed[0];
check("done turn -> one projection", completed.length === 1, String(completed.length));
check("done turn -> status completed", t1?.status === "completed", t1?.status);
check("done turn -> durationMs from ts", t1?.durationMs === 3_400, String(t1?.durationMs));
check("done turn -> inputId u1", t1?.inputId === "u1", String(t1?.inputId));
const kinds = (t1?.entries ?? []).map((entry) => entry.kind).join(",");
check("done turn -> entries in log order", kinds.startsWith("input,system,context,reasoning"), kinds);
check("done turn -> usage entry present", kinds.includes("usage"), kinds);
check("done turn -> provider and model", t1?.provider === "mock" && t1?.model === "m1", `${t1?.provider}/${t1?.model}`);

seq = 0;
const cancelled = projectSessionTurns(
  [event("turn/start", 0, { turnId: "c1" }), event("turn/end", 900, { turnId: "c1", status: "cancelled" })],
  { sessionId: "s1" }
);
check("cancelled turn -> status stopped", cancelled[0]?.status === "stopped", cancelled[0]?.status);

seq = 0;
const failed = projectSessionTurns(
  [
    event("turn/start", 0, { turnId: "f1" }),
    event("turn/end", 500, { turnId: "f1", status: "failed", finishReason: "error", error: { name: "LlmError", message: "HTTP 500" } }),
  ],
  { sessionId: "s1" }
);
check("failed turn -> status failed", failed[0]?.status === "failed", failed[0]?.status);
check("failed turn -> error message", failed[0]?.error?.message === "HTTP 500", String(failed[0]?.error?.message));

seq = 0;
const orphan = projectSessionTurns(
  [event("turn/start", 0, { turnId: "o1" }), event("turn/start", 5_000, { turnId: "o2" })],
  { sessionId: "s1" }
);
check("turn without end followed by a turn -> failed, no message", orphan[0]?.status === "failed" && orphan[0]?.error === undefined, `${orphan[0]?.status}/${JSON.stringify(orphan[0]?.error)}`);
check("last turn without end -> live", orphan[1]?.status === "live", orphan[1]?.status);
check("live turn -> no durationMs", orphan[1]?.durationMs === undefined, String(orphan[1]?.durationMs));

seq = 0;
const none = projectSessionTurns([event("user/message", 0, { id: "u9", role: "user", content: "x" })], { sessionId: "s1" });
check("no turn/start -> no projection", none.length === 0, String(none.length));

// ---- AC 12-14: markdown -----------------------------------------------------------------------
const blocks = parseChatMarkdown(
  [
    "## Steps",
    "",
    "1. one",
    "   - nested",
    "2. two",
    "",
    "> note",
    "",
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "```ts",
    "const x = 1;",
    "```",
  ].join("\n")
);
const types = blocks.map((block: { type: string }) => block.type).join(",");
check("markdown -> heading,list,quote,table,code", types === "heading,list,quote,table,code", types);
const list = blocks.find((block: any) => block.type === "list") as any;
check("markdown -> nested list kept", JSON.stringify(list).includes("nested"), JSON.stringify(list));

const open = parseChatMarkdown("text\n\n```ts\nconst y = 2;");
check("markdown streaming -> unterminated fence is a code block", open.some((block: any) => block.type === "code") && !JSON.stringify(open).includes("```"), JSON.stringify(open));

function linkHrefs(source: string): string[] {
  return JSON.stringify(parseChatMarkdown(source))
    .match(/"href":"[^"]*"/g)
    ?.map((match) => match.slice(8, -1)) ?? [];
}
check("markdown link javascript: -> text", linkHrefs("[x](javascript:alert(1))").length === 0, linkHrefs("[x](javascript:alert(1))").join());
check("markdown link data: -> text", linkHrefs("[x](data:text/html,x)").length === 0, linkHrefs("[x](data:text/html,x)").join());
check("markdown link https -> link", linkHrefs("[x](https://example.dev)").includes("https://example.dev"), linkHrefs("[x](https://example.dev)").join());
check("markdown link relative -> link", linkHrefs("[x](./a.md)").includes("./a.md"), linkHrefs("[x](./a.md)").join());

process.exit(failures === 0 ? 0 : 1);
