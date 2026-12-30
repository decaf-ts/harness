/** A WAV file of 16 kHz mono PCM16 around the samples. */
export function toWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16_000, 24);
  header.writeUInt32LE(32_000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * How long an engine may take: two times the length of the audio it was given, and never less
 * than `minimum` (120 s). Whole milliseconds, as `AbortSignal.timeout` takes no fraction.
 * @param {Buffer} pcm - 16 kHz mono PCM16LE.
 * @param {number} [minimum] - least time, in milliseconds.
 * @return {number} milliseconds.
 */
export function engineTimeoutMs(pcm: Buffer, minimum = 120_000): number {
  // 32 bytes are one millisecond of 16 kHz mono PCM16.
  return Math.max(minimum, Math.ceil((pcm.length / 32) * 2));
}
