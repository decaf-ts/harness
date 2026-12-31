import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  Dynamic,
  NgxMediaService,
  NgxTranslateService,
  generateRandomValue,
  getNgxToast,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { DcfHarnessGenUiBlockComponent, DcfHarnessGenUiFenceComponent } from '@decaf-ts/harness-genui/ui';
import {
  genuiTextBlockId,
  isGenuiSpec,
  splitGenuiFences,
  type GenuiRenderContext,
  type GenuiSpec,
} from '@decaf-ts/harness-genui/ui';
import { resolveWorkspaceFileLink } from '@decaf-ts/harness/shared';
import type {
  AgentChatAttachment,
  AgentChatAttachmentPart,
  AgentChatCodePart,
  AgentChatMessageAuthor,
  AgentChatMessagePart,
  AgentChatReasoningPart,
  AgentChatRole,
  AgentChatTextPart,
  AgentChatToolPart,
  AgentChatVisibilityMode,
} from '../../../shared/types';
import { DcfHarnessChatCodeBlockComponent, type IChatCodeBlockTheme } from '@decaf-ts/harness-core/ui';
import { DcfHarnessChatToolComponent, chatToolEditPath, chatToolKind } from '../tool/tool.component';
import type { IChatToolTheme } from '../tool/theme';
import {
  DcfHarnessComposerInsertService,
  HARNESS_WORKSPACE_PAGE,
  HarnessInnerAriaDirective,
  isPluginActive,
} from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessMarkdownComponent, type IHarnessMarkdownTheme } from '@decaf-ts/harness-core/ui/markdown';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessChatReasoningComponent } from '../reasoning/reasoning.component';
import { DcfHarnessChatReferenceTextComponent } from '../reference-text/reference-text.component';
import { hasReferenceTokens } from '../reference-text/reference-tokens';
import { DcfHarnessChatSkillRowComponent } from '../skill-row/skill-row.component';
import { chatMessageTheme } from './theme';
import type { IChatMessageTheme } from './theme';

/** Options accepted by {@link formatMessageTimestamp}. */
export interface FormatMessageTimestampOptions {
  /** Reference instant used to classify the timestamp as today or yesterday; defaults to now. */
  now?: Date;
  /** BCP 47 locale tag used for the date and 24-hour time format. */
  locale?: string;
  /** Localized word shown before the time for a yesterday timestamp; defaults to `Yesterday`. */
  yesterday?: string;
}

