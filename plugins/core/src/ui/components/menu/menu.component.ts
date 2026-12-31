/**
 * @module harness-core/ui/components/menu
 * @description The menu of the harness: the caller gives the rows, it draws them.
 * @summary The first box is the dropdown of the library (top layer, flip, click outside, Tab). This
 * component adds what the dropdown does not do: opening at a point, boxes beside the first one, search,
 * a second action on a row and the keys of all of them. See the README.
 */
import { NgTemplateOutlet, NgStyle } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfDropdownComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  harnessMenuTheme,
  type HarnessMenuPlacement,
  type IHarnessMenuItem,
  type IHarnessMenuPoint,
  type IHarnessMenuTheme,
} from "./theme";

/** How long the pointer may cross other rows on its way to an open box. */
const LEAVE_MS = 250;

/** Space kept to the edges of the window. */
const EDGE = 4;

/**
 * @description Where a menu of a right click opens
 * @summary The pointer of a `contextmenu` event, or the row itself for Shift+F10 and the ContextMenu key.
 * @param {MouseEvent | KeyboardEvent} event - event of the row the menu belongs to.
 * @return {IHarnessMenuPoint | null} the point, or `null` for any other key.
 * @function harnessMenuPoint
 */
export function harnessMenuPoint(event: MouseEvent | KeyboardEvent): IHarnessMenuPoint | null {
  if (!("key" in event)) return { x: event.clientX, y: event.clientY };
  if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return null;
  const rect = ((event.currentTarget ?? event.target) as HTMLElement).getBoundingClientRect();
  return { x: rect.left + 8, y: rect.bottom };
}

