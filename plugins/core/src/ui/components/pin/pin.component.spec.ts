import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DcfHarnessPinComponent } from './pin.component';

describe('DcfHarnessPinComponent', () => {
  let fixture: ComponentFixture<DcfHarnessPinComponent>;

  const root = (): HTMLElement => fixture.nativeElement;
  const boxes = (name: string): number => root().querySelectorAll(`input[name^="${name}-"]`).length;
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  // One box per digit: what is typed in the first one spreads over the others.
  const type = async (name: string, value: string): Promise<void> => {
    const input = root().querySelector<HTMLInputElement>(`input[name="${name}-0"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const create = async (inputs: Record<string, unknown>): Promise<void> => {
    fixture = TestBed.createComponent(DcfHarnessPinComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    await settle();
  };

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));
  afterEach(() => fixture.destroy());

  it('input: asks the given digits and tells what is typed', async () => {
    await create({ length: 6 });
    expect(boxes('harness-pin')).toBe(6);
    await type('harness-pin', '482137');
    expect(fixture.componentInstance.value()).toBe('482137');
  });

  it('change: only a current PIN the check accepts goes on, and the new one is typed twice', async () => {
    const check = vi.fn().mockRejectedValueOnce({ status: 401 }).mockResolvedValue(undefined);
    await create({ mode: 'change', length: 5, currentLength: 4, check });
    const done = vi.fn();
    fixture.componentInstance.completeEvent.subscribe(done);

    await type('harness-pin', '0000');
    expect(root().querySelector('[data-testid="harness-pin-error"]')?.textContent).toContain('wrong');
    expect(boxes('pin')).toBe(0);
    expect(fixture.componentInstance.value()).toBe('');

    await type('harness-pin', '4821');
    expect(check).toHaveBeenLastCalledWith('4821');
    expect(boxes('pin')).toBe(5);
    await type('pin', '11111');
    await type('pin', '22222');
    expect(done).not.toHaveBeenCalled();
    fixture.componentRef.setInput('error', 'harness.pin.failed');
    await settle();
    await type('pin', '33333');
    await type('pin', '33333');
    expect(done).toHaveBeenCalledExactlyOnceWith({ currentPin: '4821', pin: '33333' });
  });

  it('change: with none saved it starts at the new PIN, and an unknown length asks in a password field', async () => {
    await create({ mode: 'change', currentLength: null });
    expect(boxes('pin')).toBe(4);
    fixture.destroy();

    await create({ mode: 'change', currentLength: 0, check: vi.fn().mockResolvedValue(undefined) });
    const input = root().querySelector<HTMLInputElement>('input[type="password"]')!;
    input.value = 'an old PIN';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    root().querySelector<HTMLElement>('[data-testid="harness-pin-continue"] button')!.click();
    await settle();
    expect(boxes('pin')).toBe(4);
  });
});
