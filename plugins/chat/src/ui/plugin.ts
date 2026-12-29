/**
 * @module harness-chat/ui/plugin
 * @description The chat plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { SkillSourcePanel } from "./panels";

/** The chat: the skill source preview of the right panel, its texts, and no settings. */
export class ChatPlugin extends HarnessPlugin {
  readonly id = "chat";
  override readonly panels = [SkillSourcePanel];
  override readonly texts = { en, pt };
  override readonly shortcuts = [
    {
      id: "chat.send",
      title: "shortcuts.actions.chatSend",
      group: "shortcuts.groups.chat",
      fixed: [{ code: "Enter", modifiers: [] }],
      keys: ["Enter"],
    },
    {
      id: "chat.newline",
      title: "shortcuts.actions.chatNewline",
      group: "shortcuts.groups.chat",
      fixed: [{ code: "Enter", modifiers: ["shift"] as const }],
    },
    {
      id: "chat.alternateSend",
      title: "shortcuts.actions.chatAlternateSend",
      group: "shortcuts.groups.chat",
      fixed: [{ code: "Enter", modifiers: ["primary"] as const }],
    },
    {
      id: "chat.stop",
      title: "shortcuts.actions.chatStop",
      group: "shortcuts.groups.chat",
      fixed: [{ code: "Escape", modifiers: [] }],
      keys: ["Esc", "Esc"],
    },
  ];
}
