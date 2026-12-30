import '@angular/compiler';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { HARNESS_UI_API_BASE } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_READS } from '@decaf-ts/harness-core/ui/shell';
import { READ_ITEM } from '@decaf-ts/harness/shared';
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
  const enter = async (name: string, value: string): Promise<void> => {
    const input = find<HTMLInputElement>(`input[name="${name}-0"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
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

  it('creating asks the new PIN of the chosen length twice and saves it', async () => {
    await start({ enabled: false, saved: false, length: 0 }, 5);
    click('approval-pin-create');
    await settle();
    expect(boxes('pin')).toBe(5);
    await enter('pin', '48213');
    await enter('pin', '48213');
    const request = sent();
    expect(request.body).toEqual({ pin: '48213', currentPin: '' });
    request.flush({ enabled: true, saved: true, length: 5 });
    await settle();
    expect(find('[data-testid="approval-pin-update"]')).not.toBeNull();
    expect(find('[data-testid="approval-pin-create"]')).toBeNull();
  });

  it('updating checks the current PIN with the server before the new one', async () => {
    await start({ enabled: true, saved: true, length: 6 });
    click('approval-pin-update');
    await settle();
    await enter('harness-pin', '482137');
    const check = http.expectOne({ method: 'POST', url: `${BASE}/pin/check` });
    expect(check.request.body).toEqual({ currentPin: '482137' });
    check.flush({ valid: true });
    await settle();
    await enter('pin', '1234');
    await enter('pin', '1234');
    const request = sent();
    expect(request.body).toEqual({ pin: '1234', currentPin: '482137' });
    request.flush({ enabled: true, saved: true, length: 4 });
    await settle();
  });

  it('asks the saved PIN, in its own length, to turn it off, and says when it is wrong', async () => {
    await start({ enabled: true, saved: true, length: 6 }, 4);
    await toggle();
    expect(boxes('harness-pin')).toBe(6);
    await enter('harness-pin', '000000');
    await submit();
    const request = sent();
    expect(request.body).toEqual({ enabled: false, currentPin: '000000' });
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(find('[data-testid="harness-pin-error"]')?.textContent).toContain('wrong');
  });

  it('turns a saved PIN on without asking it', async () => {
    await start({ enabled: false, saved: true, length: 4 });
    expect(find('[data-testid="approval-pin-update"]')).toBeNull();
    await toggle();
    const request = sent();
    expect(request.body).toEqual({ enabled: true });
    request.flush({ enabled: true, saved: true, length: 4 });
    await settle();
  });

  it('saves the chosen length', async () => {
    await start({ enabled: true, saved: true, length: 4 });
    (fixture.componentInstance as unknown as { lengthControl: { setValue(v: string): void } }).lengthControl.setValue('8');
    const request = http.expectOne({ method: 'PUT', url: BASE });
    expect(request.request.body).toEqual({ approvalPinLength: 8 });
    request.flush({});
    await settle();
  });

  it('drops the held workspace settings when it saves the length, also when the server refuses', async () => {
    const reads = TestBed.inject(HARNESS_READS);
    const held = vi.fn(async () => ({ approvalPinLength: 4 }));
    await reads.read(READ_ITEM.WorkspaceSettings, `${BASE}`, held);
    await start({ enabled: true, saved: true, length: 4 });
    const control = fixture.componentInstance as unknown as { lengthControl: { setValue(v: string): void } };
    control.lengthControl.setValue('6');
    http.expectOne({ method: 'PUT', url: BASE }).flush({});
    await settle();
    const fresh = vi.fn(async () => ({ approvalPinLength: 6 }));
    await reads.read(READ_ITEM.WorkspaceSettings, `${BASE}`, fresh);
    expect(fresh).toHaveBeenCalledTimes(1);
    control.lengthControl.setValue('8');
    http.expectOne({ method: 'PUT', url: BASE }).flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    const again = vi.fn(async () => ({ approvalPinLength: 6 }));
    await reads.read(READ_ITEM.WorkspaceSettings, `${BASE}`, again);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
