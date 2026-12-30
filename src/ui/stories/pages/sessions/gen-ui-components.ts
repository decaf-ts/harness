/**
 * @module stories/pages/sessions/gen-ui-components
 * @description Mock session "Gen UI components": one turn per Gen UI component type, asked by its tag name.
 * @summary Typing a tag in any composer of the story gets the same answer live. No turn has `words`, so
 * these answers never take a message from another session. Media is served by the Storybook static
 * folders; the `audio` and `video` sample is a cut of Big Buck Bunny (credit in `src/ui/stories/media/README.md`).
 */
import type { GenuiSpec } from '../../../../../plugins/gen-ui/src/shared/genui/spec';
import { ui, type MockSession } from '../session-fixture';

const PHOTO = '/assets/storybook/theming.png';
const OTHER_PHOTO = '/assets/storybook/styling.png';
const AVATAR = '/assets/images/apple-touch-icon.png';
const LOGO = '/assets/icons/icon-192.webp';

const BOXES_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80" role="img" aria-label="Two boxes">
  <rect x="8" y="16" width="88" height="48" rx="8" fill="#3b5bdb"/>
  <rect x="144" y="16" width="88" height="48" rx="8" fill="#2b8a3e"/>
  <path d="M100 40H138" stroke="#868e96" stroke-width="4"/>
