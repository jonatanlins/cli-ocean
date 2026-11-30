import { createPRNG } from './prng.mjs';

// 16 2D unit-circle gradients & 12 3D edge gradients for fast gradient noise
const GRAD2_X = new Float32Array(16);
const GRAD2_Y = new Float32Array(16);
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  GRAD2_X[i] = Math.cos(a);
  GRAD2_Y[i] = Math.sin(a);
}

const GRAD3_X = new Int8Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, -1, 0, 0]);
const GRAD3_Y = new Int8Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, 1, -1, 1]);
const GRAD3_Z = new Int8Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 0, 1, -1]);

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Seedable zero-allocation 2D/3D gradient noise and underwater caustic generator.
 */
export function createNoise(seed) {
  const rng = createPRNG(seed ^ 0x517cc1b7);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) {
    perm[i] = base[i & 255];
  }

  const p0 = rng.range(0, 6.283);
  const p1 = rng.range(0, 6.283);

  function noise2D(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const X = xi & 255;
    const Y = yi & 255;

    const u = fade(xf);
    const v = fade(yf);

    const aa = perm[perm[X] + Y] & 15;
    const ab = perm[perm[X] + Y + 1] & 15;
    const ba = perm[perm[X + 1] + Y] & 15;
    const bb = perm[perm[X + 1] + Y + 1] & 15;

    const g00 = GRAD2_X[aa] * xf + GRAD2_Y[aa] * yf;
    const g10 = GRAD2_X[ba] * (xf - 1) + GRAD2_Y[ba] * yf;
    const g01 = GRAD2_X[ab] * xf + GRAD2_Y[ab] * (yf - 1);
    const g11 = GRAD2_X[bb] * (xf - 1) + GRAD2_Y[bb] * (yf - 1);

    const nx0 = lerp(g00, g10, u);
    const nx1 = lerp(g01, g11, u);
    return lerp(nx0, nx1, v) * 1.414;
  }

  function noise3D(x, y, z) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;

    const X = xi & 255;
    const Y = yi & 255;
    const Z = zi & 255;

    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);

    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;

    const h000 = perm[AA] & 15;
    const h100 = perm[BA] & 15;
    const h010 = perm[AB] & 15;
    const h110 = perm[BB] & 15;
    const h001 = perm[AA + 1] & 15;
    const h101 = perm[BA + 1] & 15;
    const h011 = perm[AB + 1] & 15;
    const h111 = perm[BB + 1] & 15;

    const d000 = GRAD3_X[h000] * xf + GRAD3_Y[h000] * yf + GRAD3_Z[h000] * zf;
    const d100 = GRAD3_X[h100] * (xf - 1) + GRAD3_Y[h100] * yf + GRAD3_Z[h100] * zf;
    const d010 = GRAD3_X[h010] * xf + GRAD3_Y[h010] * (yf - 1) + GRAD3_Z[h010] * zf;
    const d110 = GRAD3_X[h110] * (xf - 1) + GRAD3_Y[h110] * (yf - 1) + GRAD3_Z[h110] * zf;
    const d001 = GRAD3_X[h001] * xf + GRAD3_Y[h001] * yf + GRAD3_Z[h001] * (zf - 1);
    const d101 = GRAD3_X[h101] * (xf - 1) + GRAD3_Y[h101] * yf + GRAD3_Z[h101] * (zf - 1);
    const d011 = GRAD3_X[h011] * xf + GRAD3_Y[h011] * (yf - 1) + GRAD3_Z[h011] * (zf - 1);
    const d111 = GRAD3_X[h111] * (xf - 1) + GRAD3_Y[h111] * (yf - 1) + GRAD3_Z[h111] * (zf - 1);

    const x00 = lerp(d000, d100, u);
    const x10 = lerp(d010, d110, u);
    const x01 = lerp(d001, d101, u);
    const x11 = lerp(d011, d111, u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  }

  function fbm2D(x, y, octaves = 4) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise2D(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  function ridged2D(x, y, octaves = 4) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(noise2D(x * freq, y * freq));
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  }

  /**
   * Fast analytical dual-wave interference producing sharp dancing caustic filaments in [0..1].
   */
  function caustic2D(x, z, t) {
    const sx = x * 1.15 + Math.sin(z * 0.42 + t * 0.85 + p0) * 0.65;
    const sz = z * 1.15 + Math.cos(x * 0.39 - t * 0.78 + p1) * 0.65;

    const w1 = Math.sin(sx * 1.7 + sz * 1.3 + t * 1.65);
    const w2 = Math.sin(sx * -1.4 + sz * 1.9 - t * 1.35 + p0);
    const w3 = Math.sin((sx + sz) * 2.15 + Math.cos(sx - sz + t) * 1.1 - t * 1.1);

    // Crest focusing: peaks align into bright web-like ribbons
    const c = (w1 * 0.42 + w2 * 0.36 + w3 * 0.22) * 0.5 + 0.5;
    const sharp = c * c;
    return sharp * Math.sqrt(sharp); // ~c^3
  }

  return {
    noise2D,
    noise3D,
    fbm2D,
    ridged2D,
    caustic2D,
  };
}
