/**
 * @module harness-core/ui/theme/theme-mode.service
 * @description Three-way theme preference (`light`, `dark`, `system`) over `NgxMediaService`.
 * @summary The library persists only `light`/`dark` under `dcf-color-scheme`; an absent key means
 * the system preference. This service exposes that preference as a signal and delegates every
 * change to `NgxMediaService.setColorScheme`. Delete it when `NgxMediaService` exposes a reactive
 * preference-mode signal (library ticket).
 */
import { Injectable, inject, signal } from '@angular/core';
import type { Signal } from '@angular/core';
import { NgxMediaService, NgxStorage } from '@decaf-ts/for-angular';

/** Theme preference accepted by the three-way control. */
export type ThemeMode = 'light' | 'dark' | 'system';

/**
 * @description Three-way theme preference signal over `NgxMediaService`.
 * @class ThemeModeService
 * @memberOf module:harness-core/ui/theme/theme-mode.service
 */
@Injectable({ providedIn: 'root' })
export class ThemeModeService {
  private readonly mediaService = inject(NgxMediaService);
  private readonly modeSignal = signal<ThemeMode>('system');
  private revision = 0;

  /** Current theme preference; `system` follows the OS scheme via the library service. */
  readonly mode: Signal<ThemeMode> = this.modeSignal.asReadonly();

  constructor() {
    void this.hydrate();
  }

  /**
   * @description Reads the stored library preference (`null` means `system`).
   * @return {Promise<void>} Resolves once the stored preference has been applied to the signal.
   */
  private async hydrate(): Promise<void> {
    const revision = this.revision;
    try {
      const stored = await NgxStorage.get(NgxMediaService.STORAGE_THEME_KEY);
      if (this.revision !== revision) return;
      if (stored === 'light' || stored === 'dark') {
        this.modeSignal.set(stored);
      }
    } catch {
      // Keep the `system` default when storage is unavailable.
    }
  }

  /**
   * @description Applies and persists the theme preference through the library media service.
   * @param {ThemeMode} mode - Target preference (`light`, `dark` or `system`).
   * @return {Promise<void>} Resolves when the library finished applying and persisting the mode.
   */
  async setMode(mode: ThemeMode): Promise<void> {
    this.revision++;
    this.modeSignal.set(mode);
    await this.mediaService.setColorScheme(mode);
  }
}
