import { HarnessError } from "@decaf-ts/harness/shared";

export type ShortcutCommandId = string;
export type ShortcutPlatform = "macos" | "windows" | "linux";
export type ShortcutRuntime = "desktop" | "web";
export type ShortcutProfile = `${ShortcutRuntime}:${ShortcutPlatform}`;
export type ShortcutModifier = "primary" | "control" | "alt" | "shift" | "meta";

export interface ShortcutBinding {
  readonly code: string;
  readonly secondCode?: string;
  readonly modifiers: readonly ShortcutModifier[];
}

export interface NormalizedBinding {
  readonly code: string;
  readonly secondCode?: string;
  readonly modifiers: readonly ("control" | "alt" | "shift" | "meta")[];
}

const keyNames: Readonly<Record<string, string>> = {
  Slash: "/",
  Comma: ",",
  Period: ".",
  Backslash: "\\",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Enter: "Enter",
  Escape: "Esc",
  Space: "Space",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

const modifierOrder = ["control", "alt", "shift", "meta"] as const;

export function normalizeBinding(
  binding: ShortcutBinding,
  platform: ShortcutPlatform,
): NormalizedBinding {
  const codes: [string, ...string[]] = [
    binding.code,
    ...(binding.secondCode === undefined ? [] : [binding.secondCode]),
  ];
  codes.sort();
  for (const code of codes) {
    if (
      !/^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-9]|2[0-4]))$/u.test(code) &&
      !Object.hasOwn(keyNames, code)
    ) {
      throw new HarnessError(`Unsupported shortcut code: ${code}`, "ShortcutBindingError", 400);
    }
  }
  if (codes.length === 2 && codes[0] === codes[1]) {
    throw new HarnessError("Shortcut keys must be distinct", "ShortcutBindingError", 400);
  }
  const modifiers = new Set(
    binding.modifiers.map((value) =>
      value === "primary"
        ? platform === "macos"
          ? "meta"
          : "control"
        : value,
    ),
  );
  return {
    code: codes[0],
    ...(codes[1] === undefined ? {} : { secondCode: codes[1] }),
    modifiers: modifierOrder.filter((value) => modifiers.has(value)),
  };
}

export function bindingKey(binding: NormalizedBinding): string {
  const codes =
    binding.secondCode === undefined
      ? [binding.code]
      : [binding.code, binding.secondCode].sort();
  return [...binding.modifiers, ...codes].join("+");
}

export function presentBinding(
  binding: NormalizedBinding | null,
  platform: ShortcutPlatform,
): { keys: readonly string[]; aria: string | undefined } {
  if (binding === null) return { keys: [], aria: undefined };
  const key = keyNames[binding.code] ?? binding.code.replace(/^(Key|Digit)/u, "");
  const symbols =
    platform === "macos"
      ? { control: "⌃", alt: "⌥", shift: "⇧", meta: "⌘" }
      : { control: "Ctrl", alt: "Alt", shift: "Shift", meta: "Meta" };
  const ariaNames = {
    control: "Control",
    alt: "Alt",
    shift: "Shift",
    meta: "Meta",
  };
  const ariaKey =
    binding.code === "Space"
      ? "Space"
      : binding.code === "Escape"
        ? "Escape"
        : binding.code.startsWith("Arrow")
          ? binding.code
          : key;
  const second =
    binding.secondCode === undefined
      ? []
      : [keyNames[binding.secondCode] ?? binding.secondCode.replace(/^(Key|Digit)/u, "")];
  const keys = [...binding.modifiers.map((value) => symbols[value]), key];
  return {
    keys: [
      ...(platform === "windows"
        ? keys.flatMap((label, index) => (index === 0 ? [label] : ["+", label]))
        : keys),
      ...second,
    ],
    aria:
      binding.secondCode === undefined
        ? [...binding.modifiers.map((value) => ariaNames[value]), ariaKey].join("+")
        : undefined,
  };
}

export function isWebBindingAllowed(
  binding: NormalizedBinding,
  platform: ShortcutPlatform,
): boolean {
  if (binding.secondCode !== undefined) return false;
  // Any combination led by the platform's primary modifier is allowed in the browser: the reserved
  // browser and editing keys are refused first by `bindingIssue`.
  const leading = platform === "macos" ? "meta" : "control";
  if (binding.modifiers.includes(leading)) return true;
  if (platform === "windows" || platform === "macos") {
    if (binding.modifiers.length >= 3) return true;
    const primary = platform === "macos" ? "meta" : "control";
    if (
      binding.modifiers.length === 1 &&
      ((['Comma', 'Backslash'].includes(binding.code) &&
        binding.modifiers[0] === primary) ||
        (binding.code === "Backquote" && binding.modifiers[0] === "control"))
    ) {
      return true;
    }
    if (
      binding.modifiers.length === 2 &&
      binding.modifiers.includes(primary) &&
      (binding.modifiers.includes("alt") || binding.modifiers.includes("shift"))
    ) {
      return true;
    }
  }
  return (
    [
      { code: "Slash", modifiers: ["primary"] as const },
      { code: "Comma", modifiers: ["primary", "shift"] as const },
      { code: "Period", modifiers: ["primary", "shift"] as const },
      { code: "BracketRight", modifiers: ["control", "shift"] as const },
    ].some(
      (candidate) =>
        bindingKey(binding) === bindingKey(normalizeBinding(candidate, platform)),
    )
  );
}
