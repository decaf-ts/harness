import { NgStyle } from '@angular/common';
import { Component, ElementRef, PendingTasks, computed, effect, inject, input, model, untracked } from '@angular/core';
import { AngularEngineKeys, Dynamic, NgxMediaService, generateRandomValue } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { GenuiIconCatalogue } from '../../services/genui-icon-catalogue';
import type { GenuiIconTone, IGenuiIconTheme } from './theme';
import { genuiIconTheme } from './theme';

/** Sizes the icons are drawn at; any other takes the nearest. */
const SIZES = [16, 20, 24, 32];
/** What the plate adds to the size of the icon. */
const TILE_ROOM = 14;

/**
 * @description Draws the `icon` node: one of the 749 icons of the OpenAI Apps SDK UI set
 * @summary The 64 inline icons draw at once. Another name of the set loads the rest on first use, with a neutral dot
 * until it arrives; a name out of the set keeps the dot and loads nothing. Case, `-`, `_` and spaces do not matter.
 * @class DcfHarnessGenUiIconComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-icon name="Nodes" tone="info" [size]="24" [tile]="true" label="Cluster" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-icon',
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
  imports: [NgStyle],
  standalone: true,
})
export class DcfHarnessGenUiIconComponent implements IDecafComponent {
  /** Theme slots (Tailwind class strings) of the icon. */
  readonly theme: IGenuiIconTheme = genuiIconTheme;
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly catalogue = inject(GenuiIconCatalogue);

  /** @description Name of the icon, one of `ICON-NAMES.md`. */
  readonly name = input.required<string>();
  /** @description Colour; without one, or with `default`, the colour of the text around. */
  readonly tone = input<string | undefined>();
  /** @description Size in pixels, drawn at the nearest of 16, 20, 24 and 32. */
  readonly size = input<number | undefined>();
  /** @description Whether the icon stands on a rounded square plate. */
  readonly tile = input<boolean | undefined>(false);
  /** @description Accessible name; without one the icon is decorative. */
  readonly label = input<string | undefined>();
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-icon-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with the tone, the plate and the caller classes. */
  readonly elementClass = computed(() =>
    [
      this.theme.root,
      this.theme.tones[this.tone() as GenuiIconTone] ?? '',
      this.tile() === true ? this.theme.tile : '',
      this.className(),
    ]
      .filter(Boolean)
      .join(' ')
  );
  /** Name in the set, `null` for no icon. */
  private readonly known = computed(() => this.catalogue.resolve(this.name()));
  /** The drawing, `undefined` while it loads or when the name is not in the set. */
  protected readonly glyph = computed(() => {
    const name = this.known();
    return name === null ? undefined : this.catalogue.find(name);
  });
  /** Size the icon is drawn at. */
  protected readonly drawnSize = computed(() => {
    const size = this.size() ?? 20;
    return SIZES.reduce((best, step) => (Math.abs(step - size) < Math.abs(best - size) ? step : best), 20);
  });
  /** The label, `null` when there is none to announce. */
  protected readonly accessibleName = computed(() => {
    const label = this.label();
    return typeof label === 'string' && label.trim() !== '' ? label : null;
  });
  /** Side of the plate. */
  protected readonly plateStyle = computed(() => (this.tile() === true ? this.square(this.drawnSize() + TILE_ROOM) : null));
  /** Diameter of the dot. */
  protected readonly dotStyle = computed(() => this.square(this.drawnSize() * 0.4));

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect(() => {
      if (this.known() !== null && this.glyph() === undefined) this.pendingTasks.run(() => this.catalogue.load());
    });
  }

  private square(side: number): { width: string; height: string } {
    return { width: `${side}px`, height: `${side}px` };
  }
}
