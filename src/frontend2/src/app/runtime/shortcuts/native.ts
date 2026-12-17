import type { ShortcutCommandId } from "./binding";
import type { ShortcutRevision } from "./persistence";

export type DesktopShortcutInput =
  | { readonly revision: ShortcutRevision; readonly kind: "menu"; readonly commandId: ShortcutCommandId }
  | {
      readonly revision: ShortcutRevision;
      readonly kind: "keyboard" | "iframe" | "webview";
      readonly frameName: string;
      readonly code: string;
      readonly secondCode?: string;
      readonly control: boolean;
      readonly alt: boolean;
      readonly shift: boolean;
      readonly meta: boolean;
      readonly repeat: boolean;
    };

export interface DesktopKeyboardApi {
  subscribe(listener: (input: DesktopShortcutInput) => void): () => void;
  closeWindow(revision: ShortcutRevision): Promise<void>;
}