/** Formats one instant as `HH:MM`, `Yesterday · HH:MM` or a localized date and time. */
function clockTime(date: Date, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Formats a message timestamp for display in the conversation body.
 *
 * @param value - ISO timestamp string, or a missing value.
 * @param [options] - Clock, locale and translated yesterday label overrides.
 * @returns `HH:MM` for today, `Yesterday · HH:MM` for yesterday, the localized date and time
 * for older instants, or `''` when the value is missing or unparsable.
 */
export function formatMessageTimestamp(
  value: string | null | undefined,
  options: FormatMessageTimestampOptions = {}
): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = options.now ?? new Date();
  const sameDay = (left: Date, right: Date): boolean =>
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate();
  if (sameDay(date, now)) return clockTime(date, options.locale);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return `${options.yesterday ?? 'Yesterday'} · ${clockTime(date, options.locale)}`;
  }
  return new Intl.DateTimeFormat(options.locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** One rendered entry of a message: a part or a folded tool group. */
export type ChatMessageRenderRow =
  | { kind: 'part'; part: AgentChatMessagePart; key: string }
  | { kind: 'toolGroup'; parts: AgentChatToolPart[]; key: string };

/** Single chat message: role avatar/label, text content, nested message parts (text, attachments, tools, reasoning, code), and an optional action list. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-message',
  templateUrl: './message.component.html',
  styleUrl: './message.component.scss',
  imports: [
    DcfHarnessChatIconComponent,
    DcfHarnessChatReasoningComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessMarkdownComponent,
    DcfHarnessChatToolComponent,
    DcfButtonComponent,
    DcfHarnessChatReferenceTextComponent,
    DcfHarnessChatSkillRowComponent,
    DcfHarnessGenUiFenceComponent,
    DcfHarnessGenUiBlockComponent,
    CommonModule,
    TranslatePipe,
    HarnessInnerAriaDirective,
  ],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatMessageComponent implements IDecafComponent {
  /** Optional theme override merged over {@link chatMessageTheme}. */
  readonly theme = input<Partial<IChatMessageTheme>>();
  /** Effective theme map: component default merged with the `theme` override. */
  readonly resolvedTheme = computed<IChatMessageTheme>(() =>
    mergeTheme<IChatMessageTheme>(chatMessageTheme, this.theme())
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly translateService = inject(TranslateService, { optional: true });
  private readonly translate = inject(NgxTranslateService, { optional: true });
  private readonly workspacePage = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly composerInsert = inject(DcfHarnessComposerInsertService, { optional: true });
  /** Author role driving the avatar and default styling. */
  readonly role = input<AgentChatRole>('assistant');
  /** Plain text content of the message. */
  readonly content = input<string>('');
  /** ISO timestamp rendered under the message. */
  readonly createdAt = input<string | null>(null);
  /** Visibility mode of the meta timestamp: `always` (default), `hover`/focus, or `never`. */
  readonly timestampMode = input<AgentChatVisibilityMode>('always');
  /** Attachments attached directly to the message. */
  readonly attachments = input<AgentChatAttachment[]>([]);
  /** Structured parts rendered in order inside the message. */
  readonly parts = input<AgentChatMessagePart[]>([]);
  /** Action ids offered for the message. */
  readonly actions = input<string[]>([]);
  /** Whether the message is still streaming. */
  readonly streaming = input<boolean>(false);
  /** Whether the message is queued and not yet rendered as final. */
  readonly pending = input<boolean>(false);
  /** Whether the answer was cut short by a stop and kept as interrupted. */
  readonly interrupted = input<boolean>(false);
  /** Whether the role/avatar header row is rendered; defaults to the original layout. */
  readonly showMeta = input<boolean>(true);
  /** Whether inline reasoning parts are omitted; defaults to rendering them. */
  readonly hideReasoning = input<boolean>(false);
  /** Whether text content is rendered through the shared markdown renderer; defaults to plain text. */
  readonly renderMarkdown = input<boolean>(false);
  /** Optional markdown theme forwarded to the renderer when `renderMarkdown` is on. */
  readonly markdownTheme = input<Partial<IHarnessMarkdownTheme>>();
  /** Optional theme of the code blocks inside the markdown text. */
  readonly codeBlockTheme = input<Partial<IChatCodeBlockTheme>>();
  /** Whether the host takes the reader to the conversation of an asked agent. */
  readonly canOpenTalk = input<boolean>(false);
  /** Emits the task id of an asked agent whose conversation the host opens. */
  readonly openTalk = output<string>();
  /** Opt-in: folds consecutive tool parts into a summary row and renders each tool as a row. */
  readonly groupTools = input<boolean>(false);
  /**
   * How much of the tool calls shows at first: `standard` folds settled groups, `detailed` lists
   * their rows and `verbose` also opens each row. A group or row the reader toggles stays so.
   */
  readonly toolDetail = input<'standard' | 'detailed' | 'verbose'>('standard');
  /** Optional tool-row theme forwarded to the tool row components. */
  readonly toolTheme = input<Partial<IChatToolTheme>>();
  /** Avatar display mode. */
  readonly avatar = input<'default' | 'none'>('default');
  /** Explicit avatar icon override. */
  readonly avatarIcon = input<string | null>(null);
  /** Optional role label override. */
  readonly roleLabel = input<string | null>(null);
  /** Agent that wrote the answer in a room; draws the conversation action of its task. */
  readonly author = input<AgentChatMessageAuthor | null>(null);
  /**
   * @description Conversation session id used as the GenUI action/provenance scope
   * @summary Forwarded into every {@link GenuiRenderContext} built by
   * {@link DcfHarnessChatMessageComponent.genuiContext}. That base context covers the
   * whole part; {@link DcfHarnessGenUiFenceComponent} derives one identity per GenUI fence
   * segment (a single fence keeps the base context unchanged), so inline blocks
   * and the session panel resolve the same interaction state and action
   * provenance.
   */
  readonly sessionId = input<string>('');
  readonly className = input('');
  readonly uid = input(`dcf-chat-message-${generateRandomValue()}`);
  readonly locale = model('');
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** Whether structured parts are present. */
  readonly hasParts = computed(() => this.parts().length > 0);
  /** Open state of each folded tool group, keyed by the group key. */
  readonly openGroups = signal<Record<string, boolean>>({});
  /**
   * Parts with consecutive non-skill tool calls folded when `groupTools` is on; a `skill`
   * call stays its own row and breaks the surrounding group.
   */
  readonly renderedParts = computed<Array<ChatMessageRenderRow>>(() => {
    const parts = this.parts();
    if (!this.groupTools()) {
      return parts.map((part, index) => ({
        kind: 'part' as const,
        part,
        key: `${index}:${part.id}`,
      }));
    }
    const rows: ChatMessageRenderRow[] = [];
    let index = 0;
    while (index < parts.length) {
      const part = parts[index];
      if (part.kind === 'tool' && !this.isSkill(part as AgentChatToolPart)) {
        const group: AgentChatToolPart[] = [];
        let cursor = index;
        while (
          cursor < parts.length &&
          parts[cursor].kind === 'tool' &&
          !this.isSkill(parts[cursor] as AgentChatToolPart)
        ) {
          group.push(parts[cursor] as AgentChatToolPart);
          cursor += 1;
        }
        if (group.length === 1) {
          rows.push({ kind: 'part', part, key: `${index}:${part.id}` });
        } else {
          rows.push({
            kind: 'toolGroup',
            parts: group,
            key: `group:${group[0].id}`,
          });
        }
        index = cursor;
        continue;
      }
      rows.push({ kind: 'part', part, key: `${index}:${part.id}` });
      index += 1;
    }
    return rows;
  });
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`);
  /** Whether the standalone attachment list is shown (no attachment part present). */
  readonly showsAttachmentList = computed(
    () => this.attachments().length > 0 && !this.parts().some((part) => part.kind === 'attachment')
  );
  /** Resolved avatar icon name for the role. */
  readonly avatarName = computed(() => {
    const override = this.avatarIcon();
    if (override) return override;
    switch (this.role()) {
      case 'user':
        return 'user';
      case 'assistant':
        return 'bot';
      case 'system':
        return 'info';
      case 'command':
        return 'terminal';
      default:
        return 'x';
    }
  });

  /**
   * @description Format one message timestamp for the conversation body
   * @summary Delegates to {@link formatMessageTimestamp}, using the active translation for
   * the yesterday word and the current locale for the date format.
   * @param {string | null | undefined} value ISO timestamp or a missing value.
   * @param {Date} [now] Reference instant; defaults to the current time.
   * @returns {string} The display string, or `''` when missing or unparsable.
   */
  formatTimestamp(value: string | null | undefined, now: Date = new Date()): string {
    const yesterdayKey = 'component.agent.message.yesterday';
    const translated = this.translate?.instant(yesterdayKey);
    const yesterday = translated && translated !== yesterdayKey ? translated : undefined;
    const current = this.translateService as { currentLang?: string } | null;
    return formatMessageTimestamp(value, {
      now,
      locale: this.locale() || current?.currentLang || undefined,
      ...(yesterday ? { yesterday } : {}),
    });
  }

  /** Visibility classes for the meta timestamp timed by {@link timestampMode}. */
  timestampModeClass(): string {
    switch (this.timestampMode()) {
      case 'hover':
        return 'opacity-0 transition-opacity duration-150 ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100 hover:opacity-100 motion-reduce:transition-none';
      case 'never':
        return 'hidden';
      default:
        return '';
    }
  }

  /** Narrows a message part to its text shape for the template. */
  asText(part: AgentChatMessagePart): AgentChatTextPart {
    return part as AgentChatTextPart;
  }

  /**
   * @description Whether a text part contains at least one `decaf-ui` fence
   * @summary Cheaply skips plain text (no triple backticks) before splitting
   * fences, then reports whether any segment parsed as GenUI. The template uses
   * this to choose the fence renderer over the plain text renderer.
   * @param {string} text The message part text.
   * @returns {boolean} `true` when at least one GenUI fence is present.
   */
  hasGenui(text: string): boolean {
    return text.includes('```') && splitGenuiFences(text).some((segment) => segment.kind === 'genui');
  }

  /** Narrows a message part to its attachment shape for the template. */
  asAttachment(part: AgentChatMessagePart): AgentChatAttachmentPart {
    return part as AgentChatAttachmentPart;
  }

  /** Narrows a message part to its tool shape for the template. */
  asTool(part: AgentChatMessagePart): AgentChatToolPart {
    return part as AgentChatToolPart;
  }

  /** Narrows a message part to its reasoning shape for the template. */
  asReasoning(part: AgentChatMessagePart): AgentChatReasoningPart {
    return part as AgentChatReasoningPart;
  }

  /** Narrows a message part to its code shape for the template. */
  asCode(part: AgentChatMessagePart): AgentChatCodePart {
    return part as AgentChatCodePart;
  }

  /**
   * @description Whether user-authored text contains file/folder/skill references
   * @summary Only user-authored text renders inline references — both for structured
   * text parts and for the plain `content` fallback of a message without parts; file
   * and folder mentions are typed coloured links and a skill stays a pill. Assistant
   * text is left as prose so a model that quotes `@path` is not mistaken for a real
   * workspace reference.
   * @param {string} text The message text.
   * @returns {boolean} `true` when the user text carries at least one reference.
   */
  hasReferences(text: string): boolean {
    return this.role() === 'user' && hasReferenceTokens(text);
  }

  /**
   * @description Whether a tool part is a skill invocation
   * @summary A `skill` call gets the dedicated, keyboard-operable skill row
   * instead of the generic tool card, and it always renders as its own row even when
   * `groupTools` folds the surrounding tool calls: it is never counted in a tool group
   * and ends any group it sits between.
   * @param {AgentChatToolPart} tool The tool part.
   * @returns {boolean} `true` for a skill invocation.
   */
  isSkill(tool: AgentChatToolPart): boolean {
    return tool.name === 'skill';
  }

  /**
   * @description Build the base GenUI render context for one inline part
   * @summary Text parts derive their block id from the completed GenUI fence
   * content ({@link genuiTextBlockId}) so persisted interaction state rehydrates
   * across live and replayed transcripts even when the part index drifts; parts
   * without a closed fence and non-text parts keep {@link AgentChatMessagePart.id}.
   * A single-fence part keeps this base context unchanged, while a multi-fence
   * part carries a suffix per fence segment, applied by {@link DcfHarnessGenUiFenceComponent}
   * through the segment-context helper, so each block's interaction state is unique.
   * @param {AgentChatMessagePart} part The part being rendered.
   * @returns {GenuiRenderContext} The base context for the inline fences.
   */
  genuiContext(part: AgentChatMessagePart): GenuiRenderContext {
    const blockId = (part.kind === 'text' ? genuiTextBlockId(part.text) : null) ?? part.id;
    return {
      sessionId: this.sessionId(),
      blockId,
      specId: `${blockId}:inline`,
    };
  }

  /**
   * @description Read the repaired spec carried by a `render_ui` tool result
   * @summary Accepts either a spec directly in `meta` or a spec under
   * `meta.presentationMeta`. Returns `null` when the tool carried no valid spec,
   * in which case the tool row renders without a presentation.
   * @param {AgentChatToolPart} tool The tool part.
   * @returns {GenuiSpec | null} The presentation spec, or `null`.
   */
  presentationSpec(tool: AgentChatToolPart): GenuiSpec | null {
    const meta = tool.meta;
    if (meta === null || typeof meta !== 'object') return null;
    if (isGenuiSpec(meta)) return meta;
    if (!('presentationMeta' in meta)) return null;
    const spec = (meta as { presentationMeta?: unknown }).presentationMeta;
    return isGenuiSpec(spec) ? spec : null;
  }

  /**
   * @description Whether a rendered row is a folded tool group
   * @param row - Row from {@link renderedParts}.
   * @returns `true` for a folded tool group.
   */
  isToolGroup(row: ChatMessageRenderRow): boolean {
    return row.kind === 'toolGroup';
  }

  /**
   * @description Extract the tool parts of a folded tool group row
   * @param row - Row from {@link renderedParts}.
   * @returns The grouped tool parts, or an empty array for a part row.
   */
  asGroupParts(row: ChatMessageRenderRow): AgentChatToolPart[] {
    return row.kind === 'toolGroup' ? row.parts : [];
  }

  /**
   * @description Extract the message part of a part row
   * @param row - Row from {@link renderedParts}.
   * @returns The part, or the first grouped part for a defensive fallback.
   */
  asPart(row: ChatMessageRenderRow): AgentChatMessagePart {
    return row.kind === 'part' ? row.part : row.parts[0];
  }

  /**
   * @description Map a decaf tool status to the tool component's state vocabulary
   * @param tool - Tool part.
   * @returns The matching `AgentChatToolCallState`.
   */
  toolPartState(tool: AgentChatToolPart): 'input-available' | 'output-available' | 'output-error' {
    if (tool.status === 'succeeded') return 'output-available';
    if (tool.status === 'failed') return 'output-error';
    return 'input-available';
  }

  /**
   * @description Whether a tool group is expanded
   * @summary Groups with a queued, running or failed tool stay open so the live or
   * failed row remains visible; a user toggle is kept for settled groups.
   * @param key - Group key from {@link renderedParts}.
   * @param parts - Grouped tool parts.
   * @returns `true` when the group list is shown.
   */
  isGroupOpen(key: string, parts: AgentChatToolPart[] = []): boolean {
    if (parts.some((part) => part.status === 'queued' || part.status === 'running' || part.status === 'failed')) {
      return true;
    }
    return this.openGroups()[key] ?? this.toolDetail() !== 'standard';
  }

  /**
   * @description Toggle a tool group between folded and expanded
   * @param key - Group key from {@link renderedParts}.
   * @param parts - Grouped tool parts.
   * @returns Nothing.
   */
  toggleGroup(key: string, parts: AgentChatToolPart[] = []): void {
    const open = this.isGroupOpen(key, parts);
    this.openGroups.update((current) => ({ ...current, [key]: !open }));
  }

  /**
   * @description Summary text of a folded tool group
   * @summary Renders the translated "Ran N tool calls" label plus the changed-file count when
   * at least one edit call succeeded in the group.
   * @param parts - Grouped tool parts.
   * @returns The visible and accessible summary text.
   */
  groupSummary(parts: AgentChatToolPart[]): string {
    const count = parts.length;
    const ranKey = 'harness.workspace.tools.ran';
    const translatedRan = this.translate?.instant(ranKey, { count });
    const ran =
      translatedRan && translatedRan !== ranKey
        ? translatedRan
        : `Ran ${count} tool calls`;
    const files = new Set<string>();
    for (const tool of parts) {
      if (tool.status !== 'succeeded') continue;
      if (chatToolKind(tool.name) !== 'edit') continue;
      files.add(chatToolEditPath(tool.name, tool.input) || tool.id);
    }
    if (files.size === 0) return ran;
    const key = files.size === 1 ? 'harness.workspace.tools.files_changed_one' : 'harness.workspace.tools.files_changed';
    const translatedFiles = this.translate?.instant(key, { count: files.size });
    const filesText =
      translatedFiles && translatedFiles !== key
        ? translatedFiles
        : `${files.size} ${files.size === 1 ? 'file' : 'files'} changed`;
    return `${ran} · ${filesText}`;
  }

  /** Tracks message parts by id. */
  trackPart(_: number, part: AgentChatMessagePart): string {
    return part.id;
  }

  /** Emits the task of the answer's author when the host opens the conversation of an asked agent. */
  handleOpenTalk(): void {
    const taskId = this.author()?.taskId;
    if (taskId && this.canOpenTalk()) this.openTalk.emit(taskId);

  }

  /**
   * Handles a Markdown link press: a file of the open workspace opens in the Files tab (at its line when
   * named), a file outside the workspace is refused with a warning, and any other address keeps the native link.
   * @param url - Link address as written in the Markdown.
   * @returns `true` when the link was taken and the browser must not follow it.
   */
  protected readonly handleMarkdownLink = (url: string): boolean => {
    if (/^(?:https?:\/\/|mailto:|#)/i.test(url)) return false;
    const link = resolveWorkspaceFileLink(url, this.workspacePath());
    if (link === undefined) return false;
    if (link.kind === 'outside') {
      this.warnFileOutsideWorkspace(link.path);
      return true;
    }
    if (isPluginActive('files')) {
      this.composerInsert?.openFile(
        link.path,
        link.line === undefined
          ? undefined
          : link.lineEnd === undefined
            ? { line: link.line }
            : { line: link.line, lineEnd: link.lineEnd }
      );
    }
    return true;
  };

  /** Folder of the workspace of this conversation (the pane's own, in the split view), or `''`. */
  private workspacePath(): string {
    const page = this.workspacePage;
    if (!page) return '';
    const id = page.activeWorkspaceId();
    return page.workspaces().find((workspace) => workspace.workspaceId === id)?.path ?? '';
  }

  /** Tells the reader that a link names a file outside the workspace of this conversation. */
  private warnFileOutsideWorkspace(path: string): void {
    const key = 'harness.chat.fileLink.outsideWorkspace';
    const translated = this.translateService?.instant(key, { path });
    const message =
      translated && translated !== key ? translated : `This file is not in this workspace: ${path}`;
    void getNgxToast().warn(message);
  }

  /** Serializes a tool payload for display, falling back to `String` on cyclic values. */
  stringify(value: unknown): string {
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      return String(value);
    }
  }

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }
}
