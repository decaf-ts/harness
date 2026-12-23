/**
 * @module harness-ui/path-input/harness-path-input/harness-path-input.component.spec
 * @summary Contract coverage for {@link DcfHarnessPathInputComponent}. Titles carry the check id of
 * the `harness-path-input` spec they prove.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { Component, ElementRef, input, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import type { Observable } from 'rxjs';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfHarnessModalComponent, DcfHarnessPathInputComponent } from '@harness/ui';
import type { HarnessUiApi } from '../../api/harness-api.service';
import type { IPathInputEntry, IPathInputListing } from './theme';
import { harnessPathInputTheme as theme } from './theme';

type Fixture = ComponentFixture<unknown>;
type ListEntries = (path?: string) => Observable<IPathInputListing>;

const directory = (name: string): IPathInputEntry => ({ name, type: 'directory' });
const file = (name: string): IPathInputEntry => ({ name, type: 'file' });

let mediaDark: WritableSignal<boolean>;
let listEntries: Mock<ListEntries>;

/** A modal with a path input, another field, and an opener outside it. */
@Component({
  imports: [DcfHarnessModalComponent, DcfHarnessPathInputComponent],
  template: `
    <button data-testid="outside">outside</button>
    <ngx-decaf-harness-modal title="Modal" [(open)]="open">
      <ngx-decaf-harness-path-input [listEntries]="source" />
      <input data-testid="other" />
    </ngx-decaf-harness-modal>
  `,
})
class ModalHostComponent {
  readonly open = signal(true);
  readonly source = (path?: string): Observable<IPathInputListing> => listEntries(path);
}

/** Two fields side by side, the second one in a panel that takes its content off the page. */
@Component({
  selector: 'dcf-probe-panel',
  template: `@if (open()) {
    <div><ng-content /></div>
  }`,
})
class PanelComponent {
  readonly open = input(true);
}

@Component({
  imports: [DcfHarnessPathInputComponent, PanelComponent],
  template: `
    <button data-testid="outside">outside</button>
    <ngx-decaf-harness-path-input data-testid="first" [listEntries]="source" />
    <dcf-probe-panel [open]="panel()">
      <ngx-decaf-harness-path-input data-testid="second" [listEntries]="source" />
    </dcf-probe-panel>
  `,
})
class PairHostComponent {
  readonly panel = signal(true);
  readonly source = (path?: string): Observable<IPathInputListing> => listEntries(path);
}

/** A field the caller can take off the page. */
@Component({
  imports: [DcfHarnessPathInputComponent],
  template: `@if (shown()) {
    <ngx-decaf-harness-path-input [(value)]="path" (valueChange)="log.push($event)" [listEntries]="source" />
  }`,
})
class RemovableHostComponent {
  readonly shown = signal(true);
  readonly path = signal('/srv/project');
  readonly log: string[] = [];
  readonly source = (path?: string): Observable<IPathInputListing> => listEntries(path);
}

