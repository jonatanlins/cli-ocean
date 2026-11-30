import { clamp } from './math3d.mjs';

/**
 * Converts HSL ([0..1], [0..1], [0..1]) into linear/display RGB [0..1] without allocations.
 */
export function hslToRgb(h, s, l, out) {
  h = ((h % 1) + 1) % 1;
  if (s <= 0) {
    out.r = l;
    out.g = l;
    out.b = l;
    return out;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  out.r = hue2rgb(p, q, h + 1 / 3);
  out.g = hue2rgb(p, q, h);
  out.b = hue2rgb(p, q, h - 1 / 3);
  return out;
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/**
 * Applies physical per-channel Beer-Lambert water absorption + in-scattered water fog.
 * Red attenuates fastest, green second, blue travels farthest.
 */
export function applyBeerLambert(r, g, b, dist, absorbR, absorbG, absorbB, fogR, fogG, fogB, out) {
  const d = dist < 0 ? 0 : dist;
  const tR = Math.exp(-d * absorbR);
  const tG = Math.exp(-d * absorbG);
  const tB = Math.exp(-d * absorbB);

  out.r = r * tR + fogR * (1 - tR);
  out.g = g * tG + fogG * (1 - tG);
  out.b = b * tB + fogB * (1 - tB);
  return out;
}

/**
 * Soft Reinhard/filmic tone-mapping preserving saturation on bioluminescence and speculars.
 */
export function toneMap(v) {
  if (v <= 0) return 0;
  const mapped = (v * (1 + v * 0.18)) / (1 + v * 0.52);
  return clamp(mapped, 0, 1);
}

export function toByte(v) {
  const m = toneMap(v);
  const b = Math.round(m * 255);
  return b < 0 ? 0 : b > 255 ? 255 : b;
}
