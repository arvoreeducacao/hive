const DEEPEST = 16;

function head(kind, size) {
  const lead = kind << 5;
  if (size < 24) return Buffer.from([lead | size]);
  if (size < 0x100) return Buffer.from([lead | 24, size]);
  if (size < 0x10000) { const out = Buffer.alloc(3); out[0] = lead | 25; out.writeUInt16BE(size, 1); return out; }
  if (size < 0x100000000) { const out = Buffer.alloc(5); out[0] = lead | 26; out.writeUInt32BE(size, 1); return out; }
  const out = Buffer.alloc(9);
  out[0] = lead | 27;
  out.writeBigUInt64BE(BigInt(size), 1);
  return out;
}

const shorterFirst = (one, two) => one[0].length - two[0].length || Buffer.compare(one[0], two[0]);

function encode(value) {
  if (value === null) return Buffer.from([0xf6]);
  if (value === false) return Buffer.from([0xf4]);
  if (value === true) return Buffer.from([0xf5]);
  if (Number.isSafeInteger(value)) return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") { const text = Buffer.from(value, "utf8"); return Buffer.concat([head(3, text.length), text]); }
  if (value instanceof Uint8Array) return Buffer.concat([head(2, value.length), value]);
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length)].concat(value.map(encode)));
  if (value && typeof value === "object") {
    const pairs = (value instanceof Map ? [...value] : Object.entries(value)).filter(([, held]) => held !== undefined).map(([key, held]) => [encode(key), encode(held)]);
    return Buffer.concat([head(5, pairs.length)].concat(pairs.sort(shorterFirst).flat()));
  }
  throw new TypeError("that value has no place in a passkey message");
}

function reader(bytes) {
  let at = 0;
  const take = (size) => {
    if (at + size > bytes.length) throw new RangeError("the message ends too soon");
    at += size;
    return bytes.subarray(at - size, at);
  };
  const sizeOf = (small) => {
    if (small < 24) return small;
    if (small === 24) return take(1)[0];
    if (small === 25) return take(2).readUInt16BE(0);
    if (small === 26) return take(4).readUInt32BE(0);
    if (small === 27) {
      const big = Number(take(8).readBigUInt64BE(0));
      if (Number.isSafeInteger(big)) return big;
    }
    throw new RangeError("the message has a size nobody can read");
  };
  const next = (depth) => {
    if (depth > DEEPEST) throw new RangeError("the message is nested too deep");
    const lead = take(1)[0];
    const kind = lead >> 5;
    const small = lead & 31;
    if (kind === 7) {
      if (small === 20 || small === 21) return small === 21;
      if (small === 22 || small === 23) return null;
      throw new TypeError("the message has a value nobody can read");
    }
    const size = sizeOf(small);
    if (kind === 0) return size;
    if (kind === 1) return -1 - size;
    if (kind === 2) return Buffer.from(take(size));
    if (kind === 3) return take(size).toString("utf8");
    if (kind === 6) return next(depth + 1);
    if (size > bytes.length) throw new RangeError("the message ends too soon");
    if (kind === 4) return Array.from({ length: size }, () => next(depth + 1));
    const map = new Map();
    for (let i = 0; i < size; i++) map.set(next(depth + 1), next(depth + 1));
    return map;
  };
  return { next: () => next(0), at: () => at };
}

function decodeFirst(bytes) {
  const read = reader(Buffer.from(bytes));
  return { value: read.next(), size: read.at() };
}

function decode(bytes) {
  const { value, size } = decodeFirst(bytes);
  if (size !== bytes.length) throw new RangeError("the message has bytes left over");
  return value;
}

module.exports = { decode, decodeFirst, encode };
