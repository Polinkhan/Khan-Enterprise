// UUIDv7: time-ordered IDs generated on the device, so rows created offline on
// different phones never collide and sort by creation time when synced.

export function uuidv7(randomBytes: (n: number) => Uint8Array, now: number = Date.now()): string {
  const b = randomBytes(16);
  const ts = BigInt(now);
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70; // version 7
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Device-prefixed document number, e.g. A-000123. Unique across phones even when offline. */
export function docNumber(devicePrefix: string, seq: number): string {
  return `${devicePrefix}-${String(seq).padStart(6, '0')}`;
}
