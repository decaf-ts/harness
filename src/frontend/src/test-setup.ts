import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach } from 'vitest';
import { setActivePlugins } from '../../ui/harness/right-panel/harness-right-panel/plugin-activity';

const IONIC_OVERLAY_SELECTOR =
  ':is(body, ion-app) > :is(ion-alert, ion-action-sheet, ion-loading, ion-modal, ion-picker-legacy, ion-popover, ion-select-popover, ion-toast)';

function blurActiveElement(): void {
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) activeElement.blur();
}

function removeLeftoverOverlays(): void {
  document.querySelectorAll<HTMLElement>(IONIC_OVERLAY_SELECTOR).forEach((overlay) => {
    const ionic = overlay as HTMLElement & { dismiss?: () => Promise<unknown>; present?: () => Promise<void> };
    void ionic.dismiss?.();
    ionic.present = (): Promise<void> => Promise.resolve();
    overlay.remove();
  });
}

function resetThemeState(): void {
  try {
    globalThis.localStorage?.removeItem('dcf-color-scheme');
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  const root = document.documentElement;
  root.classList.remove('dcf-palette-dark', 'has-dark-mode');
  root.style.removeProperty('color-scheme');
}

beforeEach(() => {
  // Vitest skips the remaining `afterEach` hooks when one throws, the reset of the TestBed included. Without this,
  // one failed test makes the next ones fail too, in its file and in the first of the next file of the worker.
  TestBed.resetTestingModule();
  // Reading `GET /plugins` stores the active ones in the module: a screen that asks for it turns off the plugins of later specs.
  setActivePlugins(null);
  resetThemeState();
  blurActiveElement();
});

afterEach(() => {
  removeLeftoverOverlays();
  resetThemeState();
  blurActiveElement();
});

if (!window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
