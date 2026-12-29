# settings

`<ngx-decaf-harness-remote-settings>` (`DcfHarnessRemoteSettingsComponent`): the Settings card of remote control, one row
for each field: access (the option is short, "Full access" or "Limited access", and its explanation is the help of the
row), way, tunnel (the option is short, "Temporary address" or "My domain", and its explanation is the help of the row)
and domain (Cloudflare only; no domain for the temporary address), port, open again when the server starts (not for the
temporary address) and terminal on devices (limited access only). Each change is saved at once; domain and port when
the field is left or on Enter. A change of way, tunnel or domain while remote control is on or starting asks first
("Remote control is on. Changing this closes it and puts every device out."); one question is open at a time, the field
shows the new value while it is asked, and Cancel puts the old value back and sends nothing. A refused save shows under
its row. The switches show the server value after every attempt.