/**
 * @description Menu of actions, or selector with search (`ngx-decaf-harness-menu`)
 * @class DcfHarnessMenuComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-menu",
  standalone: true,
  imports: [NgStyle, NgTemplateOutlet, DcfDropdownComponent, DcfIconComponent, DcfTranslatePipe],
  templateUrl: "./menu.component.html",
  styleUrl: "./menu.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessMenuComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly translate = inject(TranslateService, { optional: true });

  /** Overrides of the class map, one level deep. */
  readonly theme = input<Partial<IHarnessMenuTheme>>();
  protected readonly resolvedTheme = computed<IHarnessMenuTheme>(() =>
    mergeTheme<IHarnessMenuTheme>(harnessMenuTheme, this.theme())
  );

  /** Whether the menu is shown; the caller closes it on `closeEvent`. */
  readonly open = input(false);
  readonly items = input.required<readonly IHarnessMenuItem[]>();
  /** Translation key of the name of the menu; also the placeholder of the search field. */
  readonly label = input.required<string>();
  /** Values of the translation of `label` (and of the search placeholder). */
  readonly labelParams = input<Readonly<Record<string, string>> | undefined>(undefined);
  /** Opens here (right click). */
  readonly point = input<IHarnessMenuPoint | null>(null);
  /** Opens under this trigger when there is no `point`. */
  readonly anchor = input<HTMLElement | null>(null);
  /**
   * Preferred side of the first box: `"top"` opens above the trigger, and the library dropdown
   * flips it below when there is no room. Ignored with `point` and `beside`.
   */
  readonly placement = input<HarnessMenuPlacement>("bottom");
  /**
   * The first box opens beside `anchor`, as the box of a row with `children` does, for a row of another
   * panel. It takes no focus when it opens (the pointer may open it): the caller moves it for the keys.
   */
  readonly beside = input(false);
  /**
   * A field on top filters the rows; the menu is then a list with search. The box caps at 20rem (320 px)
   * and only the rows scroll under the fixed field. The checked row starts as the pointed row, in view.
   */
  readonly searchable = input(false);
  /** Starts the `data-testid` of the box and of each row. */
  readonly testId = input("harness-menu");
  /** `data-testid` of the box when it does not follow `testId`. */
  readonly panelTestId = input<string | undefined>(undefined);
  /** Classes of the caller, on the first box. */
  readonly className = input("");
  /** Id of the first box: what the trigger names in `aria-controls`. */
  readonly uid = input(`dcf-harness-menu-${generateRandomValue()}`);
  /** Fields of `IDecafComponent`; the menu reads neither. */
  readonly locale = model("");
  readonly refreshing = model(false);
  /** Whether the host takes the dark palette class. */
  readonly enableDarkMode = input(true);

  /** The row chosen; the menu asks to close first. */
  readonly selectEvent = output<IHarnessMenuItem>();
  /** The second action of a row; the menu stays open. */
  readonly actionEvent = output<IHarnessMenuItem>();
  /** The menu asks to close. */
  readonly closeEvent = output<void>();

  /** Ids of the rows whose box is open, one a level. */
  private readonly path = signal<readonly string[]>([]);
  protected readonly query = signal("");
  /** Row the search field points at. */
  protected readonly active = signal(0);
  private returnTo: HTMLElement | null = null;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>("search");
  private readonly boxes = viewChildren<ElementRef<HTMLElement>>("submenu");
  private readonly sideBox = viewChild<ElementRef<HTMLElement>>("side");
  private shown: HTMLElement | null = null;

  /**
   * Left padding of a row indented by `indent` steps; `null` for a row without indent (its theme padding applies).
   * @param indent - indentation step of the row, 0 or absent for none.
   * @returns the `padding-inline-start` value, or `null`.
   */
  protected indentStyle(indent?: number): string | null {
    return indent && indent > 0 ? `calc(0.5rem + ${indent} * 0.75rem)` : null;
  }

  /** One entry while open, a new one for each place: the box is then built again there. */
  protected readonly places = computed(() => {
    if (!this.open()) return [];
    const point = this.point();
    const rect = point
      ? { left: point.x, top: untracked(() => this.fitTop(point.y)), width: 0, height: 0 }
      : (this.anchor()?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 });
    // A `fixed` marker inside an ancestor with a transform is placed against that ancestor, not the
    // window: subtract where the browser puts a `fixed` zero at, so the marker lands on the trigger.
    const origin = this.fixedOrigin();
    return [
      {
        style: {
          left: `${rect.left - origin.x}px`,
          top: `${rect.top - origin.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        },
        // A trigger on the right half shares its right edge with the box.
        side: !point && rect.left + rect.width / 2 > window.innerWidth / 2 ? "right-0" : "left-0",
      },
    ];
  });

  /** Classes of the first box: the side asked for, or under the trigger when opened at a point. */
  protected readonly panelClass = computed(() =>
    this.placement() === "top" && !this.point() ? this.resolvedTheme().panelTop : this.resolvedTheme().panel
  );

  /** Where a `fixed` element at zero lands on this page: the origin of its containing block. */
  private fixedOrigin(): { x: number; y: number } {
    const probe = this.host.nativeElement.ownerDocument.createElement("span");
    probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;";
    this.host.nativeElement.appendChild(probe);
    const rect = probe.getBoundingClientRect();
    probe.remove();
    return { x: rect.left, y: rect.top };
  }

  /** Rows of the first box. */
  protected readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    if (!query) return this.items();
    return this.items().filter((item) =>
      String(item.literal ? item.label : (this.translate?.instant(item.label) ?? item.label))
        .toLowerCase()
        .includes(query)
    );
  });

  /** Boxes open beside the first one. */
  protected readonly submenus = computed(() => {
    const boxes: { parent: IHarnessMenuItem; items: readonly IHarnessMenuItem[]; level: number }[] = [];
    let list = this.items();
    for (const [index, id] of this.path().entries()) {
      const parent = list.find((item) => item.id === id);
      if (!parent?.children) break;
      list = parent.children;
      boxes.push({ parent, items: list, level: index + 1 });
    }
    return boxes;
  });

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect(() => {
      if (this.places().length) untracked(() => this.handleOpened());
    });
    afterRenderEffect(() => {
      const side = this.sideBox()?.nativeElement;
      const anchor = this.anchor();
      // The rows change its size.
      this.rows();
      if (side && anchor) {
        // The top layer: no panel around it clips or moves it.
        if (this.shown !== side) (this.shown = side).showPopover?.();
        this.place(side, anchor);
      }
      const submenus = this.submenus();
      this.boxes().forEach((box, index) => {
        const submenu = submenus[index];
        if (!submenu) return;
        const row = this.buttons(submenu.level - 1).find((button) => button.dataset["row"] === submenu.parent.id);
        if (row?.parentElement) this.place(box.nativeElement, row.parentElement);
      });
      // The dropdown of the library is always `role="menu"`; a list with search is not one.
      if (this.searchable() && this.places().length) {
        this.host.nativeElement.querySelector(`[id="${this.uid()}"]`)?.setAttribute("role", "dialog");
      }
    });
    // The dropdown of the library closes on a click outside; a box beside an anchor has none.
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!this.beside() || !this.open()) return;
      if (!this.host.nativeElement.contains(target) && !this.anchor()?.contains(target)) this.closeEvent.emit();
    };
    document.addEventListener("pointerdown", outside, true);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.leaving);
      document.removeEventListener("pointerdown", outside, true);
    });
  }

  protected isOpen(item: IHarnessMenuItem, level: number): boolean {
    return this.path()[level] === item.id;
  }

  protected isImage(icon: string): boolean {
    return /^(data:|blob:|https?:|\/)/.test(icon);
  }

  protected hasAction(items: readonly IHarnessMenuItem[]): boolean {
    return items.some((item) => !!item.action);
  }

  /** Role of a row: a choice of the list, a switch of a selector, or an action. */
  protected rowRole(item: IHarnessMenuItem, level: number): string {
    if (this.searchable() && level === 0) return "option";
    return item.checked === undefined ? "menuitem" : "menuitemcheckbox";
  }

  protected handleSelect(item: IHarnessMenuItem, level: number, event: Event): void {
    // The dropdown of the library closes on a click that reaches it.
    event.stopPropagation();
    if (item.disabled) return;
    if (item.children) {
      // A click made by a key has no `detail`: the keys then go to the new box.
      this.openBox(item, level, (event as MouseEvent).detail === 0);
      return;
    }
    this.close();
    this.selectEvent.emit(item);
  }

  protected handleAction(item: IHarnessMenuItem, event: Event): void {
    event.stopPropagation();
    this.actionEvent.emit(item);
  }

  /** The pointer on a row opens its box and closes the boxes of the other rows. */
  protected handleHover(item: IHarnessMenuItem, level: number, event: PointerEvent): void {
    // A touch chooses by its click.
    if (event.pointerType === "touch") return;
    clearTimeout(this.leaving);
    const next = [...this.path().slice(0, level), ...(item.children && !item.disabled ? [item.id] : [])];
    if (this.path().length <= level) this.path.set(next);
    else this.leaving = setTimeout(() => this.path.set(next), LEAVE_MS);
  }

  /** The pointer reached a box: what it crossed on the way closes nothing. */
  protected handleBoxEnter(): void {
    clearTimeout(this.leaving);
  }

  protected handleKeydown(event: KeyboardEvent, item: IHarnessMenuItem, level: number): void {
    const onAction = (event.target as HTMLElement).hasAttribute("data-menu-action");
    const rows = this.buttons(level);
    const index = rows.findIndex((row) => row.dataset["row"] === item.id);
    switch (event.key) {
      case "ArrowDown":
        rows[(index + 1) % rows.length]?.focus();
        break;
      case "ArrowUp":
        rows[(index - 1 + rows.length) % rows.length]?.focus();
        break;
      case "Home":
        rows[0]?.focus();
        break;
      case "End":
        rows[rows.length - 1]?.focus();
        break;
      case "ArrowRight":
        if (item.children && !onAction) this.openBox(item, level, true);
        else (event.target as HTMLElement).parentElement?.querySelector<HTMLElement>("[data-menu-action]")?.focus();
        break;
      case "ArrowLeft":
        if (onAction) rows[index]?.focus();
        else if (level > 0) this.closeBox(level);
        else if (this.beside()) this.close();
        break;
      case "Escape":
        if (level > 0) this.closeBox(level);
        else this.close();
        break;
      case "Enter":
      case " ":
        // The click of the button does it; nothing behind the menu reads the key.
        event.stopPropagation();
        return;
      default:
        this.handleLetterKey(event, level);
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * Runs the enabled row of this level whose key is the letter pressed: a click on it, with no
   * Ctrl, Alt or Meta. A searchable menu leaves the letter to its field.
   */
  private handleLetterKey(event: KeyboardEvent, level: number): void {
    if (this.searchable() || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key.length !== 1 || !/^[a-zA-Z]$/.test(event.key)) return;
    const key = event.key.toLowerCase();
    const item = this.levelItems(level).find(
      (candidate) => !candidate.disabled && candidate.key?.toLowerCase() === key
    );
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    this.handleSelect(item, level, event);
  }

  /** Rows of one level: the first box, or the open box of that level. */
  private levelItems(level: number): readonly IHarnessMenuItem[] {
    if (level === 0) return this.items();
    return this.submenus().find((box) => box.level === level)?.items ?? [];
  }

  protected handleSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.active.set(0);
    this.path.set([]);
  }

  /** Keys of the search field: the focus stays in it and the pointed row moves. */
  protected handleSearchKeydown(event: KeyboardEvent): void {
    const rows = this.rows();
    const item = rows[this.active()];
    const field = event.target as HTMLInputElement;
    switch (event.key) {
      case "ArrowDown":
        this.active.set(rows.length ? (this.active() + 1) % rows.length : 0);
        break;
      case "ArrowUp":
        this.active.set(rows.length ? (this.active() - 1 + rows.length) % rows.length : 0);
        break;
      case "Home":
        this.active.set(0);
        break;
      case "End":
        this.active.set(Math.max(rows.length - 1, 0));
        break;
      case "ArrowRight":
        // The caret moves until it is at the end of the text.
        if (!item?.children || field.selectionStart !== field.value.length) return;
        this.openBox(item, 0, true);
        break;
      case "Enter":
        if (item && !item.disabled) {
          if (item.children) this.openBox(item, 0, true);
          else {
            this.close();
            this.selectEvent.emit(item);
          }
        }
        break;
      case "Escape":
        this.close();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    // The focus stays in the field: the list follows the pointed row by hand.
    this.scrollActiveIntoView();
  }

  /** Keeps the row the field points at inside the scrolling list. */
  private scrollActiveIntoView(): void {
    this.host.nativeElement
      .querySelector(`[id="${this.uid()}-option-${this.active()}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }

  /**
   * The dropdown of the library only goes above or below a point, and scrolls what does not fit there:
   * the point moves up so the whole menu shows. ponytail: the height is estimated from the rows (their
   * classes), measure the box if rows ever change height.
   */
  private fitTop(y: number): number {
    const items = this.items();
    const height =
      items.length * 34 +
      items.filter((item) => item.separatorBefore).length * 11 +
      (this.searchable() ? 36 : 0) +
      20;
    return Math.max(EDGE, Math.min(y, window.innerHeight - height));
  }

  private handleOpened(): void {
    this.path.set([]);
    this.query.set("");
    // A searchable selector opens on the row it marks, so that row is in view.
    const checked = this.searchable() ? this.items().findIndex((item) => item.checked) : -1;
    this.active.set(checked >= 0 ? checked : 0);
    const anchor = this.anchor();
    this.returnTo = anchor
      ? (anchor.querySelector<HTMLElement>("button") ?? anchor)
      : (document.activeElement as HTMLElement | null);
    if (this.beside()) return;
    // After the dropdown gave the focus to what it could find.
    setTimeout(() => {
      (this.searchField()?.nativeElement ?? this.buttons(0)[0])?.focus();
      this.scrollActiveIntoView();
    });
  }

  private close(): void {
    clearTimeout(this.leaving);
    this.returnTo?.focus();
    this.closeEvent.emit();
  }

  private openBox(item: IHarnessMenuItem, level: number, focus: boolean): void {
    clearTimeout(this.leaving);
    this.path.set([...this.path().slice(0, level), item.id]);
    if (focus) setTimeout(() => this.buttons(level + 1)[0]?.focus());
  }

  /** Closes the box of a level and gives the focus back to its row. */
  private closeBox(level: number): void {
    const parent = this.path()[level - 1];
    this.path.set(this.path().slice(0, level - 1));
    const row = this.buttons(level - 1).find((button) => button.dataset["row"] === parent);
    // Under a search field the focus never left it.
    (level === 1 && this.searchable() ? this.searchField()?.nativeElement : row)?.focus();
  }

  private buttons(level: number): HTMLButtonElement[] {
    return Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>(`button[data-level="${level}"]:not(:disabled)`)
    );
  }

  /**
   * Beside the row: on the right, else on the left. With room for neither (a narrow screen) the box
   * goes under the row, over the first menu, so the row that opened it stays in sight.
   */
  private place(box: HTMLElement, row: HTMLElement): void {
    const rect = row.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = box;
    // The padding and border of a box, so the two do not overlap.
    const gap = 8;
    const right = rect.right + gap;
    const left = rect.left - gap - width;
    const beside = right + width <= window.innerWidth - EDGE || left >= EDGE;
    const x = right + width <= window.innerWidth - EDGE ? right : left >= EDGE ? left : rect.left + 16;
    let y = beside ? rect.top - 6 : rect.bottom + 2;
    if (!beside && y + height > window.innerHeight - EDGE) y = rect.top - 2 - height;
    box.style.left = `${Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE))}px`;
    box.style.top = `${Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE))}px`;
  }
}
