import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCardComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { AgentChatToolCallState } from '../../../shared/types';
import { HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessChatPlanTableComponent } from '../plan-table/plan-table.component';
import { chatPlanSteps } from '../plan-table/plan-table.model';
import { chatToolTheme } from './theme';
import { HARNESS_CHAT_AGENTS } from '../../tokens/agent-mentions.tokens';
import type { IChatToolTheme } from './theme';

let chatToolSequence = 0;

/** Row presentation kind of a tool call in the conversation body. */
export type ChatToolRowKind = 'shell' | 'edit' | 'read' | 'search' | 'subagent' | 'generic';

/** Added and removed lines extracted from an edit tool call. */
export interface ChatToolDiff {
  /** File path the edit targets, or an empty string when unknown. */
  path: string;
  /** Added lines, without the leading marker. */
  added: string[];
  /** Removed lines, without the leading marker. */
  removed: string[];
  /** Number of added lines. */
  addedCount: number;
  /** Number of removed lines. */
  removedCount: number;
}

const SHELL_TOOL_NAMES = new Set(['shell', 'bash_persistent', 'pty']);
const EDIT_TOOL_NAMES = new Set(['fs_write', 'fs_edit', 'str_replace', 'apply_patch']);
const READ_TOOL_NAMES = new Set(['fs_read', 'fs_meta', 'fs_list']);
const SEARCH_TOOL_NAMES = new Set(['grep', 'glob', 'web_search']);
const SUBAGENT_TOOL_NAMES = new Set(['subagent_spawn', 'subagent_fork', 'pstack_subagent', 'task_talk', 'task_code']);
/** Tools that ask another agent and answer at once: a succeeded call says "Asked". */
const ASK_TOOL_NAMES = new Set(['task_talk', 'task_code']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

/** Normalizes tool arguments that may arrive as an object or as a JSON-encoded string. */
function parsedInput(input: unknown): Record<string, unknown> {
  if (isRecord(input)) return input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        return isRecord(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
  }
  return {};
}

function splitDiffLines(value: unknown): string[] {
  if (typeof value !== 'string' || value.length === 0) return [];
  const lines = value.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Classifies a tool name into the row presentation kind.
 *
 * @param name - Tool name from the message part.
 * @returns The row kind used for the icon, label and expanded body.
 */
export function chatToolKind(name: string): ChatToolRowKind {
  const value = (name ?? '').toLowerCase();
  if (SHELL_TOOL_NAMES.has(value)) return 'shell';
  if (EDIT_TOOL_NAMES.has(value)) return 'edit';
  if (READ_TOOL_NAMES.has(value)) return 'read';
  if (SEARCH_TOOL_NAMES.has(value)) return 'search';
  if (SUBAGENT_TOOL_NAMES.has(value) || value.startsWith('subagent_')) return 'subagent';
  return 'generic';
}

/**
 * Extracts the primary target shown after the tool label.
 *
 * @param name - Tool name.
 * @param input - Tool arguments.
 * @returns The command, path, query or prompt, or an empty string.
 */
export function chatToolTarget(name: string, input: unknown): string {
  const record = parsedInput(input);
  switch (chatToolKind(name)) {
    case 'shell': {
      const argv = Array.isArray(record['argv']) ? record['argv'].filter((item): item is string => typeof item === 'string') : [];
      return argv.length ? argv.join(' ') : stringField(record, 'command') || stringField(record, 'action');
    }
    case 'edit':
    case 'read':
      return stringField(record, 'path');
    case 'search':
      return (
        stringField(record, 'query') ||
        stringField(record, 'pattern') ||
        stringField(record, 'path') ||
        stringField(record, 'url')
      );
    case 'subagent':
      return stringField(record, 'prompt') || stringField(record, 'label');
    default: {
      for (const value of Object.values(record)) {
        if (typeof value === 'string' && value.length > 0) return value;
      }
      return '';
    }
  }
}

/**
 * Extracts the file path of an edit tool call.
 *
 * @param name - Tool name.
 * @param input - Tool arguments.
 * @returns The targeted path, or an empty string for non-edit calls.
 */
export function chatToolEditPath(name: string, input: unknown): string {
  if (chatToolKind(name) !== 'edit') return '';
  return chatToolDiff(name, input).path;
}

/**
 * Builds the added and removed lines of an edit tool call.
 *
 * @param name - Tool name.
 * @param input - Tool arguments.
 * @returns The diff data shown in the row body and counted in the tool group summary.
 */
export function chatToolDiff(name: string, input: unknown): ChatToolDiff {
  const record = parsedInput(input);
  const lower = (name ?? '').toLowerCase();
  let path = stringField(record, 'path');
  let added: string[] = [];
  let removed: string[] = [];
  if (lower === 'fs_write') {
    added = splitDiffLines(record['content']);
  } else if (lower === 'fs_edit') {
    removed = splitDiffLines(record['old_string']);
    added = splitDiffLines(record['new_string']);
  } else if (lower === 'str_replace') {
    removed = splitDiffLines(record['old_str']);
    added = splitDiffLines(record['new_str']);
  } else if (lower === 'apply_patch') {
    const patch = typeof record['input'] === 'string' ? record['input'] : '';
    for (const line of splitDiffLines(patch)) {
      if (line.startsWith('*** Update File:') || line.startsWith('*** Add File:')) {
        path = line.slice(line.indexOf(':') + 1).trim();
        continue;
      }
      if (line.startsWith('+++ ')) {
        path = line.slice(4).trim().replace(/^b\//, '');
        continue;
      }
      if (line.startsWith('--- ') || line.startsWith('*** ')) continue;
      if (line.startsWith('+')) added.push(line.slice(1));
      else if (line.startsWith('-')) removed.push(line.slice(1));
    }
  }
  return {
    path,
    added,
    removed,
    addedCount: added.length,
    removedCount: removed.length,
  };
}

/**
 * Formats a tool payload for the row body: parses JSON strings when possible.
 *
 * @param value - Tool arguments, output or error.
 * @returns Pretty-printed JSON, raw text or an empty string.
 */
export function formatToolValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return value;
      }
    }
    return value;
  }
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function outputText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Label of a settled delegation result, which carries the called agent's name. */
function subagentResultName(value: unknown): string {
  if (typeof value === 'string') {
    const match = value.match(/^provider:\s*[^\n]*;\s*depth:\s*\d+;\s*label:\s*(.+)$/m);
    return match?.[1]?.trim() ?? '';
  }
  if (isRecord(value)) {
    const label = stringField(value, 'label');
    if (label) return label;
    const meta = value['meta'];
    if (isRecord(meta)) {
      const nested = stringField(meta, 'label');
      if (nested) return nested;
    }
    const content = stringField(value, 'content');
    if (content) return subagentResultName(content);
  }
  return '';
}

