# TICKET: Remote panel switches stay moved after a refused save

- Date: 27-12-2026
- Author: claude-code/claude-sonnet-5-6

## Problem

In `plugins/remote/src/ui/components/panel/panel.component.ts`, `toggleSetting` writes the new position of
"restore" and "terminal" into the form before the save. When the save fails, or the person cancels the PIN
question, the switch keeps the new position although nothing was saved.

## Expected

After every attempt the switch shows what the server keeps.

## Suggested fix

Same means as the line of the session info box (`components/line`): bind the switch to a `linkedSignal` of the
saved value and the busy state, or read the settings again when the attempt ends. Cover it with a click on the
real control.

## Not done here

The panel files had changes of another session in the working tree.
