# entry-pin

`<ngx-decaf-harness-remote-entry-pin>` (`DcfHarnessRemoteEntryPinComponent`): the entry PIN controls of Settings, Remote control.

Shows whether the entry PIN is on or off, turns it on with a new 10-digit entry PIN (an earlier 8-digit PIN counts as off) and turns it off. A new entry PIN is
shown once in the answer, with "I wrote it down"; it is kept only in a local signal and never in storage. The text always
says entry PIN, never only PIN, because the panel has its own confirmation PIN dialog. It runs its requests through the
panel's `run(...)`.
