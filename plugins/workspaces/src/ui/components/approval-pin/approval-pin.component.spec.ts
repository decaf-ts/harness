import '@angular/compiler';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { HARNESS_UI_API_BASE } from '@harness/ui';
import { DcfHarnessWorkspacesApprovalPinComponent } from './approval-pin.component';

describe('DcfHarnessWorkspacesApprovalPinComponent', () => {
  let fixture: ComponentFixture<DcfHarnessWorkspacesApprovalPinComponent>;
  let http: HttpTestingController;

  const root = (): HTMLElement => fixture.nativeElement;
  const click = (testid: string): void => root().querySelector<HTMLElement>(`[data-testid="${testid}"] button`)?.click();
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const type = (name: string, value: string): void => {
    // One box per digit: what is typed in the first one spreads over the others.
    const input = root().querySelector<HTMLInputElement>(`input[name="${name}-0"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = async (): Promise<void> => {
    root().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  };
  const start = async (enabled: boolean): Promise<void> => {
    fixture = TestBed.createComponent(DcfHarnessWorkspacesApprovalPinComponent);
    fixture.detectChanges();
    http.expectOne('/api/workspace-settings/pin').flush({ enabled });
    await settle();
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

  afterEach(() => http.verify());

  it('creates a PIN only when both entries match', async () => {
    await start(false);
    click('approval-pin-create');
    await settle();
    type('pin', '4821');
    type('repeat', '4822');
    await submit();
    expect(root().querySelector('[data-testid="approval-pin-error"]')?.textContent).toContain('mismatch');

    type('repeat', '4821');
    await submit();
    const request = http.expectOne('/api/workspace-settings/pin');
    expect(request.request.body).toEqual({ pin: '4821', currentPin: '' });
    request.flush({ enabled: true });
    await settle();
    expect(root().querySelector('form')).toBeNull();
    expect(root().querySelector('[data-testid="approval-pin-change"]')).not.toBeNull();
  });

  it('asks the current PIN to remove it, and says when it is wrong', async () => {
    await start(true);
    click('approval-pin-remove');
    await settle();
    expect(root().querySelector('input[name="pin-0"]')).toBeNull();
    type('currentPin', '0000');
    await submit();
    const request = http.expectOne('/api/workspace-settings/pin');
    expect(request.request.body).toEqual({ pin: '', currentPin: '0000' });
    request.flush({}, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(root().querySelector('[data-testid="approval-pin-error"]')?.textContent).toContain('wrong');
  });
});
