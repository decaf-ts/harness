# Harness CSS variable inventory

Variables from the for-angular layer referenced or set by `src/ui/harness`, `src/ui/agent`, `src/ui/slots`, `src/ui/gen-ui` and `src/frontend/src` (production `.ts`, `.html`, `.scss`, `.css`; specs excluded), plus the design tokens behind the Tailwind utilities those files use. Values are copied from for-angular and the Tailwind 4 default theme imported by it; no value was invented.

## Resolved variables

| variable | value light | value dark | origin file in for-angular | used by |
|---|---|---|---|---|
| `--color-danger` | `#dc2626` | `#dc2626` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-danger-shade` | `#b91c1c` | `#b91c1c` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-danger-tint` | `#fee2e2` | `#fee2e2` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-error-100` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 20%, white)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 20%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-error-200` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 35%, white)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 35%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/workspaces/harness-workspace-chat/theme.ts` |
| `--color-error-300` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 50%, white)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 50%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-history-item/theme.ts` |
| `--color-error-400` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 70%, white)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 70%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-error-50` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 10%, white)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 10%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-error-500` | `var(--dcf-color-danger, #dc2626)` | `var(--dcf-color-danger, #dc2626)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-error-600` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 85%, black)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 85%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-error-700` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 65%, black)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 65%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-history-item/theme.ts` |
| `--color-error-800` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 45%, black)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 45%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-error-900` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 30%, black)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 30%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-error-950` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 15%, black)` | `color-mix(in oklch, var(--dcf-color-danger, #dc2626) 15%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/agent-chat/theme.ts` |
| `--color-info` | `#2563eb` | `#2563eb` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-notification/theme.ts` |
| `--color-primary` | `#5b2ecc` | `#5b2ecc` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-primary-100` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 20%, white)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 20%, white)` | src/tailwind.theme.css (@theme inline) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-primary-200` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 35%, white)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 35%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-header/theme.ts` |
| `--color-primary-300` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 50%, white)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 50%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-primary-400` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 70%, white)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 70%, white)` | src/tailwind.theme.css (@theme inline) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-primary-50` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 10%, white)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 10%, white)` | src/tailwind.theme.css (@theme inline) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-primary-500` | `var(--dcf-color-primary, #5b2ecc)` | `var(--dcf-color-primary, #5b2ecc)` | src/tailwind.theme.css (@theme inline) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-primary-600` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 85%, black)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 85%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-primary-700` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 65%, black)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 65%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-primary-800` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 45%, black)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 45%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-header/theme.ts` |
| `--color-primary-900` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 30%, black)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 30%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-history/theme.ts` |
| `--color-primary-950` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 15%, black)` | `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 15%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-header/theme.ts` |
| `--color-primary-shade` | `#4c25b8` | `#4c25b8` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-knowledge-base-selector/theme.ts` |
| `--color-primary-tint` | `#f0eaff` | `#f0eaff` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-secondary-light-100` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 20%, white)` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 20%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--color-secondary-light-300` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 50%, white)` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 50%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-secondary-light-400` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 70%, white)` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 70%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/workflow/harness-workflow-canvas/theme.ts` |
| `--color-secondary-light-500` | `var(--dcf-color-secondary, #2563eb)` | `var(--dcf-color-secondary, #2563eb)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--color-secondary-light-600` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 85%, black)` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 85%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/workflow/harness-workflow-canvas/theme.ts` |
| `--color-secondary-light-700` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 65%, black)` | `color-mix(in oklch, var(--dcf-color-secondary, #2563eb) 65%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--color-success` | `#00bfa5` | `#00bfa5` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-approval/theme.ts` |
| `--color-success-100` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 20%, white)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 20%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--color-success-300` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 50%, white)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 50%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-success-400` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 70%, white)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 70%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-success-50` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 10%, white)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 10%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-tool-tracker/theme.ts` |
| `--color-success-500` | `var(--dcf-color-success, #00bfa5)` | `var(--dcf-color-success, #00bfa5)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-success-600` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 85%, black)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 85%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-success-700` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 65%, black)` | `color-mix(in oklch, var(--dcf-color-success, #00bfa5) 65%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-success-shade` | `#009e89` | `#009e89` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-approval/theme.ts` |
| `--color-success-tint` | `#d9f8f3` | `#d9f8f3` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-warning-100` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 20%, white)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 20%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-300` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 50%, white)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 50%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-warning-400` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 70%, white)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 70%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-50` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 10%, white)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 10%, white)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-500` | `var(--dcf-color-warning, #ffa420)` | `var(--dcf-color-warning, #ffa420)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-warning-600` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 85%, black)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 85%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-700` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 65%, black)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 65%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--color-warning-800` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 45%, black)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 45%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-900` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 30%, black)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 30%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-950` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 15%, black)` | `color-mix(in oklch, var(--dcf-color-warning, #ffa420) 15%, black)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-warning-shade` | `#e28600` | `#e28600` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-approval/theme.ts` |
| `--color-warning-tint` | `#fff1d6` | `#fff1d6` | src/tailwind.theme.css (@theme) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--color-amber-100` | `oklch(96.2% 0.059 95.617)` | `oklch(96.2% 0.059 95.617)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-amber-200` | `oklch(92.4% 0.12 95.746)` | `oklch(92.4% 0.12 95.746)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--color-amber-50` | `oklch(98.7% 0.022 95.277)` | `oklch(98.7% 0.022 95.277)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-amber-900` | `oklch(41.4% 0.112 45.904)` | `oklch(41.4% 0.112 45.904)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-amber-950` | `oklch(27.9% 0.077 45.635)` | `oklch(27.9% 0.077 45.635)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--color-black` | `#000` | `#000` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/theme.ts` |
| `--color-cyan-600` | `oklch(60.9% 0.126 221.723)` | `oklch(60.9% 0.126 221.723)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-attachment-preview/theme.ts` |
| `--color-cyan-700` | `oklch(52% 0.105 223.128)` | `oklch(52% 0.105 223.128)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-attachment-preview/theme.ts` |
| `--color-gray-100` | `oklch(96.7% 0.003 264.542)` | `oklch(96.7% 0.003 264.542)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-gray-200` | `oklch(92.8% 0.006 264.531)` | `oklch(92.8% 0.006 264.531)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--color-gray-300` | `oklch(87.2% 0.01 258.338)` | `oklch(87.2% 0.01 258.338)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--color-gray-400` | `oklch(70.7% 0.022 261.325)` | `oklch(70.7% 0.022 261.325)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-gray-50` | `oklch(98.5% 0.002 247.839)` | `oklch(98.5% 0.002 247.839)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/header/theme.ts` |
| `--color-gray-500` | `oklch(55.1% 0.027 264.364)` | `oklch(55.1% 0.027 264.364)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--color-gray-600` | `oklch(44.6% 0.03 256.802)` | `oklch(44.6% 0.03 256.802)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--color-gray-700` | `oklch(37.3% 0.034 259.733)` | `oklch(37.3% 0.034 259.733)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--color-gray-800` | `oklch(27.8% 0.033 256.848)` | `oklch(27.8% 0.033 256.848)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/header/theme.ts` |
| `--color-gray-900` | `oklch(21% 0.034 264.665)` | `oklch(21% 0.034 264.665)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--color-gray-950` | `oklch(13% 0.028 261.692)` | `oklch(13% 0.028 261.692)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/header/theme.ts` |
| `--color-green-100` | `oklch(96.2% 0.044 156.743)` | `oklch(96.2% 0.044 156.743)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-green-300` | `oklch(87.1% 0.15 154.449)` | `oklch(87.1% 0.15 154.449)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-green-400` | `oklch(79.2% 0.209 151.711)` | `oklch(79.2% 0.209 151.711)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-green-50` | `oklch(98.2% 0.018 155.826)` | `oklch(98.2% 0.018 155.826)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-green-600` | `oklch(62.7% 0.194 149.214)` | `oklch(62.7% 0.194 149.214)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-green-700` | `oklch(52.7% 0.154 150.069)` | `oklch(52.7% 0.154 150.069)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-green-900` | `oklch(39.3% 0.095 152.535)` | `oklch(39.3% 0.095 152.535)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-green-950` | `oklch(26.6% 0.065 152.934)` | `oklch(26.6% 0.065 152.934)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-neutral-100` | `oklch(97% 0 none)` | `oklch(97% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-200` | `oklch(92.2% 0 none)` | `oklch(92.2% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-300` | `oklch(87% 0 none)` | `oklch(87% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-400` | `oklch(70.8% 0 none)` | `oklch(70.8% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-message-actions/theme.ts` |
| `--color-neutral-50` | `oklch(98.5% 0 none)` | `oklch(98.5% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-message/theme.ts` |
| `--color-neutral-500` | `oklch(55.6% 0 none)` | `oklch(55.6% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-message-actions/theme.ts` |
| `--color-neutral-600` | `oklch(43.9% 0 none)` | `oklch(43.9% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-700` | `oklch(37.1% 0 none)` | `oklch(37.1% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-800` | `oklch(26.9% 0 none)` | `oklch(26.9% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-900` | `oklch(20.5% 0 none)` | `oklch(20.5% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-neutral-950` | `oklch(14.5% 0 none)` | `oklch(14.5% 0 none)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-code-block/theme.ts` |
| `--color-red-100` | `oklch(93.6% 0.032 17.717)` | `oklch(93.6% 0.032 17.717)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-red-200` | `oklch(88.5% 0.062 18.334)` | `oklch(88.5% 0.062 18.334)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--color-red-300` | `oklch(80.8% 0.114 19.571)` | `oklch(80.8% 0.114 19.571)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-red-400` | `oklch(70.4% 0.191 22.216)` | `oklch(70.4% 0.191 22.216)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-red-50` | `oklch(97.1% 0.013 17.38)` | `oklch(97.1% 0.013 17.38)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-red-600` | `oklch(57.7% 0.245 27.325)` | `oklch(57.7% 0.245 27.325)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-red-700` | `oklch(50.5% 0.213 27.518)` | `oklch(50.5% 0.213 27.518)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-red-900` | `oklch(39.6% 0.141 25.723)` | `oklch(39.6% 0.141 25.723)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-diff/theme.ts` |
| `--color-red-950` | `oklch(25.8% 0.092 26.042)` | `oklch(25.8% 0.092 26.042)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--color-slate-900` | `oklch(20.8% 0.042 265.755)` | `oklch(20.8% 0.042 265.755)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-attachment-input/theme.ts` |
| `--color-slate-950` | `oklch(12.9% 0.042 264.695)` | `oklch(12.9% 0.042 264.695)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-knowledge-base-selector/theme.ts` |
| `--color-teal-100` | `oklch(95.3% 0.051 180.801)` | `oklch(95.3% 0.051 180.801)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-knowledge-base-selector/theme.ts` |
| `--color-teal-200` | `oklch(91% 0.096 180.426)` | `oklch(91% 0.096 180.426)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--color-teal-300` | `oklch(85.5% 0.138 181.071)` | `oklch(85.5% 0.138 181.071)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-teal-400` | `oklch(77.7% 0.152 181.912)` | `oklch(77.7% 0.152 181.912)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-teal-50` | `oklch(98.4% 0.014 180.72)` | `oklch(98.4% 0.014 180.72)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-knowledge-base-selector/theme.ts` |
| `--color-teal-500` | `oklch(70.4% 0.14 182.503)` | `oklch(70.4% 0.14 182.503)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-suggestion-dialog/theme.ts` |
| `--color-teal-600` | `oklch(60% 0.118 184.704)` | `oklch(60% 0.118 184.704)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-teal-700` | `oklch(51.1% 0.096 186.391)` | `oklch(51.1% 0.096 186.391)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-document/theme.ts` |
| `--color-teal-900` | `oklch(38.6% 0.063 188.416)` | `oklch(38.6% 0.063 188.416)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-knowledge-base-selector/theme.ts` |
| `--color-white` | `#fff` | `#fff` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--dcf-color-contrast-black` | `#000000` | `#000000` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-contrast-white` | `#ffffff` | `#ffffff` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-danger-shade` | `#b91c1c` | `#b91c1c` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcf-color-danger-tint` | `#fee2e2` | `#fee2e2` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcf-color-dark` | `#182230` | `#182230` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcf-color-gray-0` | `var(--color-gray-50)` | `var(--color-gray-50)` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcf-color-info-shade` | `#1d4ed8` | `#1d4ed8` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dcf-color-info-tint` | `#dbeafe` | `#dbeafe` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dcf-color-medium` | `#535862` | `#535862` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcf-color-primary-shade` | `#4c25b8` | `#4c25b8` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcf-color-secondary` | `#2563eb` | `#2563eb` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-secondary-shade` | `#1d4ed8` | `#1d4ed8` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dcf-color-secondary-tint` | `#dbeafe` | `#dbeafe` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcf-color-success-shade` | `#009e89` | `#009e89` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-success-tint` | `#d9f8f3` | `#d9f8f3` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcf-color-tertiary-shade` | `#0e7490` | `#0e7490` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss` |
| `--dcf-color-warning-shade` | `#e28600` | `#e28600` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-warning-tint` | `#fff1d6` | `#fff1d6` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--decaf-accent-color` | `not declared (per-chain fallback in gen-ui scss)` | `color-mix(in srgb, var(--dcf-color-secondary) 55%, white)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-border-color` | `not declared (per-chain fallback in gen-ui scss)` | `var(--dcf-color-gray-7)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-device-switch-active` | `not declared (per-chain fallback in gen-ui scss)` | `#70b5f9` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--decaf-device-switch-active-ink` | `not declared (per-chain fallback in gen-ui scss)` | `#08243d` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--decaf-hover-color` | `not declared (per-chain fallback in gen-ui scss)` | `rgb(255 255 255 / 10%)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--decaf-muted-color` | `not declared (per-chain fallback in gen-ui scss)` | `color-mix(in srgb, var(--dcf-color-gray-4) 70%, var(--dcf-color-gray-3))` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-muted-strong-color` | `not declared (per-chain fallback in gen-ui scss)` | `var(--decaf-muted-color)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--decaf-on-accent-color` | `not declared (per-chain fallback in gen-ui scss)` | `var(--dcf-color-gray-9)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-surface-alt` | `not declared (per-chain fallback in gen-ui scss)` | `var(--dcf-color-gray-9)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-surface-color` | `not declared (per-chain fallback in gen-ui scss)` | `var(--dcf-color-gray-8)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-text-color` | `not declared (per-chain fallback in gen-ui scss)` | `var(--dcf-color-gray-0)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--decaf-tint-color` | `not declared (per-chain fallback in gen-ui scss)` | `rgb(255 255 255 / 6%)` | src/gen-ui/components/_genui-palette.scss | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--dcf-default-dynamic-font` | `"Inter", sans-serif` | `"Inter", sans-serif` | src/assets/theme/variables.scss | `src/frontend/src/theme/variables.scss` |
| `--dcf-radius-md` | `0.75rem` | `0.75rem` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-scene3d/genui-scene3d.component.scss` |
| `--dcf-radius-sm` | `0.5rem` | `0.5rem` | src/assets/theme/variables.scss | `src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.scss` |
| `--animate-pulse` | `pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite` | `pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-skeleton/theme.ts` |
| `--animate-slide-top` | `slide-top 0.25s ease-out both` | `slide-top 0.25s ease-out both` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-notification/theme.ts` |
| `--animate-spin` | `spin 1s linear infinite` | `spin 1s linear infinite` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-icon/theme.ts` |
| `--ease-out` | `cubic-bezier(0, 0, 0.2, 1)` | `cubic-bezier(0, 0, 0.2, 1)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/chat/harness-at-file-picker/theme.ts` |
| `--font-mono` | `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace` | `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-agent-step/theme.ts` |
| `--font-weight-bold` | `700` | `700` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-approval/theme.ts` |
| `--font-weight-extrabold` | `800` | `800` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/projects/harness-projects-page/theme.ts` |
| `--font-weight-medium` | `500` | `500` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--font-weight-semibold` | `600` | `600` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--leading-normal` | `1.5` | `1.5` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/board/harness-board-page/theme.ts` |
| `--leading-relaxed` | `1.625` | `1.625` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--leading-snug` | `1.375` | `1.375` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-slash-commands/theme.ts` |
| `--leading-tight` | `1.25` | `1.25` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/workspaces/harness-file-preview/theme.ts` |
| `--radius-2xl` | `1rem` | `1rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-attachment-input/theme.ts` |
| `--radius-lg` | `0.5rem` | `0.5rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--radius-md` | `0.375rem` | `0.375rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--radius-sm` | `0.25rem` | `0.25rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/resize-handle/theme.ts` |
| `--radius-xl` | `0.75rem` | `0.75rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/region-menu/theme.ts` |
| `--shadow-2xl` | `0 25px 50px -12px rgb(0 0 0 / 0.25)` | `0 25px 50px -12px rgb(0 0 0 / 0.25)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/right/theme.ts` |
| `--shadow-lg` | `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` | `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--shadow-theme-sm` | `0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)` | `0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-conversation/theme.ts` |
| `--shadow-theme-xs` | `0 1px 2px 0 rgb(0 0 0 / 0.05)` | `0 1px 2px 0 rgb(0 0 0 / 0.05)` | src/tailwind.theme.css (@theme inline) | `src/ui/agent/components/chat-approval/theme.ts` |
| `--shadow-xl` | `0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)` | `0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-attachment-input/theme.ts` |
| `--spacing` | `0.25rem` | `0.25rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--text-base` | `1rem` | `1rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/header/theme.ts` |
| `--text-base--line-height` | `calc(1.5 / 1)` | `calc(1.5 / 1)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/components/shell/header/theme.ts` |
| `--text-lg` | `1.125rem` | `1.125rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-greeting/theme.ts` |
| `--text-lg--line-height` | `calc(1.75 / 1.125)` | `calc(1.75 / 1.125)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-greeting/theme.ts` |
| `--text-sm` | `0.875rem` | `0.875rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--text-sm--line-height` | `calc(1.25 / 0.875)` | `calc(1.25 / 0.875)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--text-theme-sm` | `14px` | `14px` | src/tailwind.theme.css (@theme) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--text-theme-sm--line-height` | `20px` | `20px` | src/tailwind.theme.css (@theme) | `src/frontend/src/app/components/menu-footer/theme.ts` |
| `--text-xl` | `1.25rem` | `1.25rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/graph/graph-canvas/theme.ts` |
| `--text-xl--line-height` | `calc(1.75 / 1.25)` | `calc(1.75 / 1.25)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/harness/graph/graph-canvas/theme.ts` |
| `--text-xs` | `0.75rem` | `0.75rem` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--text-xs--line-height` | `calc(1 / 0.75)` | `calc(1 / 0.75)` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/frontend/src/app/app.theme.ts` |
| `--tracking-wide` | `0.025em` | `0.025em` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-artifact-console/theme.ts` |
| `--tracking-wider` | `0.05em` | `0.05em` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-header/theme.ts` |
| `--tracking-widest` | `0.1em` | `0.1em` | tailwindcss/theme.css (imported by src/assets/tailwind.consumer.css) | `src/ui/agent/components/chat-message/theme.ts` |
| `--dcf-alias-bg-app` | `var(--dcf-alias-surface-canvas)` | `var(--dcf-alias-surface-canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-bg-base` | `var(--dcf-alias-surface-canvas)` | `var(--dcf-alias-surface-canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-bg-hover` | `var(--dcf-alias-surface-interactive-hover)` | `var(--dcf-alias-surface-interactive-hover)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-bg-layer-1` | `var(--dcf-alias-surface-layer-1)` | `var(--dcf-alias-surface-layer-1)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-bg-layer-2` | `var(--dcf-alias-surface-layer-2)` | `var(--dcf-alias-surface-layer-2)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-bg-layer-3` | `var(--dcf-alias-surface-layer-3)` | `var(--dcf-alias-surface-layer-3)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-bg-overlay` | `var(--dsw-alias-bg-overlay, var(--dcf-alias-surface-scrim))` | `var(--dsw-alias-bg-overlay, var(--dcf-alias-surface-scrim))` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-default` | `var( --dsw-alias-border-l2, color-mix(in srgb, CanvasText 12%, transparent) )` | `var( --dsw-alias-border-l2, color-mix(in srgb, CanvasText 12%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-border-focus` | `var(--dsw-alias-border-selected, Highlight)` | `var(--dsw-alias-border-selected, Highlight)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-border-l1` | `var(--dsw-alias-border-l1, var(--dcf-alias-border-default))` | `var(--dsw-alias-border-l1, var(--dcf-alias-border-default))` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-l2` | `var(--dcf-alias-border-default)` | `var(--dcf-alias-border-default)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-l3` | `var(--dcf-alias-border-strong)` | `var(--dcf-alias-border-strong)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-l4` | `var(--dsw-alias-border-l4, var(--dcf-alias-border-strong))` | `var(--dsw-alias-border-l4, var(--dcf-alias-border-strong))` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-selected` | `var(--dcf-alias-border-focus)` | `var(--dcf-alias-border-focus)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-border-strong` | `var( --dsw-alias-border-l3, color-mix(in srgb, CanvasText 18%, transparent) )` | `var( --dsw-alias-border-l3, color-mix(in srgb, CanvasText 18%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/studio/harness-agent-hierarchy.page.ts` |
| `--dcf-alias-brand-accent` | `var(--dsw-alias-brand-primary-new-colorprimary-new-color, Highlight)` | `var(--dsw-alias-brand-primary-new-colorprimary-new-color, Highlight)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-brand-on-accent` | `var(--dcf-alias-text-on-accent)` | `var(--dcf-alias-text-on-accent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/studio/harness-agent-hierarchy.page.ts` |
| `--dcf-alias-brand-primary` | `var(--dsw-alias-brand-primary, CanvasText)` | `var(--dsw-alias-brand-primary, CanvasText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-brand-primary-hover` | `var( --dsw-alias-button-primary-hover, var(--dcf-alias-brand-accent) )` | `var( --dsw-alias-button-primary-hover, var(--dcf-alias-brand-accent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-brand-soft` | `color-mix(in srgb, var(--dcf-alias-brand-accent) 16%, transparent)` | `color-mix(in srgb, var(--dcf-alias-brand-accent) 16%, transparent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-brand-strong` | `color-mix( in srgb, var(--dcf-alias-brand-accent) 55%, var(--dcf-alias-text-primary) )` | `color-mix( in srgb, var(--dcf-alias-brand-accent) 55%, var(--dcf-alias-text-primary) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-chart-1` | `var(--dcf-alias-viz-messages)` | `var(--dcf-alias-viz-messages)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-2` | `var(--dcf-alias-viz-tools)` | `var(--dcf-alias-viz-tools)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-3` | `var(--dcf-alias-viz-system)` | `var(--dcf-alias-viz-system)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-4` | `var(--dcf-alias-state-warning)` | `var(--dcf-alias-state-warning)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-5` | `var(--dcf-alias-state-danger)` | `var(--dcf-alias-state-danger)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-6` | `var(--dcf-alias-brand-accent)` | `var(--dcf-alias-brand-accent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-chart-grid` | `var(--dcf-alias-border-default)` | `var(--dcf-alias-border-default)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-code-bg` | `var( --dsw-alias-markdown-code-block, color-mix(in srgb, CanvasText 6%, Canvas) )` | `var( --dsw-alias-markdown-code-block, color-mix(in srgb, CanvasText 6%, Canvas) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-code-diff-added` | `var( --dsw-alias-code-diff-added, color-mix(in srgb, LinkText 16%, transparent) )` | `var( --dsw-alias-code-diff-added, color-mix(in srgb, LinkText 16%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-code-diff-deleted` | `var( --dsw-alias-code-diff-deleted, color-mix(in srgb, ActiveText 16%, transparent) )` | `var( --dsw-alias-code-diff-deleted, color-mix(in srgb, ActiveText 16%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-code-inline` | `var(--dsw-alias-markdown-inline-code, var(--dcf-alias-code-bg))` | `var(--dsw-alias-markdown-inline-code, var(--dcf-alias-code-bg))` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-code-text` | `var(--dsw-alias-label-primary, CanvasText)` | `var(--dsw-alias-label-primary, CanvasText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-easing-standard` | `cubic-bezier(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-elevation-overlay` | `0 24px 48px color-mix(in srgb, CanvasText 24%, transparent)` | `0 24px 48px color-mix(in srgb, CanvasText 24%, transparent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-elevation-raised` | `0 2px 8px color-mix(in srgb, CanvasText 12%, transparent)` | `0 2px 8px color-mix(in srgb, CanvasText 12%, transparent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-font-family-text` | `var(--dsw-static-font-text, ui-sans-serif, system-ui, sans-serif)` | `var(--dsw-static-font-text, ui-sans-serif, system-ui, sans-serif)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-font-mono` | `var( --dsw-static-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace )` | `var( --dsw-static-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-label-inverted` | `var(--dcf-alias-text-inverse)` | `var(--dcf-alias-text-inverse)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-label-primary` | `var(--dcf-alias-text-primary)` | `var(--dcf-alias-text-primary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-label-secondary` | `var(--dcf-alias-text-secondary)` | `var(--dcf-alias-text-secondary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-label-tertiary` | `var(--dcf-alias-text-tertiary)` | `var(--dcf-alias-text-tertiary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-motion-base` | `180ms` | `180ms` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-motion-ease` | `ease-out` | `ease-out` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-motion-fast` | `120ms` | `120ms` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-motion-normal` | `200ms` | `200ms` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-radius-lg` | `0.875rem` | `0.875rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-radius-md` | `0.625rem` | `0.625rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-evals.page.ts` |
| `--dcf-alias-radius-sm` | `0.375rem` | `0.375rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-shadow-1` | `var(--dcf-alias-elevation-raised)` | `var(--dcf-alias-elevation-raised)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-evals.page.ts` |
| `--dcf-alias-shadow-2` | `var(--dcf-alias-elevation-raised)` | `var(--dcf-alias-elevation-raised)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shadow-3` | `var(--dcf-alias-elevation-overlay)` | `var(--dcf-alias-elevation-overlay)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shell-dock-height` | `40vh` | `40vh` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shell-inspector-width` | `336px` | `336px` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shell-rail-width` | `64px` | `64px` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shell-sidebar-width` | `264px` | `264px` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-shell-topbar-height` | `52px` | `52px` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-space-1` | `0.25rem` | `0.25rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-space-12` | `3rem` | `3rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-space-2` | `0.5rem` | `0.5rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/workspaces/harness-workspace-session.page.ts` |
| `--dcf-alias-space-3` | `0.75rem` | `0.75rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/workspaces/harness-workspace-session.page.ts` |
| `--dcf-alias-space-4` | `1rem` | `1rem` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-state-danger` | `var(--dsw-alias-state-error-primary, ActiveText)` | `var(--dsw-alias-state-error-primary, ActiveText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-state-danger-soft` | `var( --dsw-alias-state-error-secondary, color-mix(in srgb, ActiveText 16%, transparent) )` | `var( --dsw-alias-state-error-secondary, color-mix(in srgb, ActiveText 16%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-state-danger-strong` | `color-mix( in srgb, var(--dcf-alias-state-danger) 55%, var(--dcf-alias-text-primary) )` | `color-mix( in srgb, var(--dcf-alias-state-danger) 55%, var(--dcf-alias-text-primary) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-state-error-primary` | `var(--dcf-alias-state-danger)` | `var(--dcf-alias-state-danger)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-info` | `var(--dsw-alias-state-business-primary, Highlight)` | `var(--dsw-alias-state-business-primary, Highlight)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-info-primary` | `var(--dcf-alias-state-info)` | `var(--dcf-alias-state-info)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-info-strong` | `color-mix( in srgb, var(--dcf-alias-state-info) 55%, var(--dcf-alias-text-primary) )` | `color-mix( in srgb, var(--dcf-alias-state-info) 55%, var(--dcf-alias-text-primary) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-success` | `var(--dsw-alias-state-success-primary, LinkText)` | `var(--dsw-alias-state-success-primary, LinkText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-state-success-primary` | `var(--dcf-alias-state-success)` | `var(--dcf-alias-state-success)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-success-soft` | `var( --dsw-alias-state-success-tertiary, color-mix(in srgb, LinkText 16%, transparent) )` | `var( --dsw-alias-state-success-tertiary, color-mix(in srgb, LinkText 16%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-state-success-strong` | `color-mix( in srgb, var(--dcf-alias-state-success) 55%, var(--dcf-alias-text-primary) )` | `color-mix( in srgb, var(--dcf-alias-state-success) 55%, var(--dcf-alias-text-primary) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-state-warning` | `var(--dsw-alias-state-warn-primary, Mark)` | `var(--dsw-alias-state-warn-primary, Mark)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-state-warning-primary` | `var(--dcf-alias-state-warning)` | `var(--dcf-alias-state-warning)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-state-warning-soft` | `var( --dsw-alias-state-warn-tertiary, color-mix(in srgb, Mark 16%, transparent) )` | `var( --dsw-alias-state-warn-tertiary, color-mix(in srgb, Mark 16%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-state-warning-strong` | `color-mix( in srgb, var(--dcf-alias-state-warning) 55%, var(--dcf-alias-text-primary) )` | `color-mix( in srgb, var(--dcf-alias-state-warning) 55%, var(--dcf-alias-text-primary) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-results.page.ts` |
| `--dcf-alias-surface-canvas` | `var(--dsw-alias-bg-base, Canvas)` | `var(--dsw-alias-bg-base, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-surface-chrome` | `var(--dsw-alias-bg-layer-2, Canvas)` | `var(--dsw-alias-bg-layer-2, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-surface-elevated` | `var(--dsw-alias-bg-layer-2, Canvas)` | `var(--dsw-alias-bg-layer-2, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-surface-interactive-active` | `var( --dsw-alias-interactive-bg-active, color-mix(in srgb, Highlight 18%, transparent) )` | `var( --dsw-alias-interactive-bg-active, color-mix(in srgb, Highlight 18%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-surface-interactive-hover` | `var( --dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 8%, transparent) )` | `var( --dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 8%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/workspaces/harness-workspace-session.page.ts` |
| `--dcf-alias-surface-layer-1` | `var(--dsw-alias-bg-layer-1, Canvas)` | `var(--dsw-alias-bg-layer-1, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-surface-layer-2` | `var(--dsw-alias-bg-layer-2, Canvas)` | `var(--dsw-alias-bg-layer-2, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-surface-layer-3` | `var(--dsw-alias-bg-layer-3, Canvas)` | `var(--dsw-alias-bg-layer-3, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-surface-rail` | `var(--dsw-specific-sidebar-fill, Canvas)` | `var(--dsw-specific-sidebar-fill, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-surface-scrim` | `var( --dsw-alias-bg-mask-1, color-mix(in srgb, CanvasText 32%, transparent) )` | `var( --dsw-alias-bg-mask-1, color-mix(in srgb, CanvasText 32%, transparent) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-text-disabled` | `var( --dsw-alias-label-dimmed, color-mix(in srgb, CanvasText 40%, Canvas) )` | `var( --dsw-alias-label-dimmed, color-mix(in srgb, CanvasText 40%, Canvas) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-text-inverse` | `var(--dsw-alias-label-primary-inverted, Canvas)` | `var(--dsw-alias-label-primary-inverted, Canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-text-on-accent` | `var(--dsw-alias-label-on-color, #ffffff)` | `var(--dsw-alias-label-on-color, #ffffff)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-text-on-brand` | `var(--dcf-alias-text-on-accent)` | `var(--dcf-alias-text-on-accent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-text-on-danger` | `var(--dsw-alias-label-on-color, #ffffff)` | `var(--dsw-alias-label-on-color, #ffffff)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-text-primary` | `var(--dsw-alias-label-primary, CanvasText)` | `var(--dsw-alias-label-primary, CanvasText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-text-secondary` | `var( --dsw-alias-label-secondary, color-mix(in srgb, CanvasText 78%, Canvas) )` | `var( --dsw-alias-label-secondary, color-mix(in srgb, CanvasText 78%, Canvas) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/evals/harness-eval-run.page.ts` |
| `--dcf-alias-text-tertiary` | `var( --dsw-alias-label-tertiary, color-mix(in srgb, CanvasText 55%, Canvas) )` | `var( --dsw-alias-label-tertiary, color-mix(in srgb, CanvasText 55%, Canvas) )` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/integrations/harness-integrations.page.ts` |
| `--dcf-alias-viz-messages` | `var(--dsw-alias-chart-messages, Highlight)` | `var(--dsw-alias-chart-messages, Highlight)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-viz-system` | `var(--dsw-alias-chart-system, color-mix(in srgb, CanvasText 55%, Canvas))` | `var(--dsw-alias-chart-system, color-mix(in srgb, CanvasText 55%, Canvas))` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-alias-viz-tools` | `var(--dsw-alias-chart-tools, LinkText)` | `var(--dsw-alias-chart-tools, LinkText)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-border-radius` | `var(--dcf-alias-radius-md)` | `var(--dcf-alias-radius-md)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-border-radius-large` | `999px` | `999px` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-border-radius-small` | `var(--dcf-alias-radius-sm)` | `var(--dcf-alias-radius-sm)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-box-shadow-large` | `var(--dcf-alias-elevation-overlay)` | `var(--dcf-alias-elevation-overlay)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-box-shadow-small` | `0 1px 3px color-mix(in srgb, CanvasText 12%, transparent)` | `0 1px 3px color-mix(in srgb, CanvasText 12%, transparent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-card-background` | `var(--dcf-color-gray-0) (:root); var(--dcf-alias-surface-elevated) (harness scope)` | `var(--dcf-color-gray-8) (:root); var(--dcf-alias-surface-elevated) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-color-danger` | `#dc2626 (:root); var(--dcf-alias-state-danger) (harness scope)` | `#dc2626 (:root); var(--dcf-alias-state-danger) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-danger-text` | `var(--dcf-alias-state-danger)` | `var(--dcf-alias-state-danger)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-color-gray-1` | `var(--color-gray-100) (:root); var(--dcf-alias-surface-layer-2) (harness scope)` | `var(--color-gray-100) (:root); var(--dcf-alias-surface-layer-2) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--dcf-color-gray-2` | `var(--color-gray-200) (:root); var(--dcf-alias-border-default) (harness scope)` | `var(--color-gray-200) (:root); var(--dcf-alias-border-default) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-gray-3` | `var(--color-gray-300) (:root); var(--dcf-alias-border-strong) (harness scope)` | `var(--color-gray-300) (:root); var(--dcf-alias-border-strong) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--dcf-color-gray-4` | `var(--color-gray-400) (:root); var(--dcf-alias-text-tertiary) (harness scope)` | `var(--color-gray-400) (:root); var(--dcf-alias-text-tertiary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dcf-color-gray-5` | `var(--color-gray-500) (:root); var(--dcf-alias-text-tertiary) (harness scope)` | `var(--color-gray-500) (:root); var(--dcf-alias-text-tertiary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-gray-6` | `var(--color-gray-600) (:root); var(--dcf-alias-text-secondary) (harness scope)` | `var(--color-gray-600) (:root); var(--dcf-alias-text-secondary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-gray-7` | `var(--color-gray-700) (:root); var(--dcf-alias-text-secondary) (harness scope)` | `var(--color-gray-700) (:root); var(--dcf-alias-text-secondary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/_genui-palette.scss` |
| `--dcf-color-gray-8` | `var(--color-gray-800) (:root); var(--dcf-alias-text-primary) (harness scope)` | `var(--color-gray-800) (:root); var(--dcf-alias-text-primary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/_genui-palette.scss` |
| `--dcf-color-gray-9` | `var(--color-gray-900) (:root); var(--dcf-alias-text-primary) (harness scope)` | `var(--color-gray-900) (:root); var(--dcf-alias-text-primary) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dcf-color-primary` | `#5b2ecc (:root); var(--dcf-alias-brand-accent) (harness scope)` | `#5b2ecc (:root); var(--dcf-alias-brand-accent) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-primary-contrast` | `var(--dcf-color-contrast-white) (:root); var(--dcf-alias-text-on-accent) (harness scope)` | `var(--dcf-color-contrast-white) (:root); var(--dcf-alias-text-on-accent) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-color-primary-tint` | `#f0eaff (:root); var(--dcf-alias-brand-accent) (harness scope)` | `#f0eaff (:root); var(--dcf-alias-brand-accent) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcf-color-success` | `#00bfa5 (:root); var(--dcf-alias-state-success) (harness scope)` | `#00bfa5 (:root); var(--dcf-alias-state-success) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-color-tertiary` | `#0891b2 (:root); var(--dcf-alias-brand-accent) (harness scope)` | `#0891b2 (:root); var(--dcf-alias-brand-accent) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcf-color-text` | `var(--dcf-alias-text-primary)` | `var(--dcf-alias-text-primary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-color-warning` | `#ffa420 (:root); var(--dcf-alias-state-warning) (harness scope)` | `#ffa420 (:root); var(--dcf-alias-state-warning) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dcf-content-background` | `transparent (:root); var(--dcf-alias-surface-layer-1) (harness scope)` | `transparent (:root); var(--dcf-alias-surface-layer-1) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/frontend/src/global.scss` |
| `--dcf-margin-small` | `0.75rem (:root); var(--dcf-alias-space-2) (harness scope)` | `0.75rem (:root); var(--dcf-alias-space-2) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-padding` | `1rem (:root); var(--dcf-alias-space-4) (harness scope)` | `1rem (:root); var(--dcf-alias-space-4) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-padding-small` | `0.75rem (:root); var(--dcf-alias-space-3) (harness scope)` | `0.75rem (:root); var(--dcf-alias-space-3) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-padding-xsmall` | `0.5rem (:root); var(--dcf-alias-space-2) (harness scope)` | `0.5rem (:root); var(--dcf-alias-space-2) (harness scope)` | src/assets/theme/variables.scss; src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dcf-z-overlay` | `1000` | `1000` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--ds-plugin-accent` | `var(--dcf-alias-brand-accent)` | `var(--dcf-alias-brand-accent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--ds-plugin-border` | `var(--dcf-alias-border-default)` | `var(--dcf-alias-border-default)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--ds-plugin-surface` | `var(--dcf-alias-surface-canvas)` | `var(--dcf-alias-surface-canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--ds-plugin-surface-elevated` | `var(--dcf-alias-surface-elevated)` | `var(--dcf-alias-surface-elevated)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--ds-plugin-text` | `var(--dcf-alias-text-primary)` | `var(--dcf-alias-text-primary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-accent` | `var(--dcf-alias-brand-accent)` | `var(--dcf-alias-brand-accent)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-border` | `var(--dcf-alias-border-default)` | `var(--dcf-alias-border-default)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-surface-canvas` | `var(--dcf-alias-surface-canvas)` | `var(--dcf-alias-surface-canvas)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-surface-elevated` | `var(--dcf-alias-surface-elevated)` | `var(--dcf-alias-surface-elevated)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-text-primary` | `var(--dcf-alias-text-primary)` | `var(--dcf-alias-text-primary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsh-text-secondary` | `var(--dcf-alias-text-secondary)` | `var(--dcf-alias-text-secondary)` | src/harness-ui/theme/_tokens.scss | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-sidebar-rail-width` | `56px` | `56px` | src/agent/components/dsw-sidebar/dsw-sidebar.component.scss | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss` |
| `--dsw-sidebar-width` | `260px` | `260px` | src/agent/components/dsw-sidebar/dsw-sidebar.component.scss | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss` |

## Unresolved

Variables referenced in our sources or in for-angular token chains with no definition in the for-angular layer (host design-system tokens, fallbacks, or contract names never declared).

| variable | referenced in |
|---|---|
| `--dcf-alias-danger-border` | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-danger-soft` | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-danger-text` | `src/ui/harness/runners/harness-runners.page.ts` |
| `--dcf-alias-state-accent` | `src/ui/harness/evals/harness-evals.page.ts` |
| `--dcf-alias-state-focus` | `src/ui/harness/usage/harness-cost-attribution.page.ts` |
| `--dcf-alias-success-border` | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-success-soft` | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-surface-muted` | `src/ui/harness/studio/harness-agentic-run.page.ts` |
| `--dcf-alias-surface-sunken` | `src/ui/harness/providers/harness-providers.page.ts` |
| `--dcf-alias-warning-border` | `src/ui/harness/runners/harness-runners.page.ts` |
| `--dcf-alias-warning-soft` | `src/ui/harness/runners/harness-runners.page.ts` |
| `--dcf-alias-warning-text` | `src/ui/harness/runners/harness-runners.page.ts` |
| `--dcfh-alias-chart-1` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-chart-2` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-chart-3` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-chart-4` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-chart-5` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-chart-6` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dcfh-alias-state-error-primary` | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcfh-alias-state-success-primary` | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcfh-alias-state-warn-primary` | `src/ui/gen-ui/components/genui-diagram/genui-diagram.component.ts` |
| `--dcfh-static-amber-400` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-blue-450` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-blue-600` | `src/ui/harness/studio/harness-agent-hierarchy.page.ts` |
| `--dcfh-static-green-400` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-harness-300` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-harness-400` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-harness-450` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-neutral-bluish-400` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--dcfh-static-red-400` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.ts` |
| `--decaf-font-mono` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--ds-ease-in-out` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--ds-transition-duration-slow` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsl-g-accent` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-border` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-border-strong` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-border-surface` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-chart-1` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-chart-2` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-chart-3` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-chart-4` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-chart-5` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-chart-6` | `src/ui/gen-ui/components/genui-plot/genui-plot.component.ts` |
| `--dsl-g-device-switch-active` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dsl-g-device-switch-active-ink` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dsl-g-dur-fast` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-ease-out` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-focus-ring` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dsl-g-font-data` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-font-h3` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-font-meta` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-font-title` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-gap-md` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-gap-sm` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-gap-xs` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-hover` | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--dsl-g-link` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dsl-g-muted` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-on-accent` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-radius-md` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-radius-pill` | `src/ui/gen-ui/components/genui-gantt/genui-gantt.component.scss` |
| `--dsl-g-radius-sm` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-radius-surface` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-surface` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-surface-alt` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-text` | `src/ui/gen-ui/components/genui-node/genui-node.component.scss` |
| `--dsl-g-tint` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsl-g-warning` | `src/ui/gen-ui/components/genui-map/genui-map.component.scss` |
| `--dsw-alias-accent` | `src/ui/gen-ui/components/genui-block/genui-block.component.scss` |
| `--dsw-alias-bg-base` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsw-alias-bg-layer-1` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-bg-layer-2` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsw-alias-bg-layer-3` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-bg-mask-1` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsw-alias-bg-module-platform` | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss` |
| `--dsw-alias-bg-overlay` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-border` | `src/ui/gen-ui/components/genui-block/genui-block.component.scss` |
| `--dsw-alias-border-l1` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-border-l2` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-border-l3` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-border-l4` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-border-selected` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-brand-primary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-brand-primary-new-colorprimary-new-color` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-button-elevated-fill` | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss` |
| `--dsw-alias-button-floating-hover` | `src/ui/agent/components/dsw-sidebar/dsw-sidebar.component.scss` |
| `--dsw-alias-button-primary-hover` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-chart-messages` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-chart-system` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-chart-tools` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-code-diff-added` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-code-diff-deleted` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-interactive-bg-active` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-interactive-bg-hover` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-interactive-bg-hover-danger` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-label-dimmed` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-label-on-color` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-label-primary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-label-primary-foreground` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-label-primary-inverted` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-label-secondary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-label-tertiary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-markdown-code-block` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-markdown-inline-code` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-muted` | `src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.scss` |
| `--dsw-alias-settings-card-fill` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsw-alias-settings-card-stroke` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsw-alias-state-business-primary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-state-business-tertiary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-state-error-primary` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-alias-state-error-secondary` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-state-idle-primary` | `src/ui/agent/components/dsw-session-header/dsw-session-header.component.scss` |
| `--dsw-alias-state-info-primary` | `src/ui/gen-ui/components/genui-social-post/genui-social-post.component.scss` |
| `--dsw-alias-state-success-primary` | `src/ui/agent/components/dsw-session-header/dsw-session-header.component.scss` |
| `--dsw-alias-state-success-tertiary` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-state-warn-primary` | `src/ui/gen-ui/components/genui-schedule/genui-schedule.component.scss` |
| `--dsw-alias-state-warn-tertiary` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-alias-surface` | `src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.scss` |
| `--dsw-alias-surface-alt` | `src/ui/gen-ui/components/genui-action-provenance/genui-action-provenance.component.scss` |
| `--dsw-alias-text` | `src/ui/gen-ui/components/genui-block/genui-block.component.scss` |
| `--dsw-elevation-panel` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsw-elevation-soft` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-elevation-stroke-color` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-focus-ring-color` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-focus-ring-width` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-radius-lg` | `src/ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.scss` |
| `--dsw-radius-md` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-radius-panel` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-radius-sm` | `src/ui/agent/components/dsw-composer-shell/dsw-composer-shell.component.scss` |
| `--dsw-specific-sidebar-fill` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-static-font-mono` | `src/ui/harness/theme/_tokens.scss` |
| `--dsw-static-font-text` | `src/ui/harness/theme/_tokens.scss` |
