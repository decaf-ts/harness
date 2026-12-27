import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  TemplateRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfFileInputComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  NgxMediaService,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { AgentChatAttachmentRejection } from '../../../shared/types';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { HarnessInnerAriaDirective, validateImageForUpload } from '@decaf-ts/harness-core/ui/common';
import { chatAttachmentInputTheme } from './theme';
import type { IChatAttachmentInputTheme } from './theme';

const DEFAULT_ACCEPT = [
  'image/*',
  'text/*',
  'application/json',
  'application/pdf',
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.pdf',
];

/** Element of one chat; what happens inside it belongs to that chat. */
const CHAT_ELEMENT = 'ngx-decaf-harness-chat';

const PASTE_CONTROLS = [
  'input',
  'textarea',
  'select',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="textbox"]',
].join(', ');

const GLOBAL_PASTE_EXCLUDED = [
  'dialog',
  '[role="dialog"]',
  '[aria-modal="true"]',
  'ion-modal',
  'ion-popover',
  'ngx-decaf-harness-terminal',
  '[data-testid="terminal"]',
  '.xterm',
  'ngx-decaf-harness-file-editor',
  '[data-testid="workspace-files-document"]',
  '[data-testid="workspace-files-editor-bar"]',
  '[data-testid="harness-file-preview-surface"]',
  '.cm-editor',
  '.monaco-editor',
].join(', ');