</svg>`;

const PING_HTML = `<style>body{margin:0;font:14px system-ui}.bar{height:24px;margin:8px;border-radius:6px;background:#3b5bdb;color:#fff;padding:0 8px;line-height:24px}</style>
<div class="bar" style="width:70%">Checkout 70%</div><div class="bar" style="width:45%">Search 45%</div>`;

const WEEK = [
  { label: 'Mon', value: 12 },
  { label: 'Tue', value: 18 },
  { label: 'Wed', value: 15 },
  { label: 'Thu', value: 24 },
];

const TWO_SERIES = [
  { label: 'Online', data: WEEK },
  { label: 'Store', data: WEEK.map(({ label, value }) => ({ label, value: 30 - value })) },
];

const note = (content: string) => ({ type: 'text' as const, content });
const tag = (label: string) => ({ type: 'badge' as const, label, tone: 'accent' as const });

/** One entry per component type, in alphabetical order: the answer sentence and the nodes it draws. */
const EXAMPLES: ReadonlyArray<readonly [string, string, GenuiSpec['items']]> = [
  ['accordion', 'An accordion with two sections.', [
    {
      type: 'accordion',
      items: [
        { title: 'Shipping', items: [note('Orders leave the depot within one day.')] },
        { title: 'Returns', items: [note('Returns are free for thirty days.'), tag('Free')] },
      ],
    },
  ]],
  ['arrow', 'Arrows between two steps, going down and going right.', [
    tag('Order'),
    { type: 'arrow', dir: 'down', length: 48, label: 'pays' },
    tag('Invoice'),
    { type: 'row', items: [tag('Pick'), { type: 'arrow', dir: 'right', length: 64, label: 'then' }, tag('Pack')] },
  ]],
  ['audio', 'An audio player.', [
    { type: 'audio', src: '/assets/media/sample.mp3', alt: 'Big Buck Bunny trailer, audio', loop: true },
  ]],
  ['avatar', 'Avatars with the default and a chosen colour.', [
    { type: 'row', items: [{ type: 'avatar', name: 'Ada Lovelace' }, { type: 'avatar', name: 'Grace Hopper', color: '#2b8a3e' }] },
  ]],
  ['badge', 'A badge in each tone, one with an icon.', [
    {
      type: 'row',
      wrap: true,
      items: [
        { type: 'badge', label: 'Neutral' },
        { type: 'badge', label: 'Success', tone: 'success', icon: '✓' },
        { type: 'badge', label: 'Warn', tone: 'warn' },
        { type: 'badge', label: 'Danger', tone: 'danger' },
        { type: 'badge', label: 'Accent', tone: 'accent' },
      ],
    },
  ]],
  ['blocks', 'A block figure with filled, outlined and plain rows.', [
    {
      type: 'blocks',
      title: 'One byte',
      caption: 'Each cell is one bit.',
      columns: 4,
      rows: [
        { label: 'Fill', cells: ['1', '0', null, { text: '1', tone: 'accent', sub: 'SF' }] },
        { label: 'Outline', variant: 'outline', cells: ['A', 'B', 'C', { text: 'D', tone: 'success' }] },
        { label: 'Plain', variant: 'plain', cells: ['0', '1', { text: '1', tone: 'danger', sub: 'ZF' }, '0'] },
      ],
    },
  ]],
  ['breadcrumb', 'A breadcrumb with four levels.', [
    { type: 'breadcrumb', items: ['Home', 'Catalog', 'Bikes', 'City bikes'] },
  ]],
  ['button', 'A button in each tone, a small one and a full-width one.', [
    {
      type: 'row',
      wrap: true,
      items: [
        { type: 'button', label: 'Primary', tone: 'primary', action: 'save' },
        { type: 'button', label: 'Danger', tone: 'danger', action: 'remove' },
        { type: 'button', label: 'Success', tone: 'success', action: 'approve' },
        { type: 'button', label: 'Ghost', tone: 'ghost', action: 'cancel' },
        { type: 'button', label: 'Small', small: true, icon: '★', action: 'star' },
      ],
    },
    { type: 'button', label: 'Full width', full: true, action: 'continue' },
  ]],
  ['callout', 'A callout in each tone.', [
    { type: 'callout', tone: 'info', title: 'Info', content: 'The export runs every night.' },
    { type: 'callout', tone: 'success', title: 'Success', content: 'All checks passed.' },
    { type: 'callout', tone: 'warning', title: 'Warning', content: 'The certificate expires in five days.' },
    { type: 'callout', tone: 'error', title: 'Error', content: 'The last deploy failed.' },
  ]],
  ['card', 'Cards with an eyebrow, each tone, an accent colour and the flat style.', [
    {
      type: 'card',
      eyebrow: 'Release',
      title: 'Version 2.4',
      items: [note('Ships the new checkout.'), tag('Ready')],
    },
    { type: 'card', title: 'Info', tone: 'info', items: [note('Informative surface.')] },
    { type: 'card', title: 'Success', tone: 'success', items: [note('Positive surface.')] },
    { type: 'card', title: 'Warning', tone: 'warning', items: [note('Careful surface.')] },
    { type: 'card', title: 'Danger', tone: 'danger', items: [note('Failing surface.')] },
    { type: 'card', title: 'Accent', accent: '#7048e8', items: [note('Custom accent.')] },
    { type: 'card', title: 'Flat', flat: true, items: [note('No elevation.')] },
  ]],
  ['carousel', 'A carousel of three cards.', [
    {
      type: 'carousel',
      title: 'Plans',
      itemWidth: 240,
      gap: 3,
      items: [
        { type: 'card', title: 'Starter', items: [note('One project.')] },
        { type: 'card', title: 'Team', items: [note('Ten projects.')] },
        { type: 'card', title: 'Business', items: [note('Unlimited projects.')] },
      ],
    },
  ]],
  ['chart', 'Charts: bars, horizontal bars, a line and a donut; then grouped bars, stacked bars and several lines, the last one with a filter.', [
    { type: 'chart', kind: 'bars', data: WEEK, palette: ['#3b5bdb', '#2b8a3e'] },
    { type: 'chart', kind: 'bars', horizontal: true, data: WEEK },
    { type: 'chart', kind: 'line', data: WEEK.map((point) => (point.label === 'Thu' ? { ...point, color: '#e8590c' } : point)) },
    { type: 'chart', kind: 'donut', data: WEEK },
    note('Grouped bars'),
    { type: 'chart', kind: 'bars', data: [], series: TWO_SERIES },
    note('Grouped horizontal bars with a palette'),
    { type: 'chart', kind: 'bars', horizontal: true, data: [], series: TWO_SERIES, palette: ['#3b5bdb', '#2b8a3e'] },
    note('Stacked bars'),
    { type: 'chart', kind: 'bars', stacked: true, data: [], series: TWO_SERIES },
    note('Stacked horizontal bars'),
    { type: 'chart', kind: 'bars', stacked: true, horizontal: true, data: [], series: TWO_SERIES },
    note('Lines; the store is closed on Tuesday and opens on Friday'),
    { type: 'input', id: 'chart-day', label: 'Days with this text' },
    {
      type: 'chart',
      kind: 'line',
      filter: 'chart-day',
      data: [],
      series: [
        { label: 'Online', data: WEEK },
        { label: 'Store', data: [{ label: 'Mon', value: 9 }, { label: 'Wed', value: 14 }, { label: 'Thu', value: 11 }, { label: 'Fri', value: 20 }] },
        { label: 'Phone', color: '#e8590c', data: WEEK.map(({ label, value }) => ({ label, value: Math.round(value / 3) })) },
      ],
    },
  ]],
  ['checkbox', 'A checked and an unchecked checkbox.', [
    { type: 'checkbox', label: 'Send the receipt', checked: true },
    { type: 'checkbox', label: 'Subscribe to the newsletter' },
  ]],
  ['choices', 'A single choice and a multiple choice list.', [
    {
      type: 'choices',
      title: 'Next step',
      prompt: 'What do we do first?',
      items: [
        { label: 'Add a read replica', hint: 'Costs 12% more', meta: '-40% latency', recommended: true },
        { label: 'Cache the catalog', hint: 'Two days of work' },
        { label: 'Shard the database', disabled: true, reason: 'Needs a maintenance window' },
      ],
    },
    { type: 'choices', mode: 'multi', max: 2, submit: 'Confirm', action: 'pick_channels', items: [{ label: 'Email' }, { label: 'SMS' }, { label: 'Push' }] },
  ]],
  ['code', 'A TypeScript code block.', [
    { type: 'code', lang: 'typescript', code: 'const total = items.reduce((sum, item) => sum + item.price, 0);' },
  ]],
  ['col', 'Two columns side by side, one third and two thirds wide.', [
    {
      type: 'row',
      items: [
        { type: 'col', width: 33, gap: 8, items: [tag('Left'), note('Narrow column.')] },
        { type: 'col', width: 66, gap: 24, items: [tag('Right'), note('Wide column with a larger gap.')] },
      ],
    },
  ]],
  ['compare', 'Before and after, side by side, stacked and with a slider.', [
    ...(['side', 'stack', 'slider'] as const).map((mode) => ({
      type: 'compare' as const,
      title: mode,
      mode,
      height: 200,
      before: { src: PHOTO, label: 'Before', alt: 'Old screen', caption: 'Version 1' },
      after: { src: OTHER_PHOTO, label: 'After', alt: 'New screen', caption: 'Version 2' },
    })),
  ]],
  ['copy', 'A copy button, and one with a preview.', [
    { type: 'copy', text: 'npm run build' },
    { type: 'copy', label: 'Copy the script', text: 'npm ci\nnpm run build\nnpm run test', expandable: true, previewLines: 2 },
  ]],
  ['date-picker', 'A single date and a date range.', [
    { type: 'date-picker', id: 'due', label: 'Due date', value: '2026-12-24', min: '2026-12-01', max: '2026-12-31' },
    { type: 'date-picker', id: 'leave', label: 'Holidays', mode: 'range', value: '2026-12-24/2026-12-31' },
  ]],
  ['diagram', 'An architecture diagram with every node and edge style.', [
    {
      type: 'diagram',
      id: 'shop',
      kind: 'architecture',
      variant: 'light',
      title: 'Shop services',
      nodes: [
        { id: 'web', label: 'Web shop', sub: 'Angular', type: 'input', x: 24, y: 48, w: 128, h: 48, tag: 'UI' },
        { id: 'api', label: 'API', sub: 'REST', type: 'focal', x: 212, y: 48, w: 128, h: 48 },
        { id: 'orders', label: 'Orders', type: 'backend', x: 400, y: 24, w: 128, h: 48 },
        { id: 'db', label: 'Database', type: 'store', x: 400, y: 112, w: 128, h: 48 },
        { id: 'pay', label: 'Payments', type: 'external', x: 212, y: 144, w: 128, h: 48 },
      ],
      edges: [
        { from: 'web', to: 'api', label: 'HTTPS', kind: 'link' },
        { from: 'api', to: 'orders', label: 'routes', kind: 'accent' },
        { from: 'orders', to: 'db', label: 'writes' },
        { from: 'api', to: 'pay', label: 'async', kind: 'dashed' },
      ],
      zones: [{ label: 'Cluster', x: 384, y: 8, w: 164, h: 168 }],
    },
  ]],
  ['diff', 'A changed file and a new file.', [
    {
      type: 'diff',
      diffs: [
        { path: 'src/price.ts', oldText: 'export const tax = 0.21;\n', newText: 'export const tax = 0.23;\n' },
        { path: 'src/discount.ts', oldText: null, newText: 'export const discount = 0.1;\n' },
      ],
    },
  ]],
  ['divider', 'A plain divider and a labelled one.', [
    note('Above the first line.'),
    { type: 'divider' },
    note('Between the lines.'),
    { type: 'divider', label: 'Chapter two' },
    note('Below the last line.'),
  ]],
  ['echart', 'One chart for each offered preset.', [
    { type: 'echart', preset: 'bar', title: 'Bar', data: WEEK, height: 220 },
    { type: 'echart', preset: 'line', title: 'Line', series: TWO_SERIES, palette: ['#3b5bdb', '#2b8a3e'] },
    { type: 'echart', preset: 'area', title: 'Area', data: WEEK },
    { type: 'echart', preset: 'bigline', title: 'Big line', data: WEEK },
    { type: 'echart', preset: 'pie', title: 'Pie', data: WEEK },
    { type: 'echart', preset: 'radar', title: 'Radar', series: TWO_SERIES },
    { type: 'echart', preset: 'gauge', title: 'Gauge', data: [{ label: 'Load', value: 64 }] },
  ]],
  ['editor', 'An editor holding a draft.', [
    { type: 'editor', id: 'draft', label: 'Release note', placeholder: 'Write here', rows: 5, value: 'The new checkout is live.' },
  ]],
  ['entity-card', 'A card about one supplier.', [
    {
      type: 'entity-card',
      name: 'Northern Bikes',
      image: LOGO,
      imageAlt: 'Supplier logo',
      description: 'Supplier of city and cargo bikes.',
      metadata: [{ label: 'Since', value: '2019' }, { label: 'Rating', value: '4.8' }],
      href: 'mailto:sales@example.com',
      sourceLabel: 'Contact',
      actions: [
        { label: 'Order', action: 'order', tone: 'primary' },
        { label: 'Block', action: 'block', tone: 'danger' },
      ],
    },
  ]],
  ['file-tree', 'A small project tree.', [
    {
      type: 'file-tree',
      items: [
        {
          name: 'src',
          type: 'dir',
          children: [
            {
              name: 'components',
              type: 'dir',
              children: [{ name: 'button.ts', type: 'file' }, { name: 'card.ts', type: 'file' }],
            },
            { name: 'app.ts', type: 'file' },
            { name: 'main.ts', type: 'file' },
          ],
        },
        { name: 'package.json', type: 'file' },
        { name: 'README.md', type: 'file' },
      ],
    },
  ]],
  ['gantt', 'A release plan with groups, progress and a milestone.', [
    {
      type: 'gantt',
      title: 'Release plan',
      now: '2026-12-22',
      nowLabel: 'Today',
      rows: [
        {
          group: 'Build',
          items: [
            { label: 'Design', start: '2026-12-14', end: '2026-12-18', progress: 100, tone: 'success', hint: 'Done' },
            { label: 'Code', start: '2026-12-17', end: '2026-12-29', progress: 45, tone: 'accent', action: 'open_code' },
          ],
        },
        { label: 'Review', start: '2026-12-28', end: '2026-12-31', color: '#e8590c' },
        { label: 'Launch', start: '2027-01-05', end: '2027-01-05', milestone: true, tone: 'danger' },
      ],
    },
  ]],
  ['grid', 'A grid of three columns with one wide cell.', [
    {
      type: 'grid',
      cols: 3,
      items: [
        { type: 'stat', label: 'Orders', value: '120' },
        { type: 'stat', label: 'Returns', value: '4' },
        { type: 'stat', label: 'Visitors', value: '3,200' },
        { type: 'callout', content: 'This cell spans the three columns.', span: 3 },
      ],
    },
  ]],
  ['hero', 'A hero band in each tone.', [
    ...(['accent', 'success', 'warning', 'danger'] as const).map((tone) => ({
      type: 'hero' as const,
      tone,
      label: 'Availability',
      value: '99.96%',
      delta: '+0.02%',
      title: `Hero ${tone}`,
      subtitle: 'Last thirty days',
      spark: [3, 5, 4, 8, 7, 9],
    })),
  ]],
  ['icon', 'Icons in each tone and size, some on a tile; the first four load on first use.', [
    {
      type: 'row',
      wrap: true,
      items: [
        { type: 'icon', name: 'Calendar', tone: 'info', size: 32, label: 'Calendar' },
        { type: 'icon', name: 'Heart', tone: 'danger', size: 24 },
        { type: 'icon', name: 'Star', tone: 'warning', size: 20 },
        { type: 'icon', name: 'Mail', tone: 'muted', size: 16 },
        { type: 'icon', name: 'CheckCircle', tone: 'success', size: 32, label: 'Done' },
        { type: 'icon', name: 'Warning', tone: 'warning', size: 24 },
        { type: 'icon', name: 'Nodes' },
        { type: 'icon', name: 'Sparkles', tone: 'default', size: 16 },
      ],
    },
    {
      type: 'row',
      wrap: true,
      items: [
        { type: 'icon', name: 'Brain', tone: 'info', size: 32, tile: true, label: 'Model' },
        { type: 'icon', name: 'ShieldCheck', tone: 'success', size: 24, tile: true },
        { type: 'icon', name: 'Trash', tone: 'danger', size: 20, tile: true },
        { type: 'icon', name: 'Terminal', tone: 'muted', size: 16, tile: true },
      ],
    },
  ]],
  ['image', 'An image with a title and a caption.', [
    { type: 'image', src: PHOTO, alt: 'Theming screen', caption: 'Served by the Storybook.' },
  ]],
  ['image-group', 'A gallery of three images.', [
    {
      type: 'image-group',
      title: 'Screens',
      items: [
        { src: PHOTO, alt: 'Theming', caption: 'Theming' },
        { src: OTHER_PHOTO, alt: 'Styling', caption: 'Styling' },
        { src: AVATAR, alt: 'Icon', caption: 'Icon' },
      ],
    },
  ]],
  ['input', 'An input of each type.', [
    { type: 'input', id: 'name', label: 'Text', placeholder: 'Ada Lovelace', inputType: 'text' },
    { type: 'input', id: 'mail', label: 'Email', value: 'ada@example.com', inputType: 'email' },
    { type: 'input', id: 'pass', label: 'Password', inputType: 'password' },
    { type: 'input', id: 'tint', label: 'Colour', value: '#3b5bdb', inputType: 'color' },
    { type: 'input', id: 'count', label: 'Number', value: '3', inputType: 'number' },
  ]],
  ['json', 'A JSON value as a tree.', [
    { type: 'json', value: { order: 42, paid: true, lines: [{ sku: 'BIKE-1', qty: 2 }], note: null } },
  ]],
  ['keyvalue', 'A list of keys and values.', [
    { type: 'keyvalue', pairs: [{ key: 'Region', value: 'North' }, { key: 'Owner', value: 'Logistics' }, { key: 'Stops', value: '12' }] },
  ]],
  ['link', 'A link with a target and one without.', [
    { type: 'link', label: 'Write to support', href: 'mailto:support@example.com' },
    { type: 'link', label: 'Plain text, no target' },
  ]],
  ['linkedin-post', 'A LinkedIn post preview, desktop and mobile.', [
    ...(['desktop', 'mobile'] as const).map((device) => ({
      type: 'linkedin-post' as const,
      device,
      timestamp: 'Draft',
      author: { name: 'Ada Lovelace', headline: 'Head of Logistics', avatar: AVATAR, verified: true },
      text: 'We cut delivery time by a third.\n\nThree changes made the difference:\n1. One depot per region.\n2. Routes planned the night before.\n3. Drivers see the stops live.\n\nThank you, team.',
      images: [PHOTO],
    })),
  ]],
  ['list', 'A list of text, titled entries and a component.', [
    { type: 'list', items: ['Plain entry', { title: 'Titled entry', desc: 'with a description' }, tag('Component entry')] },
  ]],
  ['map', 'A map with three depots and one route.', [
    {
      type: 'map',
      id: 'stop',
      title: 'Depots',
      height: 320,
      selected: 'porto',
      center: [-8.6, 40.2],
      zoom: 7,
      locations: [
        { id: 'lisbon', label: 'Lisbon', coordinates: [-9.1393, 38.7223], description: 'Main warehouse' },
        { id: 'coimbra', label: 'Coimbra', coordinates: [-8.4132, 40.2033] },
        { id: 'porto', label: 'Porto', coordinates: [-8.6109, 41.1579] },
      ],
      routes: [{ id: 'north', label: 'North route', coordinates: [[-9.1393, 38.7223], [-8.4132, 40.2033], [-8.6109, 41.1579]] }],
    },
  ]],
  ['mermaid', 'A Mermaid flow; no engine is installed here, so it shows its error text.', [
    { type: 'mermaid', code: 'flowchart LR\n  Order --> Payment\n  Payment --> Delivery' },
  ]],
  ['plot', 'Function plots: a line with a slider, an area and dots.', [
    {
      type: 'plot',
      title: 'Waves',
      xMin: -6,
      xMax: 6,
      yMin: -3,
      yMax: 3,
      series: [
        { expr: 'a*sin(x)', label: 'sine', kind: 'line', color: '#3b5bdb', params: [{ name: 'a', value: 2, min: 0, max: 3, step: 0.1 }] },
        { expr: 'cos(x)', label: 'cosine', kind: 'area', color: '#2b8a3e' },
        { expr: 'x/3', label: 'slope', kind: 'scatter', color: '#e8590c' },
      ],
    },
  ]],
  ['popover', 'Popovers opened by click and by hover, on different sides.', [
    {
      type: 'row',
      wrap: true,
      items: [
        { type: 'popover', label: 'What is SLA?', content: 'The response time we promise.', trigger: 'click', placement: 'bottom' },
        { type: 'popover', label: 'What is SLO?', content: 'The target we measure.', trigger: 'hover', placement: 'top' },
        { type: 'popover', label: 'What is an incident?', content: 'Any event that breaks the promise.', trigger: 'click', placement: 'right-start' },
      ],
    },
  ]],
  ['progress', 'Progress bars, one with a target, and a ring.', [
    { type: 'progress', value: 35, label: 'Upload', valueLabel: '35 of 100 files' },
    { type: 'progress', value: 68, label: 'Sales target', target: 80 },
    { type: 'progress', value: 82, label: 'Coverage', variant: 'ring' },
  ]],
  ['quiz', 'A quiz question with feedback.', [
    {
      type: 'quiz',
      id: 'http',
      question: 'Which status means "not found"?',
      options: [
        { label: '200', feedback: 'That is success.' },
        { label: '404', correct: true, feedback: 'Right.' },
        { label: '500', feedback: 'That is a server error.' },
      ],
      explanation: '404 is the status of a missing resource.',
    },
  ]],
  ['radio', 'A radio group with a default option.', [
    { type: 'radio', label: 'Delivery speed', options: ['Standard', 'Express', 'Same day'], selected: 1 },
  ]],
  ['row', 'Rows with each alignment, one that wraps and one with a spacer.', [
    ...(['start', 'center', 'end', 'between'] as const).map((justify) => ({
      type: 'row' as const,
      justify,
      items: [tag(justify), tag('Second'), tag('Third')],
    })),
    { type: 'row', wrap: true, items: Array.from({ length: 16 }, (_, index) => tag(`Wrapped item ${index + 1}`)) },
    { type: 'row', spacer: true, items: [tag('Before the spacer')] },
  ]],
  ['scene3d', 'A 3D scene with each shape; no engine is installed here, so it shows its error text.', [
    {
      type: 'scene3d',
      title: 'Shapes',
      ambient: 1,
      background: '#f1f3f5',
      meshes: [
        { shape: 'box', color: '#3b5bdb', position: [-4, 0, 0], rotation: [0.4, 0.6, 0], size: [1, 1, 1] },
        { shape: 'sphere', color: '#2b8a3e', position: [-2, 0, 0], size: 0.7 },
        { shape: 'cone', color: '#e8590c', position: [0, 0, 0], scale: 1.2 },
        { shape: 'cylinder', color: '#7048e8', position: [2, 0, 0] },
        { shape: 'torus', color: '#e03131', position: [4, 0, 0], rotation: [0.8, 0, 0] },
      ],
    },
  ]],
  ['schedule', 'A week view and a timeline view.', [
    ...(['week', 'timeline'] as const).map((view) => ({
      type: 'schedule' as const,
      view,
      title: `Schedule: ${view}`,
      axis: { start: '08:00', end: '18:00' },
      rows: [
        {
          group: 'Monday',
          items: [
            { label: 'Stand-up', start: '09:00', end: '09:30', tone: 'accent' as const, hint: 'Daily', action: 'open_standup' },
            { label: 'Review', start: '14:00', end: '15:30', tone: 'warning' as const },
          ],
        },
        { group: 'Tuesday', items: [{ label: 'Planning', start: '10:00', end: '12:00', color: '#2b8a3e' }] },
      ],
    })),
  ]],
  ['segmented-control', 'A segmented control with a chosen option.', [
    { type: 'segmented-control', id: 'period', label: 'Period', options: ['Day', 'Week', 'Month'], value: 'Week' },
  ]],
  ['select', 'A select with a placeholder and one with a default option.', [
    { type: 'select', id: 'country', label: 'Country', options: ['Portugal', 'Spain', 'France'] },
    { type: 'select', id: 'currency', label: 'Currency', options: ['EUR', 'USD'], selected: 0 },
  ]],
  ['slider', 'A slider with a range and a step.', [
    { type: 'slider', id: 'budget', label: 'Budget', min: 0, max: 500, step: 50, value: 200 },
  ]],
  ['spacer', 'A spacer between two labels.', [{ type: 'row', items: [tag('Left'), { type: 'spacer' }, tag('Right')] }]],
  ['stat', 'Stats with a trend, and the hero size.', [
    { type: 'stat', label: 'Revenue', value: '€ 18,400', delta: '+12%', spark: [4, 6, 5, 9, 8, 11] },
    { type: 'stat', label: 'Churn', value: '1.8%', delta: '-0.3%' },
    { type: 'stat', label: 'Active users', value: '3,204', size: 'hero' },
  ]],
  ['steps', 'Steps with the second one in progress.', [
    {
      type: 'steps',
      current: 1,
      steps: [{ title: 'Cart', desc: 'Items chosen' }, { title: 'Payment', desc: 'Card details' }, { title: 'Delivery' }],
    },
  ]],
  ['submit', 'A form with its submit button.', [
    { type: 'input', id: 'city', label: 'City' },
    { type: 'checkbox', label: 'I accept the terms', group: 'terms' },
    { type: 'submit', label: 'Send', action: 'send_form', resetAction: 'reset_form', groups: ['city', 'terms'] },
  ]],
  ['svg', 'An inline SVG drawing.', [{ type: 'svg', title: 'Flow', height: 120, code: BOXES_SVG }]],
  ['switch', 'A switch on and a switch off.', [
    { type: 'switch', label: 'Email alerts', checked: true, action: 'toggle_email' },
    { type: 'switch', label: 'SMS alerts', action: 'toggle_sms' },
  ]],
  ['table', 'A table with every cell type, totals, export and row details, and a wrapped one.', [
    {
      type: 'table',
      columns: ['#', 'Region', 'Product', 'Sales', 'Change', 'Target', 'State', 'Trend', 'Score'],
      types: ['index', 'group', 'text', 'num', 'delta', 'bar', 'badge', 'spark', 'ring'],
      total: true,
      export: true,
      rows: [
        ['', 'North', 'City bike', 120, '+12%', 80, 'Ready', '3,5,4,8', 72],
        ['', 'South', 'Cargo bike', 64, '-4%', 45, 'Late', '8,6,5,4', 38],
      ],
      details: [[note('Sold mostly in Porto and Braga.')], null],
    },
    {
      type: 'table',
      wrap: true,
      columns: ['Risk', 'What happens'],
      rows: [['Late stock', 'The launch moves by one week and the campaign has to be booked again.']],
    },
  ]],
  ['tabs', 'Two tabs.', [
    {
      type: 'tabs',
      tabs: [
        { label: 'Summary', items: [note('Sales grew 12% this week.'), tag('Up')] },
        { label: 'Details', items: [{ type: 'keyvalue', pairs: [{ key: 'Orders', value: '120' }] }] },
      ],
    },
  ]],
  ['text', 'Text in every size, tone and alignment.', [
    ...(['display', 'h1', 'h2', 'h3', 'body', 'muted', 'caption'] as const).map((size) => ({
      type: 'text' as const,
      size,
      content: `Size ${size}`,
    })),
    ...(['danger', 'success', 'warning', 'info', 'muted'] as const).map((tone) => ({
      type: 'text' as const,
      tone,
      content: `Tone ${tone}`,
    })),
    ...(['left', 'center', 'right'] as const).map((align) => ({ type: 'text' as const, align, content: `Aligned ${align}` })),
    { type: 'text', mono: true, content: '0x1F 1010 monospace' },
  ]],
  ['textarea', 'A text area with a value and one with a placeholder.', [
    { type: 'textarea', id: 'comment', label: 'Comment', rows: 4, value: 'Deliver after 10 am.' },
    { type: 'textarea', id: 'other', label: 'Anything else', placeholder: 'Optional' },
  ]],
  ['timeline', 'A timeline of three events.', [
    {
      type: 'timeline',
      items: [
        { time: '09:00', title: 'Order received', desc: 'Web shop' },
        { time: '11:30', title: 'Packed' },
        { time: '16:00', title: 'Delivered', desc: 'Signed by the customer' },
      ],
    },
  ]],
  ['video', 'A video player with a poster.', [
    { type: 'video', src: '/assets/media/sample.mp4', alt: 'Big Buck Bunny trailer', poster: PHOTO, loop: true, muted: true, aspectRatio: '16:9' },
  ]],
  ['visual', 'A sandboxed HTML visual.', [{ type: 'visual', title: 'Page load share', html: PING_HTML }]],
  ['x-post', 'A thread preview for X.', [
    {
      type: 'x-post',
      timestamp: 'Draft',
      limit: 280,
      author: { name: 'Ada Lovelace', handle: 'ada', avatar: AVATAR, verified: true },
      posts: [
        { text: 'The new checkout is live today.', images: [PHOTO] },
        { text: 'It is two steps shorter.', quote: { name: 'Grace Hopper', handle: 'grace', text: 'Ship small, ship often.' } },
      ],
    },
  ]],
];

/**
 * @description The "Gen UI components" session: each question is one component tag, its answer draws it.
 * @const genUiComponents
 * @memberOf module:stories/pages/sessions/gen-ui-components
 */
export const genUiComponents: MockSession = {
  id: 'gen-ui-components',
  title: 'Gen UI components',
  at: '2026-12-24T09:00:00Z',
  turns: EXAMPLES.map(([ask, sentence, items]) => ({ ask, words: [], answer: sentence + ui({ items }) })),
};
