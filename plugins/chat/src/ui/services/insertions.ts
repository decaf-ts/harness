/**
 * @module harness-chat/ui/services/insertions
 * @description Puts the texts other parts publish (files, dictation) in the composer of one chat.
 */
import { Injector, afterNextRender, effect, inject } from "@angular/core";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import type { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import type { HarnessChatHost } from "../components/chat/host";

/**
 * @description Lends the caret and the sender of the chat on screen and writes each published text once
 * @summary A page kept behind lends nothing, takes no text and sends none. The text waits for a busy
 * composer and for the draft being shown in the same render, so it never replaces one. The submitter
 * sends through the host of the chat on screen, queued while a turn runs, leaving the draft alone.
 * Call it in an injection context.
 * @param {Function} host - host of the chat.
 * @param {Function} composer - its composer, once drawn.
 * @return {void}
 * @function followInsertions
 */
export function followInsertions(
  host: () => HarnessChatHost,
  composer: () => DcfHarnessChatComposerComponent | undefined
): void {
  const inserts = inject(DcfHarnessComposerInsertService);
  const injector = inject(Injector);
  effect((onCleanup) => {
    const target = composer();
    if (!target || !host().isOpen()) return;
    const stopCaret = inserts.registerCaret(() => ({
      sessionId: host().sessionId() ?? "",
      ...target.insertionPoint(),
    }));
    const stopSubmit = inserts.registerSubmit((text) => host().sendMessage(text));
    onCleanup(() => {
      stopCaret();
      stopSubmit();
    });
  });
  effect(() => {
    const request = inserts.request();
    const target = composer();
    if (!request || !target || !host().isOpen() || host().composerBusy()) return;
    afterNextRender(
      () => {
        if (inserts.request() !== request) return;
        // Consumed: a chat drawn later must not write it again.
        inserts.request.set(null);
        if (!request.at) target.insertAtCursor(request.text);
        else if (inserts.captureInsertion()?.sessionId === request.at.sessionId) {
          target.insertAtCursor(request.text, request.at);
        }
      },
      { injector }
    );
  });
}
