/**
 * @module harness-prompt-studio/ui/components/block-menu
 * @description Menus of a block: "Add Block" (Text or Data, Data disabled until spec 3) and the
 * actions of one block (Move up, Move down, Rename, Mute and Delete).
 * @summary Composes the harness menu. In `add` mode the trigger reads "Add Block" (or is an
 * icon-only insert control); in `block` mode it opens the actions of the block. The component
 * only emits the chosen action id; the owner changes the messages.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import {
  harnessPromptStudioBlockMenuTheme,
  type IHarnessPromptStudioBlockMenuTheme,
} from "./theme";

/** Actions the block menu emits. */
export type PromptStudioBlockMenuAction =
  | "text"
  | "data"
  | "up"
  | "down"
  | "rename"
  | "mute"
  | "delete";

/**
 * @description Block menu (`ngx-decaf-harness-prompt-studio-block-menu`)
 * @class DcfHarnessPromptStudioBlockMenuComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-block-menu",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./block-menu.component.html",
  styleUrl: "./block-menu.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioBlockMenuComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioBlockMenuTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioBlockMenuTheme>(() =>
    mergeTheme<IHarnessPromptStudioBlockMenuTheme>(harnessPromptStudioBlockMenuTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-block-menu-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** `add` offers Text and Data; `block` offers the actions of one block. */
  readonly mode = input<"add" | "block">("block");
  /** Whether the trigger is disabled. */
  readonly disabled = input(false);
  /** Whether the block can move up (block mode). */
  readonly canMoveUp = input(true);
  /** Whether the block can move down (block mode). */
  readonly canMoveDown = input(true);
  /** Whether the block is muted (block mode). */
  readonly muted = input(false);
  /** Draws an icon-only trigger, for the insert control between blocks. */
  readonly iconTrigger = input(false);

  /** Emitted with the chosen action id. */
  readonly selectEvent = output<PromptStudioBlockMenuAction>();

  protected readonly open = signal(false);
  private readonly translate = inject(TranslateService);
  private readonly language = signal(this.translate.currentLang ?? "");
  private readonly trigger = viewChild<ElementRef<HTMLElement>>("trigger");

  constructor() {
    const subscription = this.translate.onLangChange.subscribe((event) =>
      this.language.set(event.lang)
    );
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  /** Rows of the menu. */
  protected readonly items = computed<IHarnessMenuItem[]>(() => {
    this.language();
    if (this.mode() === "add") {
      return [
        { id: "text", icon: "file-text", label: "harness.promptStudio.block.addText" },
        {
          id: "data",
          icon: "box",
          label: "harness.promptStudio.block.addData",
          hint: this.translate.instant("harness.promptStudio.block.dataSoon"),
          disabled: true,
        },
      ];
    }
    return [
      {
        id: "up",
        icon: "chevron-up",
        label: "harness.promptStudio.block.moveUp",
        disabled: !this.canMoveUp(),
      },
      {
        id: "down",
        icon: "chevron-down",
        label: "harness.promptStudio.block.moveDown",
        disabled: !this.canMoveDown(),
      },
      { id: "rename", icon: "pencil", label: "harness.promptStudio.block.rename" },
      {
        id: "mute",
        icon: this.muted() ? "eye" : "eye-off",
        label: this.muted()
          ? "harness.promptStudio.block.unmute"
          : "harness.promptStudio.block.mute",
      },
      {
        id: "delete",
        icon: "trash",
        label: "harness.promptStudio.block.delete",
        danger: true,
        separatorBefore: true,
      },
    ];
  });

  /** Anchor element of the menu. */
  protected readonly anchor = computed<HTMLElement | null>(
    () => this.trigger()?.nativeElement ?? null
  );

  /** Translation key naming the menu. */
  protected readonly menuLabel = computed(() =>
    this.mode() === "add"
      ? "harness.promptStudio.block.addBlock"
      : "harness.promptStudio.block.menu"
  );

  /** Opens or closes the menu. */
  protected toggle(): void {
    if (this.disabled()) return;
    this.open.update((value) => !value);
  }

  /** Emits the chosen action and closes the menu. */
  protected handleSelect(item: IHarnessMenuItem): void {
    this.open.set(false);
    this.selectEvent.emit(item.id as PromptStudioBlockMenuAction);
  }
}
