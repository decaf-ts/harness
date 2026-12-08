import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
  getReporter,
} from "@decaf-ts/for-testing";
import type { HarnessSessionEvent } from "../../../../src/client/app/services/harness-api.client";
import { restoreSessionHistory } from "../../../../src/client/app/transport/harness-session-transcript";

function log(
  entries: Array<[string, Record<string, any>]>
): HarnessSessionEvent[] {
  return entries.map(([type, payload], seq) => ({
    id: `s:${seq}`,
    sessionId: "s",
    seq,
    type,
    payload,
    ts: 1700000000000 + seq,
  }));
}

const FIRST_TURN: Array<[string, Record<string, any>]> = [
  ["turn/start", {}],
  ["user/message", { role: "user", content: "hello" }],
  ["system/message", { message: { role: "system", content: "prompt" } }],
  [
    "assistant/message",
    {
      message: {
        content: [
          { type: "reasoning", text: "thinking" },
          {
            type: "tool-call",
            id: "c1",
            name: "fs.read",
            arguments: { path: "a" },
          },
        ],
      },
    },
  ],
  [
    "tool/result",
    { call: { id: "c1" }, result: { content: "ok", isError: false } },
  ],
  [
    "assistant/message",
    { message: { content: [{ type: "text", text: "hi" }] } },
  ],
  ["turn/end", { status: "done" }],
];

const OPEN_TURN: Array<[string, Record<string, any>]> = [
  ["turn/start", {}],
  ["user/message", { role: "user", content: "still there?" }],
];

function fakeChat() {
  const chat = {
    service: { chat: { messages: [] as any[] } },
    running: () => false,
  };
  return chat;
}

describe("reopening a harness session", () => {
  setReporter(new TestReporter("unit-client-session-history-restore"));

  void itReportsOnFailure(
    "restores every turn, including one that finishes while the page waits",
    async () => {
      const report = new ReportExpect();
      const reads = [
        log([...FIRST_TURN, ...OPEN_TURN]),
        log([
          ...FIRST_TURN,
          ...OPEN_TURN,
          ["assistant/message", { message: { content: "yes" } }],
          ["turn/end", { status: "done" }],
        ]),
      ];
      const chat = fakeChat();
      let read = 0;

      await restoreSessionHistory(
        chat as any,
        async () => reads[read++],
        () => true,
        0
      );

      const messages = chat.service.chat.messages;
      report.assertToBe(
        2,
        read,
        "an unfinished turn is read again until it ends"
      );
      report.assertToBe(
        "user,assistant,assistant,user,assistant",
        messages.map((message) => message.role).join(","),
        "user and assistant messages keep log order and the system prompt is hidden"
      );
      report.assertToBe(
        5,
        new Set(messages.map((message) => message.id)).size,
        "message ids are unique"
      );
      report.assertToBe(
        "hello",
        messages[0].parts[0].text,
        "the user text is restored"
      );
      report.assertToBe(
        "output-available",
        messages[1].parts[1].state,
        "the tool result closes its call"
      );
      report.assertToBe(
        "yes",
        messages[4].parts[0].text,
        "the late answer is shown"
      );
      await reportObjects(getReporter(), report, {
        status: 200,
        data: { messages },
      });
    }
  );

  void itReportsOnFailure(
    "never overwrites a transcript the user changed while history was loading",
    async () => {
      const report = new ReportExpect();
      const chat = fakeChat();
      const sent = [{ id: "new", role: "user", parts: [] }];

      await restoreSessionHistory(
        chat as any,
        async () => {
          chat.service.chat.messages = sent;
          return log(FIRST_TURN);
        },
        () => true,
        0
      );

      report.assertToBe(
        true,
        chat.service.chat.messages === sent,
        "the newer transcript is kept"
      );
      await reportObjects(getReporter(), report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "the chat page restores history for each chat it creates",
    async () => {
      const report = new ReportExpect();
      const page = readFileSync(
        join(__dirname, "../../../../src/client/app/pages/chat/chat.page.ts"),
        "utf8"
      );

      report.assertToContain(
        page,
        "restoreSessionHistory(",
        "ChatPage loads the durable history"
      );
      await reportObjects(getReporter(), report, { status: 200, data: {} });
    }
  );
});
