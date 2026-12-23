import { HarnessError } from "../../../shared/errors";
import {
  renderPrompt,
  type PromptAssembly,
} from "../prompt/SystemPromptService";
import { byteLength } from "./instructions";
import type { PromptSnapshot } from "./types";

export function capturePromptSnapshot(
  assembly: PromptAssembly
): PromptSnapshot {
  return {
    version: 1,
    system: assembly.system,
    bytes: byteLength(assembly.system),
    sections: assembly.sections.map((section) => ({
      name: section.name,
      text: section.text,
      ...(section.interpolate === undefined
        ? {}
        : { interpolate: section.interpolate }),
    })),
    contexts: assembly.contexts.map((context) => ({
      name: context.name,
      text: context.text,
      ...(context.interpolate === undefined
        ? {}
        : { interpolate: context.interpolate }),
    })),
    variables: { ...assembly.variables },
    tools: structuredClone(assembly.tools),
  };
}

export function renderPromptSnapshot(snapshot: PromptSnapshot): string {
  return renderPrompt({
    sections: snapshot.sections,
    contexts: snapshot.contexts,
    variables: snapshot.variables,
    tools: snapshot.tools,
  });
}

export function verifyPromptSnapshot(snapshot: PromptSnapshot): boolean {
  return renderPromptSnapshot(snapshot) === snapshot.system;
}

export function assertPromptSnapshot(snapshot: PromptSnapshot): void {
  const reproduced = renderPromptSnapshot(snapshot);
  if (reproduced !== snapshot.system) {
    throw new HarnessError(
      `Prompt snapshot does not reproduce its assembled system prompt (expected ${snapshot.bytes} bytes, reproduced ${byteLength(
        reproduced
      )} bytes)`,
      "PromptSnapshotMismatch",
      500
    );
  }
}
