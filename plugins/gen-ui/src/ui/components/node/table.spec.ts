import { GenuiBlockState } from '../../helpers/render-context';
import {
  compareTableCells,
  groupTableSections,
  parseSortableNumber,
  sortTableSections,
  tableEntries,
  viewTableSections,
  type TableEntry,
} from './table';

const context = { sessionId: 's', blockId: 'b', specId: '1' };

function stateWith(): GenuiBlockState {
  const state = new GenuiBlockState();
  const computed = [{ id: 'total', expr: 'a+b' }];
  state.configure({ computed, items: [] }, context, new Set());
  return state;
}

describe('table cell sorting', () => {
  it('reads plain numbers, separators, suffixes, percentages, money and computed cells', () => {
    const state = stateWith();
    state.setField('a', '2');
    state.setField('b', '3');

    expect(parseSortableNumber(42, state)).toBe(42);
    expect(parseSortableNumber('1,234', state)).toBe(1234);
    expect(parseSortableNumber('1,299.5', state)).toBe(1299.5);
    expect(parseSortableNumber('1.2k', state)).toBe(1200);
    expect(parseSortableNumber('3M', state)).toBe(3_000_000);
    expect(parseSortableNumber('2b', state)).toBe(2_000_000_000);
    expect(parseSortableNumber('3.5万', state)).toBe(35_000);
    expect(parseSortableNumber('2亿', state)).toBe(200_000_000);
    expect(parseSortableNumber('0.3%', state)).toBe(0.3);
    expect(parseSortableNumber('¥99', state)).toBe(99);
    expect(parseSortableNumber('$1,200', state)).toBe(1200);
    expect(parseSortableNumber('$0.125', state)).toBe(0.125);
    expect(parseSortableNumber('R$ 0,125', state)).toBe(0.125);
    expect(parseSortableNumber('R$ 1.000', state)).toBe(1000);
    expect(parseSortableNumber('1.000,50 €', state)).toBe(1000.5);
    expect(parseSortableNumber('10 000', state)).toBe(10000);
    expect(parseSortableNumber('1 234', state)).toBe(1234);
    expect(parseSortableNumber('1\u00a0234', state)).toBe(1234);
    expect(parseSortableNumber('1\u202f234', state)).toBe(1234);
    expect(parseSortableNumber('1\u2009234', state)).toBe(1234);
    expect(parseSortableNumber('1，234', state)).toBe(1234);
    expect(parseSortableNumber('1，234.5', state)).toBe(1234.5);
    expect(parseSortableNumber('10 000 €', state)).toBe(10000);
    expect(parseSortableNumber('R$ 1 000,50', state)).toBe(1000.5);
    expect(parseSortableNumber('USD 10', state)).toBe(10);
    expect(parseSortableNumber('BRL 1.000,50', state)).toBe(1000.5);
    expect(parseSortableNumber('CHF 10', state)).toBe(10);
    expect(parseSortableNumber('(R$ 10)', state)).toBe(-10);
    expect(parseSortableNumber('$1.2M', state)).toBe(1_200_000);
    expect(parseSortableNumber('ISO 8601', state)).toBeNaN();
    expect(parseSortableNumber('12.5 %', state)).toBe(12.5);
    expect(parseSortableNumber('1.2 k', state)).toBe(1200);
    expect(parseSortableNumber({ $computed: 'total' }, state)).toBe(5);
  });

  it('keeps real text with a space out of the numbers', () => {
    const state = stateWith();

    expect(parseSortableNumber('10 000 maçãs', state)).toBeNaN();
    expect(parseSortableNumber('2026-12-25', state)).toBeNaN();
    expect(parseSortableNumber('R$ 10 total', state)).toBeNaN();
    expect(parseSortableNumber('1 000,50 € ao mês', state)).toBeNaN();
  });

  it('returns NaN for text, blank cells and missing values', () => {
    const state = stateWith();

    expect(parseSortableNumber('abc', state)).toBeNaN();
    expect(parseSortableNumber('', state)).toBeNaN();
    expect(parseSortableNumber(null, state)).toBeNaN();
    expect(parseSortableNumber(Number.NaN, state)).toBeNaN();
    expect(parseSortableNumber('R$ 1.00,50', state)).toBeNaN();
  });

  it('reads a leading zero before three digits as a decimal fraction and signed money as its sign says', () => {
    const state = stateWith();

    expect(parseSortableNumber('$01.250', state)).toBe(1.25);
    expect(parseSortableNumber('-R$ 10', state)).toBe(-10);
    expect(parseSortableNumber('R$ -10', state)).toBe(-10);
    expect(state.moneyCell('€200')).toMatchObject({ value: 200, group: '', decimal: '', fractionDigits: 0 });
    expect(state.moneyCell('USD 10')).toMatchObject({ value: 10, currency: 'USD', prefix: 'USD ', suffix: '', group: '', decimal: '' });
    expect(state.moneyCell('BRL 1.000,50')).toMatchObject({ value: 1000.5, currency: 'BRL', group: '.', decimal: ',' });
    expect(state.moneyCell('CHF 10')).toMatchObject({ value: 10, currency: 'CHF' });
    expect(state.moneyCell('(R$ 10)')).toMatchObject({ value: -10, prefix: 'R$ ', suffix: '' });
    expect(state.moneyCell('$1.2M')).toMatchObject({ value: 1_200_000, prefix: '$', suffix: '', fractionDigits: 0 });
    expect(state.moneyCell('1 000,50 €')).toMatchObject({ value: 1000.5, group: ' ', decimal: ',', suffix: ' €' });
    expect(state.moneyCell('ISO 8601')).toBeUndefined();
    expect(state.moneyCell('ABC 10')).toBeUndefined();
    expect(state.numericCell('-R$ 10')).toBe(-10);
    expect(state.numericCell('$0.125')).toBe(0.125);
    expect(state.numericCell('R$ 1.00,50')).toBeUndefined();
  });

  it('orders decorated numbers by value and percentages across the boundary', () => {
    const state = stateWith();
    const order = (cells: unknown[]): unknown[] =>
      [...cells].sort((a, b) => compareTableCells(a, b, 1, state, 'en'));

    expect(order(['1.2k', '950', '1,100', '3万'])).toEqual(['950', '1,100', '1.2k', '3万']);
    expect(order(['9.9%', '10%'])).toEqual(['9.9%', '10%']);
    expect(order(['R$ 1.000', 'R$ 200', '$20'])).toEqual(['$20', 'R$ 200', 'R$ 1.000']);
    expect(order(['$0.250', '$0.125'])).toEqual(['$0.125', '$0.250']);
    expect(order(['€1,000.50', '€200'])).toEqual(['€200', '€1,000.50']);
    expect(order(['10 000', '2 000', '900'])).toEqual(['900', '2 000', '10 000']);
    expect(order(['1，200', '900', '10，000'])).toEqual(['900', '1，200', '10，000']);
    expect(order(['USD 20', 'USD 3'])).toEqual(['USD 3', 'USD 20']);
    expect(order(['BRL 1.000,50', 'BRL 200'])).toEqual(['BRL 200', 'BRL 1.000,50']);
    expect(order(['$1.2M', '$300k', '$1,000'])).toEqual(['$1,000', '$300k', '$1.2M']);
    expect(order(['(R$ 10)', 'R$ 5'])).toEqual(['(R$ 10)', 'R$ 5']);
  });

  it('keeps numbers before text, compares text by the locale, and puts empty cells last both ways', () => {
    const state = stateWith();
    const asc = (cells: unknown[], locale = 'en'): unknown[] =>
      [...cells].sort((a, b) => compareTableCells(a, b, 1, state, locale));
    const desc = (cells: unknown[], locale = 'en'): unknown[] =>
      [...cells].sort((a, b) => compareTableCells(a, b, -1, state, locale));

    expect(asc(['x', '10', '5'])).toEqual(['5', '10', 'x']);
    expect(asc(['é', 'f'], 'pt')).toEqual(['é', 'f']);
    expect(desc(['é', 'f'], 'pt')).toEqual(['f', 'é']);
    expect(asc(['', 'b', null, 'a', '2'])).toEqual(['2', 'a', 'b', '', null]);
    expect(desc(['', 'b', null, 'a', '2'])).toEqual(['b', 'a', '2', '', null]);
  });

  it('compares equal values and two empty cells as zero', () => {
    const state = stateWith();

    expect(compareTableCells('b', 'b', 1, state, 'en')).toBe(0);
    expect(compareTableCells(5, 5, -1, state, 'en')).toBe(0);
    expect(compareTableCells('', null, 1, state, 'en')).toBe(0);
  });
});

