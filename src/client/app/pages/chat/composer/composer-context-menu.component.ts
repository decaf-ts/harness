import {
  Component,
  ElementRef,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import {
  firstComposerContextMenuIndex,
  isComposerContextMenuItemSelectable,
  lastComposerContextMenuIndex,
  moveComposerContextMenuIndex,
  type ComposerContextMenuItem,
  type ComposerContextMenuModel,
} from "./composer-context-menu";

let composerContextMenuSequence = 0;

/**
 * @description Accessible context menu for the harness composer
 * @summary Renders the pure context-menu model as a `role="menu"` overlay with
 * roving `tabindex`, `aria-disabled` rows, and keyboard navigation across
 * separators/disabled rows (arrows, Home/End, Enter/Space, Escape, Tab). The
 * host owns positioning and item selection; the component owns the active row.
 * @class ComposerContextMenuComponent
 * @category Composer
 */
@Component({
  selector: "ngx-harness-composer-context-menu",
  templateUrl: "./composer-context-menu.component.html",
  styleUrls: ["./composer-context-menu.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class ComposerContextMenuComponent {
  /** Open/closed menu model. */
  readonly menu = input<ComposerContextMenuModel | null>(null);

  /** Emits a selected (selectable) item. */
  readonly select = output<ComposerContextMenuItem>();
  /** Emits when the menu should close. */
  readonly close = output<void>();

  private readonly instance = ++composerContextMenuSequence;
  /** Menu root, focused when the menu opens. */
  readonly menuRoot = viewChild<ElementRef<HTMLElement>>("menuRoot");

  /** Items of the current model. */
  readonly items = computed<readonly ComposerContextMenuItem[]>(
    () => this.menu()?.items ?? []
  );
  /** Whether the menu is open. */
  readonly open = computed(() => this.menu()?.open === true);
  /** Active row index, synced from the model and reset to the first selectable row. */
  readonly activeIndex = linkedSignal<ComposerContextMenuModel | null, number>({
    source: () => this.menu(),
    computation: (menu) => firstComposerContextMenuIndex(menu?.items ?? []),
  });
  /** Active item, when selectable. */
  readonly activeItem = computed<ComposerContextMenuItem | null>(() => {
    const item = this.items()[this.activeIndex()];
    return item && isComposerContextMenuItemSelectable(item) ? item : null;
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        queueMicrotask(() => this.focus());
      }
    });
  }

  /** Stable DOM id for one menu row. */
  itemId(index: number): string {
    return `composer-context-menu-${this.instance}-item-${index}`;
  }

  /** Focus the menu root. */
  focus(): void {
    this.menuRoot()?.nativeElement.focus();
  }

  /** Highlight a row on pointer hover. */
  onItemHover(index: number): void {
    if (!isComposerContextMenuItemSelectable(this.items()[index])) return;
    this.activeIndex.set(index);
  }

  /** Activate a row (ignores separators and disabled rows). */
  onItemActivate(item: ComposerContextMenuItem): void {
    if (!isComposerContextMenuItemSelectable(item)) return;
    this.select.emit(item);
  }

  /** Handles keyboard navigation for the menu. */
  onKeydown(event: KeyboardEvent): void {
    if (!this.open()) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        this.activeIndex.set(
          moveComposerContextMenuIndex(this.items(), this.activeIndex(), 1)
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        this.activeIndex.set(
          moveComposerContextMenuIndex(this.items(), this.activeIndex(), -1)
        );
        break;
      case "Home":
        event.preventDefault();
        this.activeIndex.set(firstComposerContextMenuIndex(this.items()));
        break;
      case "End":
        event.preventDefault();
        this.activeIndex.set(lastComposerContextMenuIndex(this.items()));
        break;
      case "Enter":
      case " ": {
        const active = this.activeItem();
        if (!active) return;
        event.preventDefault();
        this.onItemActivate(active);
        break;
      }
      case "Escape":
        event.preventDefault();
        this.close.emit();
        break;
      case "Tab":
        this.close.emit();
        break;
      default:
        break;
    }
  }
}
