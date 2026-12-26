---
author: claude/claude-code
date: 2026-12-24
---
# Workspace transcript autoscroll stops before asynchronously drawn charts

**Symptom.** Opening the Sales report session in `Pages/Workspace` sometimes stops short of the bottom of the conversation (`scrollTop` 1253 of 1579, seen in two of three openings). The charts grow after the initial scroll and the transcript stays where it stopped.

**Where.** Seen on the running `Pages/Workspace` story (light theme, 1440x900, 2026-12-24). Real components involved: `plugins/chat/src/ui/components/conversation/conversation.component.ts` (autoscroll) and `plugins/gen-ui/src/ui/components/chart/chart.component.ts` (`@defer` + ApexCharts). The story only supplies the data.

**Cause.** `DcfHarnessChatConversationComponent` sets `scrollPending` only when `messages()` or `running()` changes and scrolls once in `ngAfterViewChecked` (`scrollToBottom()`). ApexCharts renders and resizes asynchronously after that check, growing `scrollHeight` with no scroll follow-up and no `ResizeObserver` on the transcript content. The same components run in the real application, so it behaves the same.

**Check.** Open a conversation with Gen UI charts and confirm the transcript lands at the bottom after the charts finish drawing.

## Resolution (2026-12-24)

Fixed in `c853ff6f`, checked by `conversation.component.spec.ts` (26 tests) and `chat.component.spec.ts` (48 tests), not looked at in a browser.

- `DcfHarnessChatConversationComponent` observes its content wrapper with `ResizeObserver`: while following, late growth (charts, images, fonts) keeps the transcript at the end; while scrolled up it leaves the reader in place and raises `unread`.
- The jump button is in flow at the right edge above the composer (centred column in the workspace, 44 px target): arrow with unread dot when new content is pending, pulsing kit `dots` glyph with accent colour while `running()`, with accessible names `new_messages_jump_to_latest` and `answering_jump_to_latest` in en and pt.

## Resolution (2026-12-24, second pass)

Reopened after review of `c853ff6f`; fixed in `7f34a14a`, checked by `conversation.component.spec.ts` (29 tests), `chat.component.spec.ts` (52 tests), the chat structure tests and a headless Chromium check on the compiled classes.

- Content wrapper uses `flex-[1_0_auto]`; `ResizeObserver` watches both the content wrapper and the transcript, pinning at the end on late growth or when the transcript box shrinks (approval card, taller composer).
- Following stops only on an upward `scrollTop` move; growth between frames never stops it. Unread comes only from visible text of the last assistant message (no layout observer, no flags/parts); `followLatest()` from the composer send action resumes following.
- Jump button icons are stacked (`absolute inset-0`), pulse only while `running()`.
- Headless Chromium check at 1440x900 and 390x844: growth at end stayed pinned (scrollTop 932/932), scrolled-up growth left top at 0 with no pull, arrow and dots both 20x20 centered on the 44 px button, pulse only when running, 390 px button 44x44 ending at 374 (same right edge as the composer card) and above the composer.
