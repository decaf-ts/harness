OpenSky port provenance
========================

Files under `src/shared/` port deterministic logic from OpenSky
(https://github.com/saadkamal/opensky) at commit
439b937442f34adc927578cde1195b868888394a (version 0.9.22), licensed under
the MIT License.

Upstream paths ported:
- app/commands.js, app/shortcuts.js, app/languages.js, app/phrases.json
- app/controls/cost.js, app/controls/map.js, app/controls/numbers.js
- app/workflows.js, app/workflow-learning.js
- app/headless/open.js, app/headless/approve.js, app/chat-completions.js
- app/diagnostics.js, app/permissions.js, app/providers.js, app/gateway-url.js
- app/browser/*, app/window-only.js, app/pointer.js, app/controls/question.js

The upstream MIT license text is unchanged and applies to these ported
portions. No external OpenSky application code or binary is required at
runtime; all logic is self-contained in this plugin.
