import '@angular/compiler';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { HARNESS_UI_API_BASE } from '@harness/ui';
import { DcfHarnessWorkspacesApprovalPinComponent } from './approval-pin.component';

const BASE = '/api/workspace-settings';

describe('DcfHarnessWorkspacesApprovalPinComponent', () => {
  let fixture: ComponentFixture<DcfHarnessWorkspacesApprovalPinComponent>;
  let http: HttpTestingController;

  const root = (): HTMLElement => fixture.nativeElement;
  const find = <T extends Element = HTMLElement>(selector: string): T | null =>
    root().querySelector<T>(selector) ?? document.body.querySelector<T>(selector);
  const click = (testid: string): void => find(`[data-testid="${testid}"] button`)?.click();
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  // One box per digit: what is typed in the first one spreads over the others.
  const type = (name: string, value: string): void => {
    const input = find<HTMLInputElement>(`input[name="${name}-0"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = async (): Promise<void> => {
    find('[data-testid="approval-pin-form"] form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  };
  const boxes = (name: string): number =>
    document.body.querySelectorAll(`input[name^="${name}-"]`).length || root().querySelectorAll(`input[name^="${name}-"]`).length;
  const toggle = async (): Promise<void> => {
    find<HTMLElement>('[data-testid="approval-pin-enabled"] input, [data-testid="approval-pin-enabled"] ion-toggle')!.click();
    await settle();
  };
  const start = async (state: { enabled: boolean; saved: boolean; length: number }, digits = 4): Promise<void> => {
    fixture = TestBed.createComponent(DcfHarnessWorkspacesApprovalPinComponent);
    fixture.detectChanges();
    http.expectOne(`${BASE}/pin`).flush(state);
    http.expectOne(BASE).flush({ approvalPinLength: digits });
    await settle();
  };
  const sent = (): { body: unknown; flush: (answer: object, options?: object) => void } => {
    const request = http.expectOne({ method: 'PUT', url: `${BASE}/pin` });
    return { body: request.request.body, flush: (answer, options) => request.flush(answer, options as never) };
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: HARNESS_UI_API_BASE, useValue: '/api' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('turning it on with no PIN asks to create one of the chosen length, both entries equal', async () => {
    await start({ enabled: false, saved: false, length: 0 }, 5);
    click('approval-pin-create');
    await settle();
    expect(boxes('pin')).toBe(5);
    type('pin', '48213');
    type('repeat', '48214');
    await submit();
    expect(find('[data-testid="approval-pin-error"]')?.textContent).toContain('mismatch');

    type('repeat', '48213');
    await submit();
    const request = sent();
    expect(request.body).toEqual({ pin: '48213', currentPin: '' });
    request.flush({ enabled: true, saved: true, length: 5 });
    await settle();
    expect(find('[data-testid="approval-pin-change"]')).not.toBeNull();
  });

  it('asks the saved PIN, in its own length, to turn it off, and says when it is wrong', async () => {
    await start({ enabled: true, saved: true, length: 6 }, 4);
    await toggle();
    expect(boxes('currentPin')).toBe(6);
    type('currentPin', '000000');
    await submit();
    const request = sent();
    expect(request.body).toEqual({ enabled: false, currentPin: '000000' });
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(find('[data-testid="approval-pin-error"]')?.textContent).toContain('wrong');
  });

  it('turns a saved PIN on without asking it', async () => {
    await start({ enabled: false, saved: true, length: 4 });
    expect(find('[data-testid="approval-pin-change"]')).toBeNull();
    await toggle();
    const request = sent();
    expect(request.body).toEqual({ enabled: true });
    request.flush({ enabled: true, saved: true, length: 4 });
    await settle();
  });

  it('takes a PIN of unknown length in a password field, and saves the chosen length', async () => {
    await start({ enabled: true, saved: true, length: 0 });
    click('approval-pin-remove');
    await settle();
    expect(boxes('currentPin')).toBe(0);
    expect(find('[data-testid="approval-pin-form"] input[type="password"]')).not.toBeNull();

    (fixture.componentInstance as unknown as { lengthControl: { setValue(v: string): void } }).lengthControl.setValue('8');
    const request = http.expectOne({ method: 'PUT', url: BASE });
    expect(request.request.body).toEqual({ approvalPinLength: 8 });
    request.flush({});
    await settle();
  });
});
