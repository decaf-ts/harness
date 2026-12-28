# entry-pin

`<ngx-decaf-harness-remote-entry-pin>` (`DcfHarnessRemoteEntryPinComponent`): the Entry PIN card of Settings, Remote control.

A row with the switch; turning it on opens the PIN window of the kit (`ngx-decaf-harness-pin`, twice: new and again) and
only two equal PINs of 4 to 12 digits turn it on. While on, a "Change PIN" button at the right opens the same window. When
the entry PIN turned itself off after 10 wrong tries, an alert says so and turning it on again makes a new PIN. Cancel
puts the switch back to the server value, and a refusal of the server is shown inside the window. The text
always says entry PIN, never only PIN, because the page has its own confirmation PIN question. It runs its requests
through the input `run` of the page; the chosen PIN is never kept in a signal, storage or an answer.
