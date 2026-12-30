import "reflect-metadata";
import { service } from "@decaf-ts/core";
import {
  CompactionService,
  type CompactionProjectionEntry,
} from "./CompactionService";
import type { CompactionBuildContext } from "./compaction";
import type { LlmContent, LlmMessage } from "../../../shared/session/models";

const PER_MESSAGE_CHARS = 240;

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function blockText(block: Record<string, any>): string {
  if (!block || typeof block !== "object") return "";
  if (
    (block.type === "text" || block.type === "reasoning") &&
    typeof block.text === "string"
  ) {
    return block.text;
  }
  if (block.type === "tool-call") {
    const name = typeof block.name === "string" ? block.name : "tool";
    const args =
      typeof block.arguments === "string"
        ? block.arguments
        : JSON.stringify(block.arguments ?? {});
    return `[${name}] ${args}`;
  }
  if (block.type === "image" || block.type === "file") {
    const attachment = block.attachment;
    if (attachment && typeof attachment === "object") {
      const filename =
        typeof attachment.filename === "string" && attachment.filename.length > 0
          ? attachment.filename
          : "attachment";
      return `[${block.type}] ${filename}`;
    }
  }
  return "";
}

function contentText(content: LlmContent | undefined): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map(blockText).filter((part) => part.length > 0).join(" ");
}

function messageText(message: LlmMessage): string {
  const parts: string[] = [];
  const text = contentText(message.content);
  if (text) parts.push(text);
  const toolCalls = message.toolCalls;
  if (Array.isArray(toolCalls)) {
    for (const call of toolCalls) {
      const name =
        call && typeof call.name === "string" ? call.name : "tool";
      parts.push(`[${name}]`);
    }
  }
  return normalize(parts.join(" "));
}

@service("harness-compaction-basic")
export class BasicCompactionService extends CompactionService {
  protected readonly strategy = "basic";

  protected buildSummary(
    entries: readonly CompactionProjectionEntry[],
    context: CompactionBuildContext
  ): { summary: string; summaryMessage: LlmMessage } {
    const lines: string[] = [
      `Summary of ${entries.length} earlier message(s) from session ${context.sessionId}.`,
    ];
    for (const entry of entries) {
      const text = messageText(entry.message);
      if (!text) continue;
      lines.push(`- ${entry.message.role}: ${truncate(text, PER_MESSAGE_CHARS)}`);
    }
    let summary = lines.join("\n");
    if (summary.length > context.summaryMaxChars) {
      summary = `${summary.slice(0, Math.max(0, context.summaryMaxChars - 1))}…`;
    }
    const summaryMessage: LlmMessage = {
      id: `${context.sessionId}:compact:${context.coveredToSeq}`,
      role: context.summaryRole,
      content: summary,
    };
    return { summary, summaryMessage };
  }
}
