export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export const mix = lerp;

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function dot3(ax, ay, az, bx, by, bz) {
  return ax * bx + ay * by + az * bz;
}

export function cross3(ax, ay, az, bx, by, bz, out) {
  out.x = ay * bz - az * by;
  out.y = az * bx - ax * bz;
  out.z = ax * by - ay * bx;
  return out;
}

export function normalize3(x, y, z, out) {
  const lenSq = x * x + y * y + z * z;
  if (lenSq < 1e-12) {
    out.x = 0;
    out.y = 0;
    out.z = 1;
    return out;
  }
  const inv = 1 / Math.sqrt(lenSq);
  out.x = x * inv;
  out.y = y * inv;
  out.z = z * inv;
  return out;
}

/**
 * Builds a left-handed orthonormal basis (R, U, F) with zero heap allocation.
 * F points forward (+Z in view space), R points right (+X), U points up (+Y).
 */
export function buildBasis(fx, fy, fz, roll, out) {
  const fLen = Math.hypot(fx, fy, fz);
  const fnx = fLen > 1e-8 ? fx / fLen : 0;
  const fny = fLen > 1e-8 ? fy / fLen : 0;
  const fnz = fLen > 1e-8 ? fz / fLen : 1;

  // R = normalize(cross(worldUp(0,1,0), F)) = (fnz, 0, -fnx)
  let rx = fnz;
  let ry = 0;
  let rz = -fnx;
  let rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-5) {
    // Fallback when looking straight up or down
    rx = 1;
    ry = 0;
    rz = 0;
    rLen = 1;
  }
  rx /= rLen;
  rz /= rLen;

  // U = cross(F, R)
  let ux = fny * rz - fnz * ry;
  let uy = fnz * rx - fnx * rz;
  let uz = fnx * ry - fny * rx;

  if (roll !== 0) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const nrx = rx * c + ux * s;
    const nry = ry * c + uy * s;
    const nrz = rz * c + uz * s;

    const nux = ux * c - rx * s;
    const nuy = uy * c - ry * s;
    const nuz = uz * c - rz * s;

    rx = nrx;
    ry = nry;
    rz = nrz;
    ux = nux;
    uy = nuy;
    uz = nuz;
  }

  out.rx = rx;
  out.ry = ry;
  out.rz = rz;
  out.ux = ux;
  out.uy = uy;
  out.uz = uz;
  out.fx = fnx;
  out.fy = fny;
  out.fz = fnz;
  return out;
}
