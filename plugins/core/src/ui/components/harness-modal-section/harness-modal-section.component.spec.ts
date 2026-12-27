/**
 * @module harness-core/ui/components/harness-modal-section/harness-modal-section.component.spec
 * @summary Contract coverage for {@link DcfHarnessModalSectionComponent}.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { Component, ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfHarnessModalSectionComponent } from './harness-modal-section.component';
import { harnessModalSectionTheme } from './theme';

@Component({
  imports: [DcfHarnessModalSectionComponent],
  template: `<ngx-decaf-harness-modal-section className="max-h-60 caller"><p id="content">text</p></ngx-decaf-harness-modal-section>`,
})
class HostComponent {}

describe('DcfHarnessModalSectionComponent', () => {
  let mediaDark: WritableSignal<boolean>;

  beforeEach(() => {
    mediaDark = signal(false);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: mediaDark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
      ],
    });
  });

  it('[C19] renders its content in a wrapping block that scrolls only vertically', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const block = (fixture.nativeElement as HTMLElement).querySelector('#content')!.parentElement!;
    const expected = `${harnessModalSectionTheme.section} max-h-60 caller`.split(' ');
    for (const token of [...expected, 'overflow-x-hidden', 'overflow-y-auto']) {
      expect(block.classList.contains(token), `class ${token}`).toBe(true);
    }
    expect(harnessModalSectionTheme.section).toMatch(/\bwrap-/);
  });

  it('exposes the IDecafComponent surface and follows the dark palette', () => {
    const fixture = TestBed.createComponent(DcfHarnessModalSectionComponent);
    const component = fixture.componentInstance;
    const surface = [component.className, component.uid, component.locale, component.refreshing, component.enableDarkMode];
    for (const member of surface) expect(isSignal(member)).toBe(true);
    const host = fixture.nativeElement as HTMLElement;
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });
});
