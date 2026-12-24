/**
 * @module stories/pages/sessions/sales-report
 * @description Mock session "Sales report": four turns with Gen UI blocks (stats, bar, line, pie, table).
 */
import { ui, type MockSession } from '../session-fixture';

const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const byMonth = (values: number[]) => values.map((value, i) => ({ label: MONTHS[i], value }));

/**
 * @description The "Sales report" session: four questions, each answered with a Gen UI block.
 * @const salesReport
 * @memberOf module:stories/pages/sessions/sales-report
 */
export const salesReport: MockSession = {
  id: 'sales-report',
  title: 'Sales report',
  at: '2026-12-21T09:30:00Z',
  turns: [
    {
      ask: 'Build the sales report of the second half.',
      words: ['report', 'revenue', 'card', 'bar'],
      answer:
        'Net revenue closed the half at $ 1,284,500, 12.4% above the first half. December was the best month.' +
        ui({
          items: [
            {
              type: 'grid',
              cols: 4,
              items: [
                { type: 'stat', label: 'Net revenue', value: '$ 1,284,500', delta: '+12.4%', spark: [182, 195, 204, 214, 231, 258.5] },
                { type: 'stat', label: 'Orders', value: '8,942', delta: '+8.1%' },
                { type: 'stat', label: 'Average ticket', value: '$ 143.65', delta: '+4.0%' },
                { type: 'stat', label: 'Return rate', value: '2.3%' },
              ],
            },
            {
              type: 'echart',
              preset: 'bar',
              title: 'Net revenue by month (thousand $)',
              height: 260,
              data: byMonth([182, 195, 204, 214, 231, 258.5]),
            },
          ],
        }),
    },
    {
      ask: 'How did online compare with the stores?',
      words: ['trend', 'line', 'online', 'stores'],
      answer:
        'Online grew every month and sold almost twice as much as the stores in December.' +
        ui({
          items: [
            {
              type: 'echart',
              preset: 'line',
              title: 'Online and store revenue (thousand $)',
              height: 280,
              series: [
                { label: 'Online', data: byMonth([98, 109, 118, 127, 142, 167]) },
                { label: 'Stores', data: byMonth([84, 86, 86, 87, 89, 91.5]) },
              ],
            },
          ],
        }),
    },
    {
      ask: 'Which categories sell the most?',
      words: ['pie', 'share', 'categor'],
      answer:
        'Electronics and Home bring 63% of the revenue.' +
        ui({
          items: [
            {
              type: 'echart',
              preset: 'pie',
              title: 'Revenue by category (thousand $)',
              height: 280,
              data: [
                { label: 'Electronics', value: 486 },
                { label: 'Home', value: 322.5 },
                { label: 'Fashion', value: 257 },
                { label: 'Sports', value: 141 },
                { label: 'Other', value: 78 },
              ],
            },
          ],
        }),
    },
    {
      ask: 'List the best products.',
      words: ['table', 'product', 'best'],
      answer:
        'These five products lead the half. Only the winter jacket fell.' +
        ui({
          items: [
            {
              type: 'table',
              columns: ['Product', 'Category', 'Units', 'Revenue ($)', 'Growth'],
              types: ['text', 'text', 'num', 'num', 'delta'],
              rows: [
                ['Wireless headphones', 'Electronics', 1240, 186000, '+18.2%'],
                ['Smart watch', 'Electronics', 610, 152500, '+11.7%'],
                ['Coffee machine', 'Home', 455, 113750, '+9.4%'],
                ['Running shoes', 'Sports', 820, 98400, '+6.1%'],
                ['Winter jacket', 'Fashion', 530, 79500, '-3.8%'],
              ],
            },
          ],
        }),
    },
  ],
};
