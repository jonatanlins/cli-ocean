/**
 * Parametric 3D anatomy sculpting toolkit with zero-allocation normal recomputation.
 * All builders output outward-wound triangles: cross(v1 - v0, v2 - v0) faces outward.
 */

export function recomputeNormals(mesh) {
  const { pos, norm, indices, vertCount, triCount } = mesh;
  norm.fill(0);

  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const i0 = indices[t3] * 3;
    const i1 = indices[t3 + 1] * 3;
    const i2 = indices[t3 + 2] * 3;

    const e1x = pos[i1] - pos[i0];
    const e1y = pos[i1 + 1] - pos[i0 + 1];
    const e1z = pos[i1 + 2] - pos[i0 + 2];

    const e2x = pos[i2] - pos[i0];
    const e2y = pos[i2 + 1] - pos[i0 + 1];
    const e2z = pos[i2 + 2] - pos[i0 + 2];

    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    norm[i0] += nx; norm[i0 + 1] += ny; norm[i0 + 2] += nz;
    norm[i1] += nx; norm[i1 + 1] += ny; norm[i1 + 2] += nz;
    norm[i2] += nx; norm[i2 + 1] += ny; norm[i2 + 2] += nz;
  }

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const nx = norm[i3];
    const ny = norm[i3 + 1];
    const nz = norm[i3 + 2];
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len > 1e-8) {
      const inv = 1 / len;
      norm[i3] = nx * inv;
      norm[i3 + 1] = ny * inv;
      norm[i3 + 2] = nz * inv;
    } else {
      norm[i3] = 0;
      norm[i3 + 1] = 1;
      norm[i3 + 2] = 0;
    }
  }
  return mesh;
}

function finalizePart(positions, uvs, indices, partIds, partId) {
  const vertCount = positions.length / 3;
  const posArr = new Float32Array(positions);
  const basePos = new Float32Array(positions);
  const normArr = new Float32Array(positions.length);
  const baseNorm = new Float32Array(positions.length);
  const uvArr = new Float32Array(uvs);
  const idxArr = new Uint16Array(indices);
  const partArr = new Uint8Array(vertCount);
  partArr.fill(partId);

  let maxR2 = 0;
  for (let i = 0; i < vertCount; i++) {
    const x = posArr[i * 3];
    const y = posArr[i * 3 + 1];
    const z = posArr[i * 3 + 2];
    const r2 = x * x + y * y + z * z;
    if (r2 > maxR2) maxR2 = r2;
  }

  const mesh = {
    basePos,
    pos: posArr,
    baseNorm,
    norm: normArr,
    uvs: uvArr,
    indices: idxArr,
    partIds: partArr,
    vertCount,
    triCount: idxArr.length / 3,
    boundRadius: Math.sqrt(maxR2) + 0.35,
  };

  recomputeNormals(mesh);
  mesh.baseNorm.set(mesh.norm);
  return mesh;
}

/**
 * Lofts cross-sectional stations ordered from tail (-Z) to nose (+Z).
 * Each station: { z, rx, ry, yOffset = 0, xOffset = 0, dorsalPinch = 0, flatBottom = 0 }.
 */
export function buildLoftedBody(stations, radialSegs = 16, partId = 0) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const numStations = stations.length;
  const ringStride = radialSegs + 1;

  for (let i = 0; i < numStations; i++) {
    const st = stations[i];
    const u = numStations > 1 ? i / (numStations - 1) : 0;
    const yOff = st.yOffset || 0;
    const xOff = st.xOffset || 0;
    const pinch = st.dorsalPinch || 0;
    const flatBot = st.flatBottom || 0;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Optional hydrodynamic dorsal keel & flattened ventral belly
      let rx = st.rx;
      if (pinch !== 0 && cosT > 0) {
        rx *= 1 - pinch * cosT * cosT;
      }
      let y = cosT * st.ry;
      if (flatBot > 0 && cosT < 0) {
        y *= 1 - flatBot * (-cosT) * 0.45;
      }

      positions.push(xOff + sinT * rx, yOff + y, st.z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < numStations - 1; i++) {
    const st0 = stations[i];
    const st1 = stations[i + 1];
    const degenerate0 = st0.rx < 1e-4 && st0.ry < 1e-4;
    const degenerate1 = st1.rx < 1e-4 && st1.ry < 1e-4;

    for (let j = 0; j < radialSegs; j++) {
      const v00 = i * ringStride + j;
      const v10 = (i + 1) * ringStride + j;
      const v01 = v00 + 1;
      const v11 = v10 + 1;

      if (!degenerate1) {
        indices.push(v00, v10, v01);
      }
      if (!degenerate0) {
        indices.push(v10, v11, v01);
      }
    }
  }

  return finalizePart(positions, uvs, indices, null, partId);
}

/**
 * Builds a sculpted 3D cambered fin/wing grid extruded into upper and lower airfoil faces.
 * shapeFn(spanU [0..1], chordV [0..1]) -> { x, y, z, thickness }.
 */