describe('table sections', () => {
  const types = ['group', 'num'];
  const rows = [
    ['Drop', ''],
    ['Drop-b', '30'],
    ['Drop-a', '10'],
    ['Keep', ''],
    ['Keep-b', '20'],
    ['Keep-a', '40'],
  ];
  const entries = (): TableEntry[] => rows.map((row, index) => ({ row, index }));

  it('groups rows under a group header row and keeps leading rows in a headerless section', () => {
    const sections = groupTableSections(
      [
        { row: ['Before', '1'], index: 0 },
        ...entries(),
      ],
      types
    );

    expect(sections.map((section) => section.header?.row[0] ?? null)).toEqual([null, 'Drop', 'Keep']);
    expect(sections.map((section) => section.children.map((child) => child.index))).toEqual([
      [0],
      [1, 2],
      [4, 5],
    ]);
  });

  it('sorts children inside each group and keeps the group headers in place', () => {
    const state = stateWith();
    const grouped = groupTableSections(entries(), types);
    const sorted = sortTableSections(grouped, { column: 1, dir: 1 }, state, 'en');

    expect(sorted.map((section) => section.header?.row[0])).toEqual(['Drop', 'Keep']);
    expect(sorted.map((section) => section.children.map((child) => child.row[0]))).toEqual([
      ['Drop-a', 'Drop-b'],
      ['Keep-b', 'Keep-a'],
    ]);
  });

  it('marks collapsed groups closed and numbers only the shown rows in display order', () => {
    const state = stateWith();
    const sorted = sortTableSections(groupTableSections(entries(), types), { column: 1, dir: -1 }, state, 'en');
    const view = viewTableSections(sorted, new Set([0]));

    expect(view.map((section) => section.open)).toEqual([false, true]);
    expect(view[1]!.children.map((child) => [child.row[0], child.number])).toEqual([
      ['Keep-a', 1],
      ['Keep-b', 2],
    ]);

    const renumbered = viewTableSections(sorted, new Set());
    expect(renumbered.flatMap((section) => section.children.map((child) => child.number))).toEqual([1, 2, 3, 4]);
  });

  it('filters rows case-insensitively, on every column or the declared one', () => {
    const state = stateWith();
    const tableRows = [
      ['Ana', 'Porto', '10'],
      ['Rui', 'Anadia', '5'],
      ['Eva', 'Lisboa', '7'],
    ];

    expect(tableEntries(tableRows, ' ANA ', undefined, state).map((entry) => entry.index)).toEqual([0, 1]);
    expect(tableEntries(tableRows, 'ana', 0, state).map((entry) => entry.index)).toEqual([0]);
    expect(tableEntries(tableRows, '', undefined, state).map((entry) => entry.index)).toEqual([0, 1, 2]);
  });
});
