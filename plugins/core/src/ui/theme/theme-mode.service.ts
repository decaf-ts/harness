/**
 * @module harness-core/ui/theme/theme-mode.service
 * @description Three-way theme preference (`light`, `dark`, `system`) over `NgxMediaService`.
 * @summary The library persists `light` and `dark` under `dcf-color-scheme`; `system` is stored as
 * `system` so a person who chose it follows the OS while a person who never chose gets
 * {@link DEFAULT_THEME_MODE}. The default lives here, and the first paint and the library media
 * service read the same value. This service exposes that preference as a signal and delegates every
 * change to `NgxMediaService`. Delete it when `NgxMediaService` exposes a reactive preference-mode
 * signal (library ticket).
 */
import { Injectable, inject, signal } from '@angular/core';
import type { Signal } from '@angular/core';
import { NgxMediaService, NgxStorage } from '@decaf-ts/for-angular';

/** Theme preference accepted by the three-way control. */
export type ThemeMode = 'light' | 'dark' | 'system';

/**
 * Theme applied when the person never chose one.
 * @summary The one owner of the default: `providers` of the application pass it to
 * `provideDecafDarkMode`, and the first paint of the index page is painted dark.
 */
export const DEFAULT_THEME_MODE = 'dark' as const;

/**
 * @description Three-way theme preference signal over `NgxMediaService`.
 * @class ThemeModeService
 * @memberOf module:harness-core/ui/theme/theme-mode.service
 */
@Injectable({ providedIn: 'root' })
export class ThemeModeService {
  private readonly mediaService = inject(NgxMediaService);
  private readonly modeSignal = signal<ThemeMode>(DEFAULT_THEME_MODE);
  private revision = 0;

  /** Current theme preference; `system` follows the OS scheme via the library service. */
  readonly mode: Signal<ThemeMode> = this.modeSignal.asReadonly();

  constructor() {
    void this.hydrate();
  }

  /**
   * @description Reads the stored preference and applies it
   * @summary Nothing stored is {@link DEFAULT_THEME_MODE} (`dark`); `light` and `dark` keep their
   * scheme; `system` follows the OS without losing the stored choice.
   * @return {Promise<void>} Resolves once the stored preference has been applied to the signal.
   */
  private async hydrate(): Promise<void> {
    const revision = this.revision;
    let stored: string | null = null;
    try {
      stored = await NgxStorage.get(NgxMediaService.STORAGE_THEME_KEY);
    } catch {
      // Keep the default when storage is unavailable.
    }
    if (this.revision !== revision) return;
    if (stored === 'light' || stored === 'dark') {
      this.modeSignal.set(stored);
      this.mediaService.applyDarkModeClass(stored === 'dark');
      return;
    }
    if (stored === 'system') {
      this.modeSignal.set('system');
      await this.applySystem();
      return;
    }
    this.modeSignal.set(DEFAULT_THEME_MODE);
    this.mediaService.applyDarkModeClass(DEFAULT_THEME_MODE === 'dark');
  }

  /**
   * @description Applies and persists the theme preference through the library media service
   * @param {ThemeMode} mode - Target preference (`light`, `dark` or `system`).
   * @return {Promise<void>} Resolves when the library finished applying and persisting the mode.
   */
  async setMode(mode: ThemeMode): Promise<void> {
    this.revision++;
    this.modeSignal.set(mode);
    if (mode === 'system') {
      await this.applySystem(true);
      return;
    }
    await this.mediaService.setColorScheme(mode);
  }

  /** Applies the OS scheme and keeps `system` stored, so a reload still follows the system. */
  private async applySystem(byUser = false): Promise<void> {
    if (!byUser && typeof document !== 'undefined') {
      // Matching the scheme first keeps the boot repair from playing the user crossfade.
      this.mediaService.applyDarkModeClass(this.mediaService.getSystemColorScheme() === 'dark');
    }
    await this.mediaService.setColorScheme('system');
    await NgxStorage.set(NgxMediaService.STORAGE_THEME_KEY, 'system');
  }
}
