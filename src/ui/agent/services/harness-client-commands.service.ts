/**
 * @module for-angular/agent/services/harness-client-commands.service
 * @description Slash commands that live entirely in the client.
 * @summary A plugin UI registers a `/name` whose behaviour is a popup select or
 * a client action; the chat menu merges them with the host catalogue. Nothing
 * of such a command reaches the server or the session log.
 */
import { Injectable, signal } from '@angular/core';
import { HarnessError } from '@decaf-ts/harness/shared';
import type { HarnessCommandPopupOption } from '../components/harness-command-popup-select/harness-command-popup-select.component';

/** The session a client command was invoked in. */
export interface HarnessClientCommandContext {
  readonly sessionId: string | null;
}

/** Behaviour of a client command: a popup of options, or one callback. */
export type HarnessClientCommandUi =
  | {
      readonly kind: 'popupSelect';
      /** Loads the rows; a thrown error's message is shown in the popup. */
      options(
        context: HarnessClientCommandContext
      ): Promise<readonly HarnessCommandPopupOption[]>;
      onSelect(
        option: HarnessCommandPopupOption,
        context: HarnessClientCommandContext
      ): void | Promise<void>;
    }
  | {
      readonly kind: 'action';
      run(context: HarnessClientCommandContext): void;
    };

/** One client-owned command. */
export interface HarnessClientCommand {
  /** Command name without the leading slash. */
  readonly name: string;
  /** Localized row title, read on every menu build; the name when absent. */
  label?(): string;
  /** Localized row description. */
  description?(): string;
  /** Icon sprite glyph of the row. */
  readonly icon?: string;
  readonly ui: HarnessClientCommandUi;
}

/**
 * @description Registry of client slash commands
 * @class DcfHarnessClientCommandsService
 * @category Agent
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessClientCommandsService {
  private readonly entries = signal<readonly HarnessClientCommand[]>([]);

  /** Registered commands, in registration order. */
  readonly commands = this.entries.asReadonly();

  /**
   * @description Add a client command
   * @param {HarnessClientCommand} command - name, copy and behaviour.
   * @return {function(): void} disposer removing this command.
   * @throws {HarnessError} when the name is already registered.
   */
  register(command: HarnessClientCommand): () => void {
    if (this.entries().some((entry) => entry.name === command.name)) {
      throw new HarnessError(
        `Client command "/${command.name}" is already registered`,
        'ClientCommandConflictError',
        409
      );
    }
    this.entries.update((entries) => [...entries, command]);
    return () =>
      this.entries.update((entries) =>
        entries.filter((entry) => entry !== command)
      );
  }
}
