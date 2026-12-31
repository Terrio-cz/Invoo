/** RFC 9562 version 5: the same namespace and name always give the same UUID. */
export async function uuidV5(namespace: string, name: string): Promise<string> {
  const space = (namespace.replaceAll('-', '').match(/../g) ?? []).map((byte) => parseInt(byte, 16));
  const input = new Uint8Array([...space, ...new TextEncoder().encode(name)]);
  const hash = new DataView(await crypto.subtle.digest('SHA-1', input));
  hash.setUint8(6, (hash.getUint8(6) & 0x0f) | 0x50);
  hash.setUint8(8, (hash.getUint8(8) & 0x3f) | 0x80);
  const hex = Array.from({ length: 16 }, (_, i) => hash.getUint8(i).toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
