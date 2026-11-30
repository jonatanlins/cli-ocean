import crypto from 'node:crypto';

/**
 * Normalizes a numeric, string, or undefined input into an unsigned 32-bit seed.
 * Uses FNV-1a hashing for strings and cryptographic randomness when omitted.
 */
export function hashSeed(input) {
  if (input === undefined || input === null || input === '') {
    return crypto.randomBytes(4).readUInt32LE(0) || 0x9e3779b9;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    const n = (Math.floor(input) >>> 0);
    return n === 0 ? 0x9e3779b9 : n;
  }
  const str = String(input);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h >>>= 0;
  return h === 0 ? 0x9e3779b9 : h;
}

function splitmix32(a) {
  let state = a >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
    t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
    return (t ^ (t >>> 16)) >>> 0;
  };
}

function rotl(x, k) {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

/**
 * Creates a deterministic xoshiro128** pseudo-random number generator.
 */
export function createPRNG(seedInput) {
  const seed = hashSeed(seedInput);
  const sm = splitmix32(seed);
  let s0 = sm() || 1;
  let s1 = sm() || 2;
  let s2 = sm() || 3;
  let s3 = sm() || 4;

  function nextUint32() {
    const result = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0;
    const t = (s1 << 9) >>> 0;

    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;

    s2 ^= t;
    s3 = rotl(s3, 11);

    return result;
  }

  function next() {
    return nextUint32() / 4294967296;
  }

  function range(min, max) {
    return min + (max - min) * next();
  }

  function int(min, max) {
    return Math.floor(min + (max - min + 1) * next());
  }

  function chance(p) {
    return next() < p;
  }

  function pick(arr) {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(next() * arr.length)];
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function gaussian() {
    let u = 0;
    let v = 0;
    while (u === 0) u = next();
    while (v === 0) v = next();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function fork(salt) {
    const saltHash = typeof salt === 'number' ? (salt >>> 0) : hashSeed(salt);
    return createPRNG((seed ^ Math.imul(saltHash, 0x9e3779b1)) >>> 0);
  }

  return {
    seed,
    nextUint32,
    next,
    range,
    int,
    chance,
    pick,
    shuffle,
    gaussian,
    fork,
  };
}
