import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { uiFolders } from "../../../support/ui-folders";

const ROOT = resolve(__dirname, "../../../..");

function templates(dir: string): string[] {
  return (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
    .filter((file) => file.endsWith(".html"))
    .map((file) => join(ROOT, dir, file));
}

/**
 * `ngx-decaf-input` renders `pattern=""` when it gets no pattern, and browsers then reject every typed
 * value, so a form with native validation never submits. Angular turns that validation off on
 * `[formGroup]` forms; the others need `novalidate`.
 */
describe("forms that hold library inputs", () => {
  it("turn native validation off", () => {
    const blocked = uiFolders().flatMap(templates).flatMap((file) =>
      Array.from(readFileSync(file, "utf8").matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g))
        .filter(([, attrs, body]) => body.includes("<ngx-decaf-input") && !/\bnovalidate\b|\[formGroup\]/.test(attrs))
        .map(([, attrs]) => `${relative(ROOT, file)}: <form${attrs.replace(/\s+/g, " ")}>`)
    );
    expect(blocked).toEqual([]);
  });
});
