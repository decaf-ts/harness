# capture-bar

The row of a recording in the composer: cancel, bars that follow the voice and stop. A press on
the row outside the buttons stops too. Inputs: `level` (a function, 0 to 1). Outputs:
`cancelEvent`, `stopEvent`. When drawn it focuses stop only if the focus was left on nothing. Used by `mic-button`; it opens no microphone itself.