/**
 * Collapsible tool-call card or inline conversation row showing the tool name, lifecycle state, and input/output/error payloads.
 * The row is the borderless line of the chat (`ui/theme/line.ts`) that opens an `ngx-decaf-card`.
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-tool',
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfCardComponent, DcfIconComponent, DcfHarnessChatIconComponent, DcfHarnessChatPlanTableComponent, TranslatePipe, HarnessInnerAriaDirective],
  templateUrl: './tool.component.html',
  styleUrl: './tool.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatToolComponent implements IDecafComponent {
  /** Optional theme override merged over {@link chatToolTheme}. */
  readonly theme = input<Partial<IChatToolTheme>>();
  /** Effective theme map: component default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatToolTheme>(() =>
    mergeTheme<IChatToolTheme>(chatToolTheme, this.theme())
  );
  /** Presentation mode: the original collapsible card or the conversation-body row. */
  readonly variant = input<'card' | 'row'>('card');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly agentSource = inject(HARNESS_CHAT_AGENTS, { optional: true });
  readonly name = input('');
  readonly title = input<string | null>(null);
  readonly state = input<AgentChatToolCallState>('input-available');
  readonly toolInput = input<unknown>(undefined);
  readonly toolOutput = input<unknown>(undefined);
  readonly error = input<string | null>(null);
  readonly open = input(false);
  /** Whether the host takes the reader to the conversation of an asked agent. */
  readonly canOpenTalk = input(false);
  // Public event name is already in use.
  readonly toggle = output<boolean>();
  /** Emits the task id of an asked agent whose conversation the host opens. */
  readonly openTalk = output<string>();
  readonly className = input('');
  readonly uid = input('');
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  /** Fallback id of this instance, so that each row names its own card. */
  private readonly sequence = ++chatToolSequence;
  readonly contentId = computed(() => `${this.uid() || `dcf-chat-tool-${this.sequence}`}--details`);
  readonly expanded = linkedSignal(() => this.open());
  readonly hasInput = computed(() => this.toolInput() !== undefined);
  readonly hasOutput = computed(() => this.toolOutput() !== undefined);
  readonly busy = computed(() => this.state() === 'input-streaming');
  readonly resolvedState = computed<AgentChatToolCallState>(() =>
    this.resolvedTheme().state[this.state()] ? this.state() : 'input-available'
  );
  readonly tone = computed(() => {
    switch (this.resolvedState()) {
      case 'output-available':
        return 'success';
      case 'output-error':
        return 'error';
      case 'output-denied':
        return 'denied';
      default:
        return 'pending';
    }
  });
  readonly toneClass = computed(() => this.resolvedTheme().tone[this.resolvedState()]);
  readonly statusIcon = computed(() => this.resolvedTheme().statusIcon[this.resolvedState()]);
  readonly elementClass = computed(() =>
    `${this.resolvedTheme().root} ${this.resolvedTheme().state[this.resolvedState()]} ${this.className()}`.trim()
  );
  /** Row presentation kind of the tool name. */
  readonly rowKind = computed<ChatToolRowKind>(() => chatToolKind(this.name()));
  /** Row lifecycle status derived from the card state. */
  readonly rowStatus = computed<'running' | 'succeeded' | 'failed'>(() => {
    const state = this.resolvedState();
    if (state === 'output-available') return 'succeeded';
    if (state === 'output-error' || state === 'output-denied') return 'failed';
    return 'running';
  });
  /** Icon name shown by the row: a spinner while running, otherwise the kind glyph. */
  readonly rowIconName = computed<string>(() => {
    if (this.rowStatus() === 'running') return 'loader';
    switch (this.rowKind()) {
      case 'shell':
        return 'terminal';
      case 'edit':
        return 'file-edit';
      case 'read':
        return 'file';
      case 'search':
        return 'search';
      case 'subagent':
        return 'bot';
      default:
        return 'tool';
    }
  });
  /** Translation key of the row label, or `null` when the raw tool name is shown. */
  readonly rowLabelKey = computed<string | null>(() => {
    switch (this.rowKind()) {
      case 'shell':
        return 'harness.workspace.tools.label.shell';
      case 'edit':
        return 'harness.workspace.tools.label.edit';
      case 'read':
        return 'harness.workspace.tools.label.read';
      case 'search':
        return 'harness.workspace.tools.label.search';
      default:
        return null;
    }
  });
  /** Primary target text shown after the row label. */
  readonly rowTarget = computed<string>(() => chatToolTarget(this.name(), this.toolInput()));
  /** Command text shown in an expanded shell row. */
  readonly commandText = computed<string>(() => {
    const record = parsedInput(this.toolInput());
    const argv = Array.isArray(record['argv']) ? record['argv'].filter((item): item is string => typeof item === 'string') : [];
    return argv.length ? argv.join(' ') : stringField(record, 'command') || stringField(record, 'action');
  });
  /** Tool output rendered in the row body. */
  readonly outputText = computed<string>(() => outputText(this.toolOutput()));
  /** Diff lines of an edit tool row. */
  readonly diff = computed<ChatToolDiff>(() => chatToolDiff(this.name(), this.toolInput()));
  /** JSON-formatted arguments for the generic and subagent row bodies. */
  readonly argumentsText = computed<string>(() => formatToolValue(this.toolInput()));
  /** JSON-formatted result for the generic and subagent row bodies; the error of a failed call has its own block. */
  readonly resultText = computed<string>(() => formatToolValue(this.toolOutput()));
  /** Steps of a todo call that ended well, or `null` when the card shows the JSON. */
  readonly planSteps = computed(() =>
    this.rowStatus() === 'succeeded'
      ? chatPlanSteps(this.name(), parsedInput(this.toolInput()), parsedInput(this.toolOutput()))
      : null
  );
  /** Agent name shown by a subagent row: the result, else the `agent` argument resolved by the chat source, else its label; a `task_code` without an `agent` takes the `agent` of its answer. */
  readonly subagentName = computed<string>(() => {
    const fromResult = subagentResultName(this.toolOutput());
    if (fromResult) return fromResult;
    const record = parsedInput(this.toolInput());
    let callName = stringField(record, 'agent');
    if (!callName && (this.name() ?? '').toLowerCase() === 'task_code') {
      callName = stringField(parsedInput(this.toolOutput()), 'agent');
    }
    if (callName) {
      const agent = this.agentSource
        ?.agents()
        .find((candidate) => candidate.callName === callName);
      return agent?.name ?? callName;
    }
    return stringField(record, 'label') || this.name();
  });
  /** Task brief shown by a subagent row: `prompt`, else `message`, else `title`. */
  readonly subagentTask = computed<string>(() => {
    const record = parsedInput(this.toolInput());
    return stringField(record, 'prompt') || stringField(record, 'message') || stringField(record, 'title');
  });
  /** Accessible name of the row trigger; a subagent row names the agent and its task. */
  readonly rowAriaLabel = computed<string>(() => {
    if (this.rowKind() === 'subagent') {
      return [this.subagentName(), this.subagentTask()].filter(Boolean).join(' ');
    }
    return this.name() + (this.rowTarget() ? ' ' + this.rowTarget() : '');
  });
  /** Task id of an asked agent whose conversation can be opened, or `null`. */
  readonly talkTaskId = computed<string | null>(() => {
    if (this.rowKind() !== 'subagent' || this.rowStatus() === 'failed') return null;
    const taskId = parsedInput(this.toolOutput())['taskId'];
    return typeof taskId === 'string' && taskId.length > 0 ? taskId : null;
  });
  /** Translation key of the subagent row status: a succeeded talk says "Asked". */
  readonly subagentStatusKey = computed<string>(() => {
    if (this.rowStatus() === 'succeeded') {
      return ASK_TOOL_NAMES.has((this.name() ?? '').toLowerCase())
        ? 'harness.workspace.tools.status.asked'
        : 'harness.workspace.tools.status.done';
    }
    if (this.rowStatus() === 'failed') return 'harness.workspace.tools.status.failed';
    return 'harness.workspace.tools.running';
  });

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect(() => {
      const callName = stringField(parsedInput(this.toolInput()), 'agent');
      if (!callName || !this.agentSource || this.agentSource.loaded()) return;
      void this.agentSource.load().catch(() => undefined);
    });
  }

  handleToggle(): void {
    this.expanded.set(!this.expanded());
    this.toggle.emit(this.expanded());
  }
  /** Emits the task id of the asked agent when the host offers to open its conversation. */
  handleOpenTalk(): void {
    const taskId = this.talkTaskId();
    if (taskId && this.canOpenTalk()) this.openTalk.emit(taskId);
  }
  stringify(value: unknown): string {
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      return String(value);
    }
  }
}
