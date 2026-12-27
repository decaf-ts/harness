import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NgxMenuService } from '@decaf-ts/for-angular';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { SettingsMenuService } from '../settings-menu/settings-menu.component';
import { SettingsMenuTopComponent } from './settings-menu-top.component';

describe('SettingsMenuTopComponent', () => {
  const settings = { query: signal(''), nothingFound: signal(false) };
  const menu = { collapsed: signal(true), persistMenuState: vi.fn(), applyChosenMenuState: vi.fn() };

  const create = (collapsed: boolean) => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: SettingsMenuService, useValue: settings },
        { provide: NgxMenuService, useValue: menu },
        {
          provide: HarnessPreferencesService,
          useValue: { general: signal({ sideMenu: 'button' }), workspace: signal({ sidebarActions: 'icons' }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(SettingsMenuTopComponent);
    fixture.componentRef.setInput('collapsed', collapsed);
    fixture.detectChanges();
    return fixture;
  };
  const find = (root: HTMLElement, testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

  beforeEach(() => settings.query.set(''));

  it('draws the box, then Home, and clears the text on Escape', async () => {
    const fixture = create(false);
    const root: HTMLElement = fixture.nativeElement;
    const box = find(root, 'settings-menu-search')!;
    expect(box.compareDocumentPosition(find(root, 'shell-menu-action-home')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const input = box.querySelector('input')!;
    input.value = 'git';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(settings.query()).toBe('git'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(settings.query()).toBe('');
    expect(input.value).toBe('');
  });

  it('in the rail drops the text, and the magnifier opens the menu and focuses the box', async () => {
    settings.query.set('git');
    const fixture = create(true);
    const root: HTMLElement = fixture.nativeElement;
    document.body.appendChild(root);
    expect(settings.query()).toBe('');
    expect(find(root, 'settings-menu-search')).toBeNull();
    find(root, 'settings-menu-search-open')!.querySelector('button')!.click();
    expect(menu.persistMenuState).toHaveBeenCalledWith(false, true);
    fixture.componentRef.setInput('collapsed', false);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(find(root, 'settings-menu-search')!.querySelector('input'));
    });
    root.remove();
  });
});
