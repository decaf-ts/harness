# Browser panel

`BrowserPanelComponent` (`ngx-decaf-harness-browser-panel`): the Browser tab of the right panel, with the live view of the
browser of the session. Declared by `BrowserPanel` (`../../panels.ts`) and loaded with its first tab. The
site-permissions window (`browser-perm-modal`) is drawn in `ngx-decaf-harness-modal`, which owns its title, close
button, Escape, mask, focus and focus return; the reset action is a `ngx-decaf-button`.
