/**
 * @module tests/unit/structure/chat-theme-tokens.test
 * @description Guards the radius and the colours of the chat.
 * @summary Every corner and colour of the chat themes, templates and component styles comes from
 * a theme token, so no literal radius and no Tailwind palette colour is left outside the explicit
 * exception lists below. `rounded-full` is only for what is a circle or a bar by nature.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const CHAT = "plugins/chat/src/ui";
const SCOPE = [CHAT, "plugins/workspaces/src/ui/components/chat"];

/** Slots drawn as a circle or a bar, by `<component>.<slot>`: they keep `rounded-full`. */
const ROUND: Record<string, string> = {
  "message.avatar": "avatar",
  "context-meter.box": "ring",
  "attachment-preview.removeButton": "round icon button",
  "reference-chip.button": "round icon button",
  "chat.composerPlus": "round icon button",
  "chat.send": "round icon button",
  "chat.stop": "round icon button",
  "chat.trigger": "round icon button",
  "chat.scroll": "round icon button",
  "chat.caret": "3px bar",
  "command-claim-chip.remove": "round icon button",
  "navigation.markBase": "bar of the rail",
  "conversation.scroll": "round icon button",
  "model-selector.panelToggleSwitch": "switch track, holds no text",
  "model-selector.panelToggleKnob": "switch knob",
  "greeting.iconContainer": "icon circle",
  "thinking-message.avatar": "avatar",
  "thinking-message.line": "skeleton bar",
};

/** Colour utilities kept, by `<component>.<slot>`. */
const PALETTE: Record<string, string> = {
  // The app-wide `.dcf-tooltip` (global.scss) is the same dark bubble in both palettes, and no
  // harness token is dark in both: these two bubbles match it.
  "context-meter.tooltip": "dark bubble in both palettes",
  "mic-button.tooltip": "dark bubble in both palettes",
};

const files = SCOPE.flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|html|scss|css)$/.test(file) && !file.endsWith(".spec.ts"))
    .map((file) => join(ROOT, folder, file)),
);

/** Source lines without comments, each with the `<component>.<slot>` that holds it. */
function lines(file: string): { slot: string; text: string; where: string }[] {
  const path = relative(ROOT, file);
  const component = path.split("/").at(-2)!;
  let slot = "";
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line, index) => {
      const text = line.replace(/^\s*\/\/.*$/, "").replace(/\bshape(="|: ')rounded/g, "");
      slot = /^\s*(?:(?:export )?const (\w+)|(\w+):)/.exec(text)?.slice(1).find(Boolean) ?? slot;
      return { slot: `${component}.${slot}`, text, where: `${path}:${index + 1}` };
    });
}

const source = files.flatMap(lines);

/** Every match of `pattern` in the scope, as `<where> <match>`, outside the `kept` slots. */
function found(pattern: RegExp, kept: Record<string, string> = {}): string[] {
  return source.flatMap(({ slot, text, where }) =>
    slot in kept ? [] : [...text.matchAll(pattern)].map((match) => `${where} ${match[0]}`),
  );
}

describe("the radius and the colours of the chat", () => {
  it("uses no literal radius", () => {
    // Allowed: the token utilities, `-full` (below), `-none` and `rounded-[var(--dcf-harness-*)]`.
    const literal =
      /(?<![\w-])rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?!-(?:sm|md|lg|xl|full|none|\[var\(--dcf-harness-))(?![\w])[^\s'"`]*/g;
    expect(found(literal)).toEqual([]);
    expect(found(/border(?:-[a-z]+)*-radius\s*:/g)).toEqual([]);
  });

  it("keeps rounded-full for circles and bars only", () => {
    expect(found(/rounded-full/g, ROUND)).toEqual([]);
  });

  it("uses no Tailwind palette colour", () => {
    const palette =
      /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|ring|fill|stroke|outline|divide|from|via|to|shadow|accent|caret|decoration|placeholder)-(?:white|black|gray|primary|secondary|tertiary|success|warning|error|danger|info|light|medium|dark|neutral|slate|zinc|red|green|blue|amber|yellow|orange|purple)(?:-(?:light|dark|shade|tint))?(?:-\d+)?(?![\w-])/g;
    expect(found(palette, PALETTE)).toEqual([]);
  });

  it("lists no exception that is gone", () => {
    const used = new Set(source.filter(({ text }) => /rounded-full|gray-\d/.test(text)).map(({ slot }) => slot));
    expect([...Object.keys(ROUND), ...Object.keys(PALETTE)].filter((slot) => !used.has(slot))).toEqual([]);
  });
});
