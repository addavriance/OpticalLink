const MAX_BYTES = 100 * 1024 * 1024;

function indices(n, seed) {
  if (seed < n) return [seed];
  let x = seed || 1;
  function rnd() {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  }
  const degree = Math.min(n, [2, 3, 4, 8, 16][rnd() % 5]);
  const result = new Set();
  while (result.size < degree) result.add(rnd() % n);
  return result;
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (~crc) >>> 0;
}

function xor(target, source) {
  for (let i = 0; i < target.length; i++) target[i] ^= source[i];
}

async function inflateBounded(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new Blob(chunks);
      length += value.length;
      if (length > MAX_BYTES) {
        await reader.cancel();
        throw new Error('Decoded file exceeds 100 MiB');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export class PacketReceiver {
  session = null;
  get rank() { return this.session?.rank ?? 0; }
  get total() { return this.session?.total ?? 0; }
  get size() { return this.session?.size ?? 0; }
  get complete() { return this.total > 0 && this.rank === this.total; }

  push(bytes) {
    if (!(bytes instanceof Uint8Array) || this.complete || bytes.length < 156 || bytes.length > 1528) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0) !== 0x4f4c3031 || crc32(bytes.subarray(0, -4)) !== view.getUint32(bytes.length - 4)) return;
    const id = bytes.subarray(4, 12).join(',');
    const len = view.getUint32(12), size = view.getUint16(16);
    const group = view.getUint16(18), seed = view.getUint32(20);
    if (size < 128 || size > 1500 || len < 36 || len > MAX_BYTES || bytes.length !== 28 + size) return;
    const total = Math.ceil(len / size), count = Math.min(64, total - group * 64);
    if (count <= 0) return;
    this.session ??= { id, len, size, total, groups: new Map(), rank: 0 };
    const s = this.session;
    if (s.id !== id || s.len !== len || s.size !== size) return;

    if (!s.groups.has(group)) s.groups.set(group, new Map());
    const rows = s.groups.get(group);
    if (rows.size === count) return;
    let mask = 0n;
    for (const i of indices(count, seed)) mask |= 1n << BigInt(i);
    const data = bytes.slice(24, -4);
    for (let i = 0; i < count; i++) {
      if (!(mask & (1n << BigInt(i)))) continue;
      const row = rows.get(i);
      if (row) {
        mask ^= row.mask;
        xor(data, row.data);
      } else {
        rows.set(i, { mask, data });
        s.rank++;
        break;
      }
    }
  }

  async file() {
    if (!this.complete) throw new Error('Not enough packets');
    const { len, size, groups } = this.session;
    const out = new Uint8Array(len);
    for (const [group, rows] of groups) {
      // Keep original equations intact so file() does not mutate receiver state.
      const solved = [];
      for (let i = rows.size - 1; i >= 0; i--) {
        const row = rows.get(i);
        const data = row.data.slice();
        for (let j = i + 1; j < rows.size; j++) {
          if (row.mask & (1n << BigInt(j))) xor(data, solved[j]);
        }
        solved[i] = data;
        const offset = (group * 64 + i) * size;
        out.set(data.subarray(0, Math.min(size, len - offset)), offset);
      }
    }
    const nameLength = new DataView(out.buffer).getUint16(0);
    const flag = out[2], hashStart = 3 + nameLength, bodyStart = hashStart + 32;
    if (!nameLength || bodyStart > len || flag > 1) throw new Error('Invalid file header');
    let name = new TextDecoder('utf-8', { fatal: true }).decode(out.subarray(3, hashStart));
    name = name.replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
    if (!name || name === '.' || name === '..') name = 'received-file';
    const hash = out.subarray(hashStart, bodyStart);
    const body = out.subarray(bodyStart);
    const blob = flag === 1 ? await inflateBounded(body) : new Blob([body]);
    const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    if (!actual.every((byte, i) => byte === hash[i])) throw new Error('SHA-256 mismatch');
    return { name, blob };
  }
}
