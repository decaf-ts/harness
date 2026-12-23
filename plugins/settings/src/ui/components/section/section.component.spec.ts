import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { DcfHarnessSettingsSectionComponent } from './section.component';

@Component({
  imports: [DcfHarnessSettingsSectionComponent],
  template: `
    <ngx-decaf-harness-settings-section uid="rows" label="Title" [children]="fields">
      <p data-testid="projected">A row of mine</p>
    </ngx-decaf-harness-settings-section>
  `,
})
class HostComponent {
  readonly fields = [
    { tag: 'ngx-decaf-input', props: { name: 'narrow', label: 'Narrow' } },
    { tag: 'ngx-decaf-input', props: { name: 'wide', label: 'Wide', fullWidth: true } },
  ] as never;
}

describe('DcfHarnessSettingsSectionComponent', () => {
  it('draws a full width field without a row, and projected rows under the fields', async () => {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelectorAll('input')).toHaveLength(2);
    });
    const [narrow, wide] = root.querySelectorAll('input');
    expect(narrow.closest('[data-testid="settings-item"]')).not.toBeNull();
    expect(wide.closest('[data-testid="settings-item"]')).toBeNull();
    // The wide one keeps its label; the narrow one is named by the row.
    expect(wide.closest('ngx-decaf-input')?.textContent).toContain('Wide');
    expect(root.querySelector('section > [data-testid="projected"]')).not.toBeNull();
    expect(root.querySelector('h3')?.getAttribute('tabindex')).toBe('-1');
    fixture.destroy();
  });
});