export function buildAirfoilFin(spanSegs, chordSegs, shapeFn, partId = 1, mirror = false) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const cols = chordSegs + 1;
  const rows = spanSegs + 1;

  // Build top and bottom skins
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let s = 0; s <= spanSegs; s++) {
      const su = s / spanSegs;
      for (let c = 0; c <= chordSegs; c++) {
        const cv = c / chordSegs;
        const p = shapeFn(su, cv);
        const halfT = (p.thickness || 0.04) * 0.5;
        const nx = p.nx || 0;
        const ny = p.ny !== undefined ? p.ny : 1;
        const nz = p.nz || 0;
        const px = mirror ? -p.x : p.x;
        const pnx = mirror ? -nx : nx;
        positions.push(
          px + pnx * halfT * sign,
          p.y + ny * halfT * sign,
          p.z + nz * halfT * sign,
        );
        uvs.push(su, cv);
      }
    }
  }

  const skinVerts = rows * cols;
  for (let s = 0; s < spanSegs; s++) {
    for (let c = 0; c < chordSegs; c++) {
      const a = s * cols + c;
      const b = (s + 1) * cols + c;
      const d = a + 1;
      const e = b + 1;

      // Top face (mirrored swaps handedness so winding stays outward)
      if (!mirror) {
        indices.push(a, b, d);
        indices.push(b, e, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, e);
      }

      // Bottom face (reversed winding)
      const ba = skinVerts + a;
      const bb = skinVerts + b;
      const bd = skinVerts + d;
      const be = skinVerts + e;
      if (!mirror) {
        indices.push(ba, bd, bb);
        indices.push(bb, bd, be);
      } else {
        indices.push(ba, bb, bd);
        indices.push(bb, be, bd);
      }
    }
  }

  return finalizePart(positions, uvs, indices, null, partId);
}

/**
 * Builds a tapered 3D tube along spinePoints ([{x,y,z}, ...]) using parallel transport frames.
 */
export function buildTaperedTube(spinePoints, radii, radialSegs = 8, partId = 2) {
  const nPts = spinePoints.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = radialSegs + 1;

  // Initial tangent & perpendicular normal
  let tx = spinePoints[1].x - spinePoints[0].x;
  let ty = spinePoints[1].y - spinePoints[0].y;
  let tz = spinePoints[1].z - spinePoints[0].z;
  let tLen = Math.hypot(tx, ty, tz) || 1;
  tx /= tLen; ty /= tLen; tz /= tLen;

  let nx = Math.abs(ty) < 0.9 ? 0 : 1;
  let ny = Math.abs(ty) < 0.9 ? 1 : 0;
  let nz = 0;
  // Project N orthogonal to T
  const ndt = nx * tx + ny * ty + nz * tz;
  nx -= ndt * tx; ny -= ndt * ty; nz -= ndt * tz;
  let nLen = Math.hypot(nx, ny, nz) || 1;
  nx /= nLen; ny /= nLen; nz /= nLen;

  for (let i = 0; i < nPts; i++) {
    const p = spinePoints[i];
    const r = radii[i];
    const u = nPts > 1 ? i / (nPts - 1) : 0;

    if (i > 0) {
      const prev = spinePoints[Math.max(0, i - 1)];
      const next = spinePoints[Math.min(nPts - 1, i + 1)];
      tx = next.x - prev.x;
      ty = next.y - prev.y;
      tz = next.z - prev.z;
      tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      // Parallel transport N
      const dot = nx * tx + ny * ty + nz * tz;
      nx -= dot * tx; ny -= dot * ty; nz -= dot * tz;
      nLen = Math.hypot(nx, ny, nz);
      if (nLen < 1e-5) {
        nx = 0; ny = 1; nz = 0;
        const d2 = nx * tx + ny * ty + nz * tz;
        nx -= d2 * tx; ny -= d2 * ty; nz -= d2 * tz;
        nLen = Math.hypot(nx, ny, nz) || 1;
      }
      nx /= nLen; ny /= nLen; nz /= nLen;
    }

    // B = cross(N, T) so (v00, v10, v01) yields cross(T, B) = +N outward
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      positions.push(
        p.x + (nx * c + bx * s) * r,
        p.y + (ny * c + by * s) * r,
        p.z + (nz * c + bz * s) * r,
      );
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < nPts - 1; i++) {
    const deg1 = radii[i + 1] < 1e-4;
    const deg0 = radii[i] < 1e-4;
    for (let j = 0; j < radialSegs; j++) {
      const v00 = i * ringStride + j;
      const v10 = (i + 1) * ringStride + j;
      const v01 = v00 + 1;
      const v11 = v10 + 1;

      if (!deg1) indices.push(v00, v10, v01);
      if (!deg0) indices.push(v10, v11, v01);
    }
  }

  return finalizePart(positions, uvs, indices, null, partId);
}

/**
 * Combines multiple mesh parts into one cache-friendly typed-array mesh.
 */
export function mergeParts(parts) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const part of parts) {
    totalVerts += part.vertCount;
    totalIndices += part.indices.length;
  }

  const pos = new Float32Array(totalVerts * 3);
  const basePos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const baseNorm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalIndices);
  const partIds = new Uint8Array(totalVerts);

  let vOffset = 0;
  let iOffset = 0;
  let maxR2 = 0;

  for (const part of parts) {
    pos.set(part.pos, vOffset * 3);
    basePos.set(part.basePos, vOffset * 3);
    norm.set(part.norm, vOffset * 3);
    baseNorm.set(part.baseNorm, vOffset * 3);
    uvs.set(part.uvs, vOffset * 2);
    partIds.set(part.partIds, vOffset);

    for (let k = 0; k < part.indices.length; k++) {
      indices[iOffset + k] = part.indices[k] + vOffset;
    }

    for (let i = 0; i < part.vertCount; i++) {
      const x = part.pos[i * 3];
      const y = part.pos[i * 3 + 1];
      const z = part.pos[i * 3 + 2];
      const r2 = x * x + y * y + z * z;
      if (r2 > maxR2) maxR2 = r2;
    }

    vOffset += part.vertCount;
    iOffset += part.indices.length;
  }

  return {
    basePos,
    pos,
    baseNorm,
    norm,
    uvs,
    indices,
    partIds,
    vertCount: totalVerts,
    triCount: totalIndices / 3,
    boundRadius: Math.sqrt(maxR2) + 0.4,
  };
}