describe('DcfHarnessPathInputComponent', () => {
  beforeEach(() => {
    mediaDark = signal(false);
    listEntries = vi.fn<ListEntries>((path = '/root') =>
      of({ path, entries: [directory('a'), file('z.md'), directory('b'), file('y.md'), { name: 'pipe', type: 'other' }] })
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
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

  afterEach(() => TestBed.resetTestingModule());

  function mount(inputs: Record<string, unknown> = {}): {
    fixture: ComponentFixture<DcfHarnessPathInputComponent>;
    component: DcfHarnessPathInputComponent;
    emitted: string[];
  } {
    const fixture = TestBed.createComponent(DcfHarnessPathInputComponent);
    for (const [key, value] of Object.entries({ listEntries, ...inputs })) fixture.componentRef.setInput(key, value);
    const emitted: string[] = [];
    fixture.componentInstance.value.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, emitted };
  }

  const rootOf = (fixture: Fixture): HTMLElement => fixture.nativeElement as HTMLElement;
  const byId = (fixture: Fixture, id: string): HTMLElement | null =>
    rootOf(fixture).querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const buttonOf = (fixture: Fixture, id: string): HTMLButtonElement | null =>
    byId(fixture, id)?.querySelector('button') ?? null;
  const inputOf = (fixture: Fixture, id = 'path-input-field'): HTMLInputElement =>
    byId(fixture, id)!.querySelector('input')!;
  const textOf = (element: Element | null | undefined): string => element?.textContent?.trim() ?? '';
  const rowsOf = (fixture: Fixture): HTMLElement[] =>
    Array.from(rootOf(fixture).querySelectorAll<HTMLElement>('[data-testid="path-input-row"]'));
  const segmentsOf = (fixture: Fixture): HTMLElement[] =>
    Array.from(rootOf(fixture).querySelectorAll<HTMLElement>('[data-testid="path-input-segment"]'));

  /** Focus and click a control, as a real click does. */
  function click(fixture: Fixture, target: string | HTMLElement | null | undefined): void {
    const button = typeof target === 'string' ? buttonOf(fixture, target) : target?.querySelector('button');
    expect(button, `button of ${String(target)}`).toBeTruthy();
    button!.focus();
    button!.click();
    fixture.detectChanges();
  }

  const browse = (fixture: Fixture): void => click(fixture, 'path-input-browse');
  const enter = (fixture: Fixture, name: string): void =>
    click(fixture, rowsOf(fixture).find((row) => textOf(row) === name));

  function type(fixture: Fixture, text: string, id?: string): void {
    const input = inputOf(fixture, id);
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function press(fixture: Fixture, key: string, target: EventTarget = document.activeElement ?? document): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  /** The focus is on an enabled element of the list. */
  function expectFocusInList(fixture: Fixture): void {
    const active = document.activeElement!;
    expect(byId(fixture, 'path-input-list')!.contains(active), active.outerHTML.slice(0, 120)).toBe(true);
    expect(active.matches(':disabled')).toBe(false);
  }

  function expectTheme(element: Element | null | undefined, classes: string): void {
    for (const token of classes.split(' ').filter(Boolean)) expect(element?.classList.contains(token), token).toBe(true);
  }

  describe('S1 input and opening the list', () => {
    it('[C1] writes the typed text to value and emits it, clearing included', () => {
      const { fixture, component, emitted } = mount();
      type(fixture, '/srv');
      expect(component.value()).toBe('/srv');
      expect(emitted).toEqual(['/srv']);

      inputOf(fixture).parentElement!.querySelector('button')!.click();
      fixture.detectChanges();
      expect(component.value()).toBe('');
      expect(emitted).toEqual(['/srv', '']);
      expect(inputOf(fixture).value).toBe('');
    });

    it('[C45] keeps the value when a navigation makes the kit input drop its own', async () => {
      const { fixture, component, emitted } = mount({ value: '/srv', createFolder: () => of('') });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      await TestBed.inject(Router).navigateByUrl('/?tab=1');
      fixture.detectChanges();
      expect(component.value()).toBe('/srv');
      expect(emitted).toEqual([]);
      expect(inputOf(fixture).value).toBe('/srv');
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('new');
    });

    it.each(['the caller removes the field', 'its host is destroyed'])('[C46] keeps the value when %s', (how) => {
      const fixture = TestBed.createComponent(RemovableHostComponent);
      const host = fixture.componentInstance;
      fixture.detectChanges();
      if (how === 'its host is destroyed') fixture.destroy();
      else {
        host.shown.set(false);
        fixture.detectChanges();
      }
      expect({ path: host.path(), log: host.log }).toEqual({ path: '/srv/project', log: [] });
      if (fixture.componentRef.hostView.destroyed) return;
      host.shown.set(true);
      fixture.detectChanges();
      expect(inputOf(fixture).value).toBe('/srv/project');
    });

    it('[C2] forwards the field inputs to the label and the input, and labels the browse button', () => {
      const { fixture } = mount({
        label: 'Folder',
        placeholder: 'Pick one',
        required: true,
        error: true,
        ariaDescribedBy: 'my-error',
        value: '/srv',
      });
      const input = inputOf(fixture);
      const label = rootOf(fixture).querySelector('label')!;
      expect(textOf(label)).toContain('Folder');
      expect(textOf(label)).toContain('*');
      expect(label.htmlFor).toBe(input.id);
      expect(input.value).toBe('/srv');
      expect(input.placeholder).toBe('Pick one');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toContain('my-error');
      expect(input.disabled).toBe(false);
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      expect(inputOf(fixture).disabled).toBe(true);
      expect(textOf(buttonOf(fixture, 'path-input-browse'))).toBe('harness.pathInput.browse');
    });

    it('[C3] keeps the list closed while disabled, and closes it when it becomes disabled', () => {
      const { fixture, component } = mount({ disabled: true });
      expect(buttonOf(fixture, 'path-input-browse')!.disabled).toBe(true);
      buttonOf(fixture, 'path-input-browse')!.click();
      component.handleToggleList();
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(listEntries).not.toHaveBeenCalled();

      fixture.componentRef.setInput('disabled', false);
      fixture.detectChanges();
      browse(fixture);
      expect(byId(fixture, 'path-input-list')).toBeTruthy();
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-list')).toBeNull();
    });

    it.each([
      [{ value: ' /srv/a ' }, ['/srv/a']],
      [{ value: '', startDir: '/w' }, ['/w']],
      [{ value: '' }, []],
    ])('[C4] lists the value, else startDir, else lets the source choose: %o', (inputs, args) => {
      const { fixture } = mount(inputs);
      browse(fixture);
      expect(listEntries.mock.calls).toEqual([args]);
    });

    it.each([
      [{ value: '/projeto/docs/leia.md' }, '/projeto/docs'],
      [{ value: '/leia.md' }, '/'],
      [{ value: '/projeto/docs/' }, '/projeto/docs/'],
      [{ value: 'docs/leia.md', startDir: '/w', pickMode: 'relative' }, '/w/docs'],
      [{ value: 'leia.md', startDir: '/w', pickMode: 'relative' }, '/w'],
      [{ value: '/etc/hosts', startDir: '/w' }, '/w'],
    ])('[C4] opens the folder of the chosen file in file mode: %o', (inputs, path) => {
      const { fixture } = mount({ target: 'file', ...inputs });
      browse(fixture);
      expect(listEntries.mock.calls).toEqual([[path]]);
    });

    it('[C5] closes an open list without listing again', () => {
      const { fixture } = mount();
      browse(fixture);
      const button = buttonOf(fixture, 'path-input-browse')!;
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(button.getAttribute('aria-controls')).toBe(byId(fixture, 'path-input-list')!.id);
      browse(fixture);
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.hasAttribute('aria-controls')).toBe(false);
      expect(listEntries).toHaveBeenCalledTimes(1);
    });

    it('[C6] shows the loading line while a listing is pending', () => {
      const answer = new Subject<IPathInputListing>();
      listEntries.mockReturnValue(answer);
      const { fixture } = mount();
      browse(fixture);
      const status = byId(fixture, 'path-input-loading');
      expect(status?.getAttribute('role')).toBe('status');
      expect(textOf(status)).toBe('harness.pathInput.loading');
      answer.next({ path: '/srv', entries: [directory('a')] });
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-loading')).toBeNull();
    });

    it('[C7] shows a failed listing and keeps up and breadcrumb working, on the first listing too', () => {
      listEntries.mockReturnValueOnce(throwError(() => new Error('No access here')));
      const { fixture } = mount({ value: '/srv/a/b' });
      browse(fixture);
      const alert = byId(fixture, 'path-input-list-error');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(textOf(alert)).toBe('No access here');
      expect(segmentsOf(fixture).map((segment) => segment.title)).toEqual(['/', '/srv', '/srv/a', '/srv/a/b']);

      click(fixture, 'path-input-up');
      expect(listEntries).toHaveBeenLastCalledWith('/srv/a');
      expect(byId(fixture, 'path-input-list-error')).toBeNull();

      listEntries.mockReturnValueOnce(throwError(() => new Error('No access here')));
      enter(fixture, 'a');
      expect(byId(fixture, 'path-input-list-error')).toBeTruthy();
      click(fixture, segmentsOf(fixture)[1]);
      expect(listEntries).toHaveBeenLastCalledWith('/srv');
      expect(byId(fixture, 'path-input-list-error')).toBeNull();
    });

    it('[C8] shows the empty line when the target shows no entry', () => {
      listEntries.mockReturnValue(of({ path: '/srv', entries: [file('a.md')] }));
      const { fixture } = mount();
      browse(fixture);
      const status = byId(fixture, 'path-input-empty');
      expect(status?.getAttribute('role')).toBe('status');
      expect(textOf(status)).toBe('harness.pathInput.empty');
      fixture.componentRef.setInput('target', 'file');
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-empty')).toBeNull();
    });

    it('[C9] shows only the answer of the last request', () => {
      const { fixture, component } = mount({ value: '/srv' });
      browse(fixture);
      const [a, b] = [new Subject<IPathInputListing>(), new Subject<IPathInputListing>()];
      listEntries.mockReturnValueOnce(a).mockReturnValueOnce(b);
      enter(fixture, 'a');
      enter(fixture, 'b');
      expect(listEntries.mock.calls.slice(1)).toEqual([['/srv/a'], ['/srv/b']]);
      b.next({ path: '/srv/b', entries: [directory('in-b')] });
      a.next({ path: '/srv/a', entries: [directory('in-a')] });
      fixture.detectChanges();
      expect(rowsOf(fixture).map(textOf)).toEqual(['in-b']);
      expect(component.currentPath()).toBe('/srv/b');
    });

    it('[C36] exposes the IDecafComponent surface and follows the dark palette', () => {
      const { fixture, component } = mount({ className: 'caller-class' });
      for (const member of [
        component.className,
        component.uid,
        component.locale,
        component.refreshing,
        component.enableDarkMode,
      ])
        expect(isSignal(member)).toBe(true);
      expect(component.uid()).toMatch(/^dcf-harness-path-input-/);
      expectTheme(byId(fixture, 'path-input'), `${theme.root} caller-class`);

      const dark = (): boolean => rootOf(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS);
      expect(dark()).toBe(false);
      mediaDark.set(true);
      fixture.detectChanges();
      expect(dark()).toBe(true);
      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(dark()).toBe(false);
    });

    it('[C37] drops answers that arrive after the list closed', () => {
      const listing = new Subject<IPathInputListing>();
      const created = new Subject<string>();
      const { fixture, component } = mount({ createFolder: () => created });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      listEntries.mockReturnValue(listing);
      enter(fixture, 'a');
      browse(fixture);
      const calls = listEntries.mock.calls.length;
      listing.next({ path: '/late', entries: [] });
      created.next('/late');
      fixture.detectChanges();
      expect(component.listOpen()).toBe(false);
      expect(listEntries).toHaveBeenCalledTimes(calls);

      browse(fixture);
      expect(component.listed()).toBeNull();
      expect(component.creating()).toBe(false);
    });

    it('[C37] drops answers that arrive after the component is destroyed', async () => {
      const listing = new Subject<IPathInputListing>();
      const created = new Subject<string>();
      let resolve!: (path: string) => void;
      const pickPath = (): Promise<string> => new Promise((done) => (resolve = done));
      const { fixture, component, emitted } = mount({ createFolder: () => created, pickPath });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      listEntries.mockReturnValue(listing);
      enter(fixture, 'a');
      const picking = component.handlePickPath();
      const calls = listEntries.mock.calls.length;
      const removed = vi.spyOn(document, 'removeEventListener');
      fixture.destroy();
      expect(removed).toHaveBeenCalledWith('keydown', expect.any(Function), true);
      listing.next({ path: '/late', entries: [] });
      created.next('/late');
      resolve('/late');
      await picking;
      expect(component.listed()?.path).toBe('/root');
      expect(component.value()).toBe('');
      expect(emitted).toEqual([]);
      expect(listEntries).toHaveBeenCalledTimes(calls);
    });

    it('[C38] resolves a relative value against startDir', () => {
      const { fixture } = mount({ value: 'docs/wiki', startDir: '/w', pickMode: 'relative' });
      browse(fixture);
      expect(listEntries.mock.calls).toEqual([['/w/docs/wiki']]);
    });

    it('[C44] keeps the last good listing after a failure, with use and create disabled until the next one', () => {
      const { fixture, component } = mount({ value: '/srv', createFolder: () => of('') });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      const disabled = (): boolean[] =>
        ['path-input-use', 'path-input-create'].map((id) => buttonOf(fixture, id)!.disabled);
      expect(disabled()).toEqual([false, false]);

      listEntries.mockReturnValueOnce(throwError(() => new Error('nope')));
      enter(fixture, 'a');
      expect(component.currentPath()).toBe('/srv');
      expect(rowsOf(fixture).map(textOf)).toEqual(['a', 'b']);
      expect(disabled()).toEqual([true, true]);

      const answer = new Subject<IPathInputListing>();
      listEntries.mockReturnValueOnce(answer);
      enter(fixture, 'b');
      expect(disabled()).toEqual([true, true]);
      answer.next({ path: '/srv/b', entries: [] });
      fixture.detectChanges();
      expect(disabled()).toEqual([false, false]);
    });
  });

  describe('S2 navigating folders', () => {
    it.each([
      ['/srv/', 'a', '/srv/a'],
      ['/', 'a', '/a'],
      ['/srv', 'a b', '/srv/a b'],
    ])('[C10] enters a folder: %s + %s lists %s and keeps the value', (path, name, joined) => {
      listEntries.mockReturnValue(of({ path, entries: [directory(name)] }));
      const { fixture, component, emitted } = mount({ value: '/typed' });
      browse(fixture);
      enter(fixture, name);
      expect(listEntries).toHaveBeenLastCalledWith(joined);
      expect(component.value()).toBe('/typed');
      expect(emitted).toEqual([]);
    });

    it('[C11] renders names as given, with no case change', () => {
      listEntries.mockReturnValue(of({ path: '/srv/myDir', entries: [directory('lower Case')] }));
      const { fixture } = mount();
      browse(fixture);
      const row = rowsOf(fixture)[0].querySelector('button')!;
      const segment = segmentsOf(fixture)[2].querySelector('button')!;
      expect(textOf(row)).toBe('lower Case');
      expect(textOf(segment)).toBe('myDir');
      expect(row.classList.contains('normal-case!')).toBe(true);
      expect(segment.classList.contains('normal-case')).toBe(true);
      // jsdom has no compiled utilities, so the computed `none` is read in the browser.
      expect(getComputedStyle(segment).textTransform).not.toBe('capitalize');
    });

    it('[C12] lists the parent with the up button', () => {
      const { fixture } = mount({ value: '/srv/a/b' });
      browse(fixture);
      const up = buttonOf(fixture, 'path-input-up')!;
      expect(up.getAttribute('aria-label')).toBe('harness.pathInput.up');
      expect(byId(fixture, 'path-input-up')!.parentElement!.title).toBe('harness.pathInput.up');
      for (const parent of ['/srv/a', '/srv', '/']) {
        click(fixture, 'path-input-up');
        expect(listEntries).toHaveBeenLastCalledWith(parent);
      }
    });

    it.each([
      ['/', undefined],
      ['', undefined],
      ['/w/', '/w'],
      ['/w', '/w/'],
    ])('[C13] disables up when the listed path is "%s" and startDir is %s', (path, startDir) => {
      listEntries.mockReturnValue(of({ path, entries: [] }));
      const { fixture, component } = mount({ startDir });
      browse(fixture);
      expect(buttonOf(fixture, 'path-input-up')!.disabled).toBe(true);
      component.handleUp();
      expect(listEntries).toHaveBeenCalledTimes(1);
    });

    it.each(['/etc', '/work', '/w/../etc'])('[C14] never leaves startDir: a typed %s lists it', (value) => {
      const { fixture } = mount({ value, startDir: '/w' });
      browse(fixture);
      expect(listEntries.mock.calls).toEqual([['/w']]);
      expect(buttonOf(fixture, 'path-input-up')!.disabled).toBe(true);
      expect(segmentsOf(fixture)[0].querySelector('button')).toBeNull();
    });

    it('[C14] keeps the requested path when the source answers one outside startDir', () => {
      listEntries.mockImplementation((path) => of({ path: `/real${path}`, entries: [directory('a'), directory('..')] }));
      const { fixture, component } = mount({ startDir: '/w' });
      browse(fixture);
      expect(component.currentPath()).toBe('/w');
      enter(fixture, '..');
      expect(listEntries).toHaveBeenLastCalledWith('/w');
      enter(fixture, 'a');
      expect(listEntries).toHaveBeenLastCalledWith('/w/a');
    });

    it('[C15] lists a breadcrumb level, and renders the ones above startDir as text', () => {
      const { fixture } = mount({ value: '/srv/a/b' });
      browse(fixture);
      expect(segmentsOf(fixture).map((segment) => textOf(segment.firstElementChild))).toEqual(['/', 'srv', 'a', 'b']);
      expect(segmentsOf(fixture).map((segment) => segment.getAttribute('aria-current'))).toEqual([
        null,
        null,
        null,
        'location',
      ]);
      click(fixture, segmentsOf(fixture)[2]);
      expect(listEntries).toHaveBeenLastCalledWith('/srv/a');
      expect(segmentsOf(fixture)).toHaveLength(3);

      fixture.componentRef.setInput('startDir', '/srv/a');
      fixture.detectChanges();
      expect(segmentsOf(fixture).map((segment) => !!segment.querySelector('button'))).toEqual([false, false, true]);
    });

    it('[C16] closes the list on Escape and leaves the key alone when closed', () => {
      const { fixture, component } = mount({ value: '/srv' });
      browse(fixture);
      expect(press(fixture, 'a').defaultPrevented).toBe(false);
      expect(press(fixture, 'Escape').defaultPrevented).toBe(true);
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(component.value()).toBe('/srv');
      expect(press(fixture, 'Escape').defaultPrevented).toBe(false);
    });

    it('[C16] closes the list the key was pressed in when two are open', () => {
      const fixture = TestBed.createComponent(PairHostComponent);
      fixture.detectChanges();
      const listOf = (id: string): Element | null => byId(fixture, id)!.querySelector('[data-testid="path-input-list"]');
      for (const id of ['first', 'second']) click(fixture, byId(fixture, id));
      expect(listOf('first')).toBeTruthy();
      press(fixture, 'Escape', listOf('second')!.querySelector('[data-testid="path-input-row"] button')!);
      expect(listOf('second')).toBeNull();
      expect(listOf('first')).toBeTruthy();
    });

    it('[C39] keeps the focus in the list when a listing replaces or disables the focused control', () => {
      const answer = new Subject<IPathInputListing>();
      const { fixture } = mount({ value: '/srv' });
      browse(fixture);
      listEntries.mockReturnValueOnce(answer);
      enter(fixture, 'a');
      expectFocusInList(fixture);
      answer.next({ path: '/srv/a', entries: [] });
      fixture.detectChanges();
      expect(document.activeElement).toBe(byId(fixture, 'path-input-list'));

      click(fixture, 'path-input-up');
      expect(document.activeElement).toBe(buttonOf(fixture, 'path-input-up'));
      click(fixture, 'path-input-up');
      expect(buttonOf(fixture, 'path-input-up')!.disabled).toBe(true);
      expectFocusInList(fixture);
    });

    it('[C39] does not take back a focus the user moved to the input', () => {
      const answer = new Subject<IPathInputListing>();
      const { fixture } = mount();
      browse(fixture);
      listEntries.mockReturnValueOnce(answer);
      enter(fixture, 'a');
      inputOf(fixture).focus();
      answer.next({ path: '/srv/a', entries: [] });
      fixture.detectChanges();
      expect(document.activeElement).toBe(inputOf(fixture));
    });

    it('[C39] returns the focus to the browse button after a choice and after Escape', () => {
      const { fixture } = mount({ target: 'file' });
      const button = buttonOf(fixture, 'path-input-browse');
      browse(fixture);
      enter(fixture, 'z.md');
      expect(document.activeElement).toBe(button);

      fixture.componentRef.setInput('target', 'folder');
      browse(fixture);
      click(fixture, 'path-input-use');
      expect(document.activeElement).toBe(button);

      browse(fixture);
      inputOf(fixture).focus();
      press(fixture, 'Escape');
      expect(document.activeElement).toBe(button);
    });

    it.each(['list', 'other'])('[C40] closes the list before the modal, with the focus in the %s', async (place) => {
      const fixture = TestBed.createComponent(ModalHostComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      browse(fixture);
      const focused =
        place === 'list' ? rowsOf(fixture)[0].querySelector('button')! : byId(fixture, 'other')!;
      focused.focus();
      press(fixture, 'Escape');
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(fixture.componentInstance.open()).toBe(true);
      expect(document.activeElement).toBe(
        place === 'list' ? buttonOf(fixture, 'path-input-browse') : byId(fixture, 'other')
      );
      press(fixture, 'Escape');
      expect(fixture.componentInstance.open()).toBe(false);
    });

    it('[C40] closes the list before the modal after the clear button of the field', async () => {
      const fixture = TestBed.createComponent(ModalHostComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      type(fixture, '/srv');
      browse(fixture);
      const clear = inputOf(fixture).parentElement!.querySelector('button')!;
      clear.focus();
      clear.click();
      fixture.detectChanges();
      expect(inputOf(fixture).value).toBe('');
      expect(document.activeElement).toBe(inputOf(fixture));
      press(fixture, 'Escape');
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(fixture.componentInstance.open()).toBe(true);
    });

    it('[C40] leaves an Escape pressed in a dialog that does not hold the field', () => {
      const { fixture } = mount();
      browse(fixture);
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      document.body.append(dialog);
      expect(press(fixture, 'Escape', dialog).defaultPrevented).toBe(false);
      dialog.remove();
      expect(byId(fixture, 'path-input-list')).toBeTruthy();
    });

    it('[C40] leaves Escape alone while a closed panel keeps the open list off the page', () => {
      const fixture = TestBed.createComponent(PairHostComponent);
      fixture.detectChanges();
      click(fixture, byId(fixture, 'second'));
      fixture.componentInstance.panel.set(false);
      fixture.detectChanges();
      expect(byId(fixture, 'second')).toBeNull();
      expect(press(fixture, 'Escape', byId(fixture, 'outside')!).defaultPrevented).toBe(false);

      fixture.componentInstance.panel.set(true);
      fixture.detectChanges();
      expect(press(fixture, 'Escape', byId(fixture, 'outside')!).defaultPrevented).toBe(true);
    });
  });

  describe('S3 choosing a folder or a file', () => {
    it('[C17] shows only folders and the use button for a folder', () => {
      const { fixture } = mount();
      browse(fixture);
      expect(rowsOf(fixture).map(textOf)).toEqual(['a', 'b']);
      expect(textOf(buttonOf(fixture, 'path-input-use'))).toBe('harness.pathInput.useFolder');
    });

    it.each([
      ['absolute', '/w/docs'],
      ['relative', 'docs'],
    ])('[C18] writes the listed folder in %s mode, emits once and closes', (pickMode, written) => {
      const { fixture, component, emitted } = mount({ startDir: '/w', pickMode });
      listEntries.mockReturnValue(of({ path: '/w/docs', entries: [] }));
      browse(fixture);
      click(fixture, 'path-input-use');
      expect(component.value()).toBe(written);
      expect(emitted).toEqual([written]);
      expect(byId(fixture, 'path-input-list')).toBeNull();
    });

    it('[C19] shows folders first, then files, and no use button for a file', () => {
      const { fixture } = mount({ target: 'file' });
      browse(fixture);
      expect(rowsOf(fixture).map(textOf)).toEqual(['a', 'b', 'z.md', 'y.md']);
      expect(rowsOf(fixture).map((row) => row.dataset['type'])).toEqual(['directory', 'directory', 'file', 'file']);
      expect(byId(fixture, 'path-input-use')).toBeNull();
    });

    it.each([
      ['absolute', '/w/z.md'],
      ['relative', 'z.md'],
    ])('[C20] writes the clicked file in %s mode, emits once and closes', (pickMode, written) => {
      const { fixture, component, emitted } = mount({ target: 'file', startDir: '/w', pickMode });
      browse(fixture);
      enter(fixture, 'z.md');
      expect(component.value()).toBe(written);
      expect(emitted).toEqual([written]);
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(listEntries).toHaveBeenCalledTimes(1);
    });

    it.each(['folder', 'file'])('[C21] never shows an entry of type other for a %s', (target) => {
      const { fixture } = mount({ target });
      browse(fixture);
      expect(rowsOf(fixture).map(textOf)).not.toContain('pipe');
    });

    it.each([
      ['relative', '/w/docs/wiki', 'docs/wiki'],
      ['relative', '/w', ''],
      ['absolute', '/w/docs/wiki', '/w/docs/wiki'],
    ])('[C22] writes in %s mode: %s gives "%s"', (pickMode, path, written) => {
      const { fixture, component } = mount({ value: '/w/typed', startDir: '/w', pickMode });
      listEntries.mockReturnValue(of({ path, entries: [] }));
      browse(fixture);
      click(fixture, 'path-input-use');
      expect(component.value()).toBe(written);
    });

    it('[C23] writes the absolute path for relative without startDir', () => {
      const { fixture, component } = mount({ value: '/w/docs', pickMode: 'relative', target: 'file' });
      browse(fixture);
      enter(fixture, 'z.md');
      expect(component.value()).toBe('/w/z.md');
    });

    it.each([
      ['absolute', ['/w/a', '/w/b', '/w/z.md', '/w/y.md']],
      ['relative', ['a', 'b', 'z.md', 'y.md']],
    ])('[C24] gives each row the title it would write in %s mode', (pickMode, titles) => {
      const { fixture } = mount({ target: 'file', startDir: '/w', pickMode });
      browse(fixture);
      expect(rowsOf(fixture).map((row) => row.title)).toEqual(titles);
    });
  });

  describe('S4 creating a folder and the host chooser', () => {
    it('[C25] renders the create row only with a createFolder source', () => {
      const { fixture } = mount();
      browse(fixture);
      expect(byId(fixture, 'path-input-folder-name')).toBeNull();
      expect(byId(fixture, 'path-input-create')).toBeNull();
      fixture.componentRef.setInput('createFolder', () => of(''));
      fixture.detectChanges();
      const input = inputOf(fixture, 'path-input-folder-name');
      const label = rootOf(fixture).querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
      expect(textOf(label)).toBe('harness.pathInput.newFolder');
      expect(textOf(buttonOf(fixture, 'path-input-create'))).toBe('harness.pathInput.createFolder');
    });

    it('[C26] disables create for a blank name and while a create is pending', () => {
      const createFolder = vi.fn(() => new Subject<string>());
      const { fixture, component } = mount({ createFolder });
      browse(fixture);
      const create = (): HTMLButtonElement => buttonOf(fixture, 'path-input-create')!;
      expect(create().disabled).toBe(true);
      type(fixture, '  ', 'path-input-folder-name');
      expect(create().disabled).toBe(true);
      type(fixture, 'new', 'path-input-folder-name');
      expect(create().disabled).toBe(false);
      click(fixture, 'path-input-create');
      expect(create().disabled).toBe(true);
      expectFocusInList(fixture);
      component.handleCreateFolder();
      expect(createFolder).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['/srv/new', '/srv/new'],
      ['', '/srv'],
    ])('[C27] creates once with the trimmed name, clears it and lists: "%s" lists %s', (created, listedNext) => {
      const createFolder = vi.fn(() => of(created));
      const { fixture } = mount({ value: '/srv', createFolder });
      browse(fixture);
      type(fixture, ' new ', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      expect(createFolder.mock.calls).toEqual([['/srv', 'new']]);
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('');
      expect(listEntries.mock.calls).toEqual([['/srv'], [listedNext]]);
    });

    it('[C27] lists the joined path when the created one is outside startDir', () => {
      const { fixture } = mount({ startDir: '/w', createFolder: () => of('/real/w/new') });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      expect(listEntries).toHaveBeenLastCalledWith('/w/new');
    });

    it('[C27] does not move a user who went to another folder before the answer', () => {
      const created = new Subject<string>();
      const { fixture, component } = mount({ value: '/srv', createFolder: () => created });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      enter(fixture, 'a');
      created.next('/srv/new');
      fixture.detectChanges();
      expect(component.currentPath()).toBe('/srv/a');
      expect(listEntries.mock.calls).toEqual([['/srv'], ['/srv/a']]);
      expect(component.creating()).toBe(false);
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('');
    });

    it('[C27] keeps a name typed for another folder when a late answer arrives', () => {
      const created = new Subject<string>();
      const { fixture } = mount({ value: '/srv', createFolder: () => created });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      enter(fixture, 'a');
      type(fixture, 'other', 'path-input-folder-name');
      created.next('/srv/new');
      fixture.detectChanges();
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('other');
    });

    it('[C27] shows the new folder to a user who came back to its parent before the answer', () => {
      const created = new Subject<string>();
      const { fixture, component } = mount({ value: '/srv', createFolder: () => created });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      enter(fixture, 'a');
      click(fixture, 'path-input-up');
      listEntries.mockReturnValueOnce(of({ path: '/srv', entries: [directory('new')] }));
      created.next('/srv/new');
      fixture.detectChanges();
      expect(component.currentPath()).toBe('/srv');
      expect(rowsOf(fixture).map(textOf)).toEqual(['new']);
    });

    it('[C27] empties the name with the clear button of its input, and only the name', () => {
      const { fixture, component } = mount({ value: '/srv', createFolder: () => of('') });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      inputOf(fixture, 'path-input-folder-name').parentElement!.querySelector('button')!.click();
      fixture.detectChanges();
      expect(component.folderName()).toBe('');
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('');
      expect(component.value()).toBe('/srv');
    });

    it('[C28] shows a failed create and keeps the typed name and the rows', () => {
      const { fixture } = mount({ createFolder: () => throwError(() => new Error('Already there')) });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      const alert = byId(fixture, 'path-input-create-error');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(textOf(alert)).toBe('Already there');
      expect(inputOf(fixture, 'path-input-folder-name').value).toBe('new');
      expect(rowsOf(fixture)).toHaveLength(2);
      expect(buttonOf(fixture, 'path-input-create')!.disabled).toBe(false);
    });

    it('[C29] writes the path of the host chooser and ignores a dismissed one', async () => {
      let dismiss!: (path: null) => void;
      const pickPath = vi
        .fn<() => Promise<string | null>>()
        .mockReturnValueOnce(new Promise((resolve) => (dismiss = resolve)))
        .mockResolvedValue('/w/docs');
      const { fixture, component, emitted } = mount({ value: '/typed', startDir: '/w', pickMode: 'relative', pickPath });
      expect(textOf(buttonOf(fixture, 'path-input-choose'))).toBe('harness.pathInput.chooseOnDisk');
      click(fixture, 'path-input-choose');
      click(fixture, 'path-input-choose');
      expect(pickPath).toHaveBeenCalledTimes(1);
      dismiss(null);
      await fixture.whenStable();
      expect(component.value()).toBe('/typed');
      expect(emitted).toEqual([]);

      browse(fixture);
      click(fixture, 'path-input-choose');
      await vi.waitFor(() => expect(emitted).toEqual(['docs']));
      fixture.detectChanges();
      expect(component.value()).toBe('docs');
      expect(byId(fixture, 'path-input-list')).toBeNull();
      expect(byId(fixture, 'path-input-choose')).toBeTruthy();
    });

    it('[C29] hides the host chooser for good after a rejection', async () => {
      const { fixture, component } = mount({ value: '/typed', pickPath: () => Promise.reject(new Error('no display')) });
      click(fixture, 'path-input-choose');
      await vi.waitFor(() => expect(component.pickPathFailed()).toBe(true));
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-choose')).toBeNull();
      expect(document.activeElement).toBe(buttonOf(fixture, 'path-input-browse'));
      expect(component.value()).toBe('/typed');
      fixture.componentRef.setInput('pickPath', () => Promise.resolve('/x'));
      fixture.detectChanges();
      expect(byId(fixture, 'path-input-choose')).toBeNull();
    });

    it('[C41] writes a host-chosen path outside startDir as absolute', async () => {
      const { fixture, emitted } = mount({ startDir: '/w', pickMode: 'relative', pickPath: () => Promise.resolve('/etc') });
      click(fixture, 'path-input-choose');
      await vi.waitFor(() => expect(emitted).toEqual(['/etc']));
    });

    it('[C42] takes HarnessUiApi as the source without a cast', () => {
      const list = vi.fn<HarnessUiApi['workspacePickerList']>((path = '/root') =>
        of({ path, entries: [{ name: 'a', type: 'directory' }], truncated: false })
      );
      const create = vi.fn<HarnessUiApi['workspacePickerCreate']>((path, name) => of(`${path}/${name}`));
      const api: Pick<HarnessUiApi, 'workspacePickerList' | 'workspacePickerCreate'> = {
        workspacePickerList: list,
        workspacePickerCreate: create,
      };
      const source: ReturnType<DcfHarnessPathInputComponent['listEntries']> = (path) => api.workspacePickerList(path);
      const creator: ReturnType<DcfHarnessPathInputComponent['createFolder']> = (path, name) =>
        api.workspacePickerCreate(path, name);
      const { fixture } = mount({ listEntries: source, createFolder: creator });
      browse(fixture);
      expect(rowsOf(fixture).map(textOf)).toEqual(['a']);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      expect(list).toHaveBeenLastCalledWith('/root/new');
    });
  });

  describe('S5 theme contract', () => {
    it('[C31] uses only harness tokens or light and dark pairs for colours', () => {
      const colour =
        /^(bg|text|border|ring|outline|shadow|fill|stroke|from|via|to|divide|decoration|caret|accent|placeholder)-(\[.+\]|\(.+\)|white|black|(?:[a-z]+-)*[a-z]+-\d{2,3})(?:\/.+)?$/;
      let checked = 0;
      for (const slot of Object.values(theme)) {
        const tokens = slot.split(' ');
        for (const token of tokens.filter((value) => !value.includes('dark:'))) {
          const [, utility, value] = colour.exec(token.replace(/^(?:[a-z-]+:)+/, '')) ?? [];
          // `text-[0.8125rem]` and `text-[length:calc(var(--dcf-font-size)*13/14)]` are sizes.
          if (!utility || /^\[[\d.]+rem\]$/.test(value) || /^\[length:calc\(var\(--dcf-font-size\)\*[\d.]+\/14\)\]$/.test(value)) continue;
          checked++;
          const paired = tokens.some((other) => other.startsWith('dark:') && other.includes(`${utility}-`));
          expect(value.includes('var(--dcf-harness-') || paired, token).toBe(true);
        }
      }
      expect(checked).toBeGreaterThan(3);
    });

    it('renders every theme slot', () => {
      const { fixture } = mount({ value: '/srv/a', startDir: '/srv', createFolder: () => throwError(() => new Error('no')) });
      browse(fixture);
      type(fixture, 'new', 'path-input-folder-name');
      click(fixture, 'path-input-create');
      const rendered = new Set<string>();
      const collect = (): void => {
        const elements = Array.from(rootOf(fixture).querySelectorAll('*'));
        for (const [slot, classes] of Object.entries(theme))
          if (elements.some((element) => classes.split(' ').every((token) => element.classList.contains(token))))
            rendered.add(slot);
      };
      collect();
      listEntries.mockReturnValue(of({ path: '/srv', entries: [] }));
      click(fixture, 'path-input-up');
      collect();
      expect(Object.keys(theme).filter((slot) => !rendered.has(slot))).toEqual([]);
    });

    it('references only ids that exist', () => {
      const { fixture } = mount({ label: 'Folder', createFolder: () => of('') });
      browse(fixture);
      for (const attribute of ['for', 'aria-controls', 'aria-labelledby'])
        for (const element of Array.from(rootOf(fixture).querySelectorAll(`[${attribute}]`)))
          expect(document.getElementById(element.getAttribute(attribute)!), attribute).toBeTruthy();
    });
  });
});
