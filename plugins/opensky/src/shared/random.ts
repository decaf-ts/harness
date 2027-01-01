function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(Math.max(0, Math.trunc(length)));
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
    cryptoRef.getRandomValues(bytes);
    return bytes;
  }
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function randomHex(length: number): string {
  let value = "";
  for (const byte of randomBytes(length)) {
    value += byte.toString(16).padStart(2, "0");
  }
  return value;
}

export function randomInteger(min: number, maxExclusive: number): number {
  const minInt = Math.ceil(min);
  const maxInt = Math.floor(maxExclusive);
  const span = maxInt - minInt;
  if (span <= 0) return minInt;
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
    const limit = Math.floor(0x100000000 / span) * span;
    const value = new Uint32Array(1);
    let sample: number;
    do {
      cryptoRef.getRandomValues(value);
      sample = value[0];
    } while (sample >= limit);
    return minInt + (sample % span);
  }
  return minInt + Math.floor(Math.random() * span);
}