/**
 * Validated file intake for the chat composer, including paste and drag/drop.
 * @summary With several chats on one page, what happens inside a chat is its own; what happens outside
 * every chat goes to the input that takes it ({@link takesOutside}, `globalPaste` for a paste).
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-attachment-input',
  standalone: true,
  templateUrl: './attachment-input.component.html',
  styleUrl: './attachment-input.component.scss',
  imports: [CommonModule, DcfButtonComponent, DcfFileInputComponent, DcfTranslatePipe, DcfHarnessChatIconComponent, HarnessInnerAriaDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatAttachmentInputComponent implements IDecafComponent, AfterViewInit {
  readonly theme = input<Partial<IChatAttachmentInputTheme>>();
  protected readonly resolvedTheme = computed<IChatAttachmentInputTheme>(() =>
    mergeTheme<IChatAttachmentInputTheme>(chatAttachmentInputTheme, this.theme())
  );
  /** Glyph size of the attach trigger in pixels; the workspace chat passes 14. */
  readonly iconSize = input<number>(20);
  /** Whether the paste-hint paragraph renders; false omits it from the DOM. */
  readonly showHint = input<boolean>(true);
  readonly uid = input<string>(generateRandomValue());
  readonly locale = model<string>('en');
  readonly refreshing = model(false);
  readonly enableDarkMode = input<boolean>(true);
  readonly className = input<string>('');
  readonly ariaLabel = input<string | undefined>(undefined);
  /** Translation key of the trigger tooltip/title. */
  readonly tooltip = input<string>('component.agent.attachment_input.add');
  readonly accept = input<string[]>([...DEFAULT_ACCEPT]);
  readonly multiple = input<boolean>(true);
  readonly disabled = input<boolean>(false);
  readonly globalPaste = input<boolean>(false);
  /** Whether a file dropped or dragged outside every chat is for this input. */
  readonly takesOutside = input<boolean>(true);
  /**
   * CSS selector of the container whose own editable controls still accept a global
   * file paste (the composer the input belongs to); other editable fields stay excluded.
   */
  readonly pasteAllow = input<string | undefined>(undefined);
  readonly maxSize = input<number | null>(null);
  readonly filesSelected = output<File[]>();
  readonly rejected = output<AgentChatAttachmentRejection[]>();
  // Kept for API compatibility.
  readonly error = output<string>();
  readonly dragging = signal(false);
  /** The sign shown while a file is dragged; whoever hides the button draws it where it can be seen. */
  readonly dropSign = viewChild.required<TemplateRef<unknown>>('dropSign');
  readonly rejectedCount = signal(0);
  /** Why the last rejected selection was refused, so its message is specific. */
  readonly rejectedReason = signal<AgentChatAttachmentRejection['reason'] | null>(null);
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`.trim());
  readonly acceptAttr = computed(() => this.accept().join(','));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly media = inject(NgxMediaService);
  private dragDepth = 0;
  private validationSequence = 0;
  private readonly errorKey = 'component.agent.attachment_input.invalid_type';
  private readonly seenFileEvents = new WeakSet<Event>();

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.media.isDarkModeSignal();
      untracked(() => this.media.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  /** Keeps the library's hidden native file input out of the tab order. */
  ngAfterViewInit(): void {
    const input = this.host.nativeElement.querySelector<HTMLInputElement>(
      'input[type="file"]'
    );
    if (input) input.tabIndex = -1;
  }

  openPicker(event: Event): void {
    event.preventDefault();
    if (this.disabled()) return;
    this.host.nativeElement.querySelector<HTMLInputElement>('input[type="file"]')?.click();
  }

  onFileInputChange(event: Event): void {
    if (this.seenFileEvents.has(event)) return;
    this.seenFileEvents.add(event);
    const input = event.target as HTMLInputElement;
    this.processFiles(input.files);
    input.value = '';
  }

  @HostListener('window:dragenter', ['$event'])
  onWindowDragEnter(event: DragEvent): void {
    if (this.disabled() || !hasFiles(event)) return;
    this.dragDepth += 1;
    this.dragging.set(this.takesFiles(event.target));
  }

  @HostListener('window:dragover', ['$event'])
  onWindowDragOver(event: DragEvent): void {
    if (this.disabled() || !hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.dragging.set(this.takesFiles(event.target));
  }

  @HostListener('window:dragleave', ['$event'])
  onWindowDragLeave(_event?: DragEvent): void {
    if (this.disabled()) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (!this.dragDepth) this.dragging.set(false);
  }

  @HostListener('window:drop', ['$event'])
  onWindowDrop(event: DragEvent): void {
    if (this.disabled()) return;
    event.preventDefault();
    this.dragDepth = 0;
    this.dragging.set(false);
    if (hasFiles(event) && this.takesFiles(event.target)) this.processFiles(event.dataTransfer?.files ?? null);
  }

  @HostListener('document:paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    if (this.disabled()) return;
    const target = event.target as Node | null;
    const insideHost = !!target && this.host.nativeElement.contains(target);
    if (!insideHost) {
      const chat = this.chatOf(target);
      if (chat === 'other' || (chat === 'none' && !this.globalPaste())) return;
      if (this.pasteBlockedByTarget(target)) return;
    }
    const files = event.clipboardData?.files ?? null;
    if (!files?.length) return;
    event.preventDefault();
    this.processFiles(files);
  }

  /** Whether `target` is in the chat of this input, in another one, or in no chat. */
  private chatOf(target: EventTarget | null): 'own' | 'other' | 'none' {
    const node = target as Node | null;
    const element = node instanceof Element ? node : (node?.parentElement ?? null);
    const chat = element?.closest(CHAT_ELEMENT);
    if (!chat) return 'none';
    return chat === this.host.nativeElement.closest(CHAT_ELEMENT) ? 'own' : 'other';
  }

  /** Whether a file dragged over or dropped on `target` is for this input. */
  private takesFiles(target: EventTarget | null): boolean {
    const chat = this.chatOf(target);
    return chat === 'own' || (chat === 'none' && this.takesOutside());
  }

  /** Whether a document-level file paste belongs to another control, dialog, terminal or editor. */
  private pasteBlockedByTarget(target: Node | null): boolean {
    if (!(target instanceof Element)) return false;
    if (target.closest(GLOBAL_PASTE_EXCLUDED) !== null) return true;
    if (target.closest(PASTE_CONTROLS) === null) return false;
    const allow = this.pasteAllow();
    return !allow || target.closest(allow) === null;
  }

  /** Translation key of the current rejection alert. */
  rejectionMessageKey(): string {
    if (this.rejectedReason() === 'size') return 'component.agent.attachment_input.invalid_size';
    if (this.rejectedReason() === 'image') return 'component.agent.attachment_input.invalid_image';
    return this.errorKey;
  }

  async processFiles(files: FileList | File[] | null): Promise<void> {
    if (this.disabled() || !files) return;
    const sequence = ++this.validationSequence;
    const selected = Array.from(files).slice(0, this.multiple() ? undefined : 1);
    const accepted: File[] = [];
    const rejected: AgentChatAttachmentRejection[] = [];
    for (const file of selected) {
      const reason = this.rejectReason(file);
      if (reason) {
        rejected.push({ name: file.name, mime: file.type || 'application/octet-stream', size: file.size, reason });
        continue;
      }
      if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
        try {
          await validateImageForUpload(file);
        } catch {
          rejected.push({
            name: file.name,
            mime: file.type || 'application/octet-stream',
            size: file.size,
            reason: 'image',
          });
          continue;
        }
      }
      accepted.push(file);
    }
    if (sequence !== this.validationSequence || this.disabled()) return;
    this.rejectedCount.set(rejected.length);
    if (accepted.length) this.filesSelected.emit(accepted);
    if (rejected.length) {
      const reason = rejected.some((entry) => entry.reason === 'size')
        ? 'size'
        : rejected.some((entry) => entry.reason === 'image')
          ? 'image'
          : 'mime';
      this.rejectedReason.set(reason);
      this.rejected.emit(rejected);
      this.error.emit(this.rejectionMessageKey());
    } else {
      this.rejectedReason.set(null);
    }
  }

  rejectReason(file: File): AgentChatAttachmentRejection['reason'] | null {
    if (this.maxSize() !== null && file.size > this.maxSize()!) return 'size';
    const mime = file.type || 'application/octet-stream';
    return this.accept().some((pattern) => matchesAccept(pattern, mime, file.name)) ? null : 'mime';
  }
}

function matchesAccept(pattern: string, mime: string, name: string): boolean {
  const normalized = pattern.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === '*/*' || normalized === '*') return true;
  if (normalized.startsWith('.')) return name.toLowerCase().endsWith(normalized);
  const actual = mime.toLowerCase();
  return normalized.endsWith('/*') ? actual.startsWith(normalized.slice(0, -1)) : actual === normalized;
}

function hasFiles(event: DragEvent): boolean {
  if (!event?.dataTransfer) return false;
  const types = Array.from(event.dataTransfer.types ?? []);
  return types.includes('Files') || (event.dataTransfer.files?.length ?? 0) > 0;
}
