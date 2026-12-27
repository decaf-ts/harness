# Probe: pieces over the one entry, 2026-12-26

Throwaway code outside the repository, no file of it changed. The real server and the real `ConnectionAdapter`, on one computer and in one Node process, with the
change of door 2 applied in memory: a source gives data to `changed`, and waits for the promise it returns. Read the times as orders of size, not as a benchmark.

| Measured | SSE | WebSocket |
| --- | --- | --- |
| 500 pieces of text, one each 5 ms, 296 bytes each | all, in order; half within 0.25 ms, 99% within 0.6 ms | all, in order; 0.17 ms, 0.4 ms |
| 5,000 pieces at once | all, in order, 0.4 s | all, in order, 0.3 s |
| 130 kB at a time, source not waiting | client dropped, pieces lost | client dropped, pieces lost |
| 64 kB x 320 and 130 kB x 100, source waiting | client dropped, pieces lost: the promise says nothing | all, in order; 0.3 ms and 0.5 ms each |
| a notice while 130 kB pieces run, shared or own connection | no difference that matters here | no difference that matters here |

| Reading the log after a sequence (`GET /sessions/:id/history?after=`) | half within | 90% within |
| --- | --- | --- |
| 200 events | 2.2 ms | 2.5 ms |
| 2,000 events | 3.4 ms | 4.0 ms |

## What it says

- Decaf keeps the order for both types, with data as the fourth element of the message, which it already has.
- Over SSE, decaf gives the source no sign that the reader is behind; Nest drops the client after about 4 million characters wait. The loop of the probe gave the
  reader little time, so real use loses less; what does not change is that the source cannot know.
- Over WebSocket the callback of `send` is that sign. Without waiting, the limit of 1 MiB of `WebSocketUpdates` ends the socket, and with it everything that shares it.
  That is the harm of putting a heavy flow in the shared connection; on one computer the delay of the others is not visible.
- 130 kB as base64 text costs half a millisecond from end to end. What binary would save is a third of the bytes, which matters on a slow network only.
- A piece of text (`llm/stream`) is not in the stored log, so "read from this sequence on" cannot show text while it is written. Storing each piece would add a write for each,
  and a read of 2 to 4 ms for each page in place of a message of 0.2 ms.
