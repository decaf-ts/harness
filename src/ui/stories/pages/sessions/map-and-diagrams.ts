/**
 * @module stories/pages/sessions/map-and-diagrams
 * @description Mock session "Map and diagrams": a coordinate map, a Mermaid flow, an architecture diagram and an SVG.
 */
import { ui, type MockSession } from '../session-fixture';

const DISPATCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160" role="img" aria-label="Dispatch windows">
  <rect x="0" y="0" width="320" height="160" rx="12" fill="#eef2ff"/>
  <rect x="32" y="96" width="40" height="40" rx="4" fill="#3b5bdb"/>
  <rect x="96" y="72" width="40" height="64" rx="4" fill="#3b5bdb"/>
  <rect x="160" y="48" width="40" height="88" rx="4" fill="#3b5bdb"/>
  <rect x="224" y="32" width="40" height="104" rx="4" fill="#3b5bdb"/>
  <text x="160" y="148" text-anchor="middle" font-size="12" fill="#1f2430">Mon · Tue · Wed · Thu</text>
</svg>`;

const ORDER_FLOW = `flowchart LR
  Checkout --> Payment
  Payment -->|paid| Warehouse
  Warehouse --> Packing
  Packing --> Carrier
  Carrier --> Delivery`;

/**
 * @description The "Map and diagrams" session: four turns, each drawing one visual block.
 * @const mapAndDiagrams
 * @memberOf module:stories/pages/sessions/map-and-diagrams
 */
export const mapAndDiagrams: MockSession = {
  id: 'map-and-diagrams',
  title: 'Map and diagrams',
  at: '2026-12-21T14:10:00Z',
  turns: [
    {
      ask: 'Show the depots and the north delivery route.',
      words: ['map', 'depot', 'route', 'north'],
      answer: 'Four depots serve the region; the north route links Lisbon, Coimbra, Porto and Braga.' +
        ui({
          items: [
            {
              type: 'map',
              id: 'depot',
              title: 'Depot network',
              height: 320,
              locations: [
                { id: 'lisbon', label: 'Lisbon depot', coordinates: [-9.1393, 38.7223], description: 'Main warehouse' },
                { id: 'coimbra', label: 'Coimbra depot', coordinates: [-8.4132, 40.2033], description: 'Central hub' },
                { id: 'porto', label: 'Porto depot', coordinates: [-8.6109, 41.1579], description: 'Northern hub' },
                { id: 'braga', label: 'Braga depot', coordinates: [-8.4265, 41.5454] },
              ],
              routes: [
                {
                  id: 'north',
                  label: 'North delivery route',
                  coordinates: [
                    [-9.1393, 38.7223],
                    [-8.4132, 40.2033],
                    [-8.6109, 41.1579],
                    [-8.4265, 41.5454],
                  ],
                },
              ],
            },
          ],
        }),
    },
    {
      ask: 'Draw the order flow from checkout to delivery.',
      words: ['mermaid', 'flowchart', 'checkout', 'warehouse'],
      answer: 'The order flow moves through payment, picking and dispatch before the carrier takes over.' +
        ui({ items: [{ type: 'mermaid', code: ORDER_FLOW }] }),
    },
    {
      ask: 'Show how the storefront talks to the services.',
      words: ['architecture', 'service', 'storefront', 'gateway'],
      answer:
        'The storefront calls the gateway over HTTPS; the gateway fans out to orders, catalog and the database.' +
        ui({
          items: [
            {
              type: 'diagram',
              kind: 'architecture',
              id: 'storefront-architecture',
              title: 'Storefront architecture',
              variant: 'light',
              nodes: [
                { id: 'storefront', label: 'Storefront', sub: 'Angular client', type: 'input', x: 24, y: 48, w: 128, h: 48 },
                { id: 'gateway', label: 'API gateway', sub: 'REST + SSE', type: 'focal', x: 212, y: 48, w: 144, h: 48 },
                { id: 'orders', label: 'Orders service', type: 'backend', x: 416, y: 24, w: 144, h: 48 },
                { id: 'catalog', label: 'Catalog service', type: 'backend', x: 416, y: 88, w: 144, h: 48 },
                { id: 'store', label: 'Postgres', sub: 'orders + catalog', type: 'store', x: 416, y: 152, w: 144, h: 48 },
              ],
              edges: [
                { from: 'storefront', to: 'gateway', label: 'HTTPS', kind: 'link' },
                { from: 'gateway', to: 'orders', label: 'routes', kind: 'accent' },
                { from: 'gateway', to: 'catalog', label: 'reads' },
                { from: 'orders', to: 'store', label: 'writes', kind: 'dashed' },
                { from: 'catalog', to: 'store', label: 'reads', kind: 'dashed' },
              ],
              zones: [{ label: 'Cluster', x: 392, y: 8, w: 188, h: 204 }],
            },
          ],
        }),
    },
    {
      ask: 'Draw the weekly dispatch schedule as a graphic.',
      words: ['graphic', 'svg', 'dispatch', 'window'],
      answer: 'This small SVG shows the dispatch windows across the four working days.' +
        ui({ items: [{ type: 'svg', title: 'Dispatch windows', height: 220, code: DISPATCH_SVG }] }),
    },
  ],
};
