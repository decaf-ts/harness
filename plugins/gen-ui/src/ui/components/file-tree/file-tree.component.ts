import { NgStyle, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import type { GenuiFileTreeNode } from '../../helpers/types/data';
import type { IGenuiFileTreeTheme } from './theme';
import { genuiFileTreeTheme } from './theme';

/** One drawn row. `key` is the path of indexes from the root (`0/2/1`): names repeat, positions do not. */
interface FileTreeEntry {
  readonly key: string;
  readonly name: string;
  readonly folder: boolean;
  readonly children: readonly FileTreeEntry[];
}

/** An item as the client gets it: the fence parser fills a missing `name` with `''` and keeps the `label` written in its place. */
type FileTreeItem = Partial<GenuiFileTreeNode> & { readonly label?: unknown };

/** The name of an item, else its `label` (the alias the server guard takes); `undefined` when both are blank. */
function nameOf(item: FileTreeItem | null): string | undefined {
  return [item?.name, item?.label].find((name): name is string => typeof name === 'string' && name.trim() !== '');
}

/**
 * @description Reads one level of the tree
 * @summary The client also draws specs the server guard did not repair, so a level that is no list is empty and an
 * item without a name is skipped; the others keep their position as key.
 * @param {unknown} items - The items of the level.
 * @param {string} parent - Key prefix of the level, `''` at the root.
 * @param {number} depth - Level, 0 at the root; below `GENUI_LIMITS.maxTreeDepth` nothing is read.
 * @return {FileTreeEntry[]} The rows of the level.
 */
function readLevel(items: unknown, parent = '', depth = 0): FileTreeEntry[] {
  if (!Array.isArray(items) || depth > GENUI_LIMITS.maxTreeDepth) return [];
  return items.flatMap((item: FileTreeItem | null, index) => {
    const name = nameOf(item);
    if (item === null || name === undefined) return [];
    const key = `${parent}${index}`;
    const { type, children } = item;
    const folder = type === 'dir' || (Array.isArray(children) && (children.length > 0 || type === undefined));
    return [{ key, name, folder, children: readLevel(children, `${key}/`, depth + 1) }];
  });
}

/**
 * @description Draws the `file-tree` node: folders that open and close, and files
 * @summary Looks like the tree of the Files tab. The tree starts open and a click on a folder closes or opens it;
 * that state is local and is kept by position, so it survives a longer list that arrives while the answer streams.
 * A file row does nothing. The tree describes names only: it never reads the disk.
 * @class DcfHarnessGenUiFileTreeComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-file-tree [items]="node.items" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-file-tree',
  templateUrl: './file-tree.component.html',
  styleUrl: './file-tree.component.scss',
  imports: [NgStyle, NgTemplateOutlet, DcfButtonComponent, DcfIconComponent],
  standalone: true,
})
export class DcfHarnessGenUiFileTreeComponent implements IDecafComponent {
  /** Theme slots (Tailwind class strings) of the file tree. */
  readonly theme: IGenuiFileTreeTheme = genuiFileTreeTheme;
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** @description Root items of the tree. */
  readonly items = input<GenuiFileTreeNode[]>([]);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-file-tree-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());
  /** Classes of the button of a folder. */
  protected readonly folderClass = `${this.theme.row} ${this.theme.rowFolder}`;
  /** Rows of the tree. */
  protected readonly entries = computed(() => readLevel(this.items()));
  /** Keys of the folders the user closed; never reset when `items` changes. */
  private readonly closed = signal<ReadonlySet<string>>(new Set());

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }

  /**
   * @description Whether a folder shows its children
   * @param {string} key - Key of the folder.
   * @return {boolean} `true` until the user closes it.
   */
  protected isOpen(key: string): boolean {
    return !this.closed().has(key);
  }

  /**
   * @description Closes an open folder, or opens a closed one
   * @param {string} key - Key of the folder.
   * @return {void}
   */
  protected toggle(key: string): void {
    this.closed.update((closed) => {
      const next = new Set(closed);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }
}
