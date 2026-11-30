import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_ROCK, MAT_SAND } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';

const GRID_COLS = 26;
const GRID_ROWS = 20;
const STEP_X = 3.4;
const STEP_Z = 4.2;

const VERTS = GRID_COLS * GRID_ROWS;
const TRIS = (GRID_COLS - 1) * (GRID_ROWS - 1) * 2;

const terrainMesh = {
  basePos: new Float32Array(VERTS * 3),
  pos: new Float32Array(VERTS * 3),
  baseNorm: new Float32Array(VERTS * 3),
  norm: new Float32Array(VERTS * 3),
  uvs: new Float32Array(VERTS * 2),
  indices: new Uint16Array(TRIS * 3),
  partIds: new Uint8Array(VERTS),
  vertCount: VERTS,
  triCount: TRIS,
  boundRadius: 160,
};

// Precompute static grid indices once
{
  let idx = 0;
  for (let r = 0; r < GRID_ROWS - 1; r++) {
    for (let c = 0; c < GRID_COLS - 1; c++) {
      const v00 = r * GRID_COLS + c;
      const v10 = (r + 1) * GRID_COLS + c;
      const v01 = v00 + 1;
      const v11 = v10 + 1;
      // Outward (+Y) upward winding
      terrainMesh.indices[idx++] = v00;
      terrainMesh.indices[idx++] = v10;
      terrainMesh.indices[idx++] = v01;

      terrainMesh.indices[idx++] = v10;
      terrainMesh.indices[idx++] = v11;
      terrainMesh.indices[idx++] = v01;
    }
  }
}

const IDENTITY_TRANSFORM = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };

/**
 * Evaluates procedural seabed elevation at world (wx, wz) adapting dunes,
 * reef ridges, and canyon sidewalls to the active biome.
 */
export function sampleTerrainHeight(wx, wz, biome, noise) {
  const dunes = noise.fbm2D(wx * 0.045, wz * 0.045, 3) * biome.terrainAmp;
  const ridges = (noise.ridged2D(wx * 0.07 + 11.3, wz * 0.07 - 5.1, 2) - 0.35) * biome.terrainAmp * 0.85;
  const ripples = Math.sin(wx * 0.45 + wz * 0.25) * 0.16;

  // Center corridor meandering gently with world Z so canyons frame the camera
  const corridorCenter = Math.sin(wz * 0.031) * 4.0;
  const lateralDist = Math.max(0, Math.abs(wx - corridorCenter) - 6.5);
  const canyon = Math.min(biome.canyonWall * 2.1, Math.pow(lateralDist * 0.095, 1.55) * biome.canyonWall);

  return biome.terrainDepth + dunes + ridges + ripples + canyon;
}

function terrainShader(u, v, wx, wy, wz, wnx, wny, wnz, time, biome, partId, out) {
  // Blend warm sand on gentle flats with craggy rock on steeper canyon/ridge slopes
  const slope = clamp(1 - wny, 0, 1);
  const rockMix = clamp((slope - 0.16) * 3.4, 0, 1);

  const ripple = Math.sin(wx * 1.4 + wz * 0.8) * 0.04;
  const sr = clamp(biome.sandColor[0] + ripple, 0, 1);
  const sg = clamp(biome.sandColor[1] + ripple, 0, 1);
  const sb = clamp(biome.sandColor[2] + ripple * 0.8, 0, 1);

  out.r = lerp(sr, biome.rockColor[0], rockMix);
  out.g = lerp(sg, biome.rockColor[1], rockMix);
  out.b = lerp(sb, biome.rockColor[2], rockMix);
  out.mat = rockMix > 0.48 ? MAT_ROCK : MAT_SAND;

  // Subtle glowing mineral veins in Abyssal rock crevices
  if (biome.biolumBoost > 1.0 && rockMix > 0.55) {
    const vein = Math.sin(wx * 0.9 + wz * 1.1) * Math.cos(wx * 0.5 - wz * 0.7);
    if (vein > 0.68) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.4 + wx * 0.4);
      out.er = 0.25 * pulse;
      out.eg = 0.08 * pulse;
      out.eb = 0.02 * pulse;
    }
  }
}

/**
 * Updates and renders a world-snapped seabed mesh extending ahead of the camera.
 * World snapping guarantees zero vertex jittering as the camera swims continuously.
 */
export function renderTerrain(fb, camera, biome, noise, time) {
  // Skip terrain altogether in ultra-deep pelagic water if floor is far out of sight
  if (biome.terrainDepth < -16.5 && camera.y > 0) {
    // Still render subtle abyssal floor far below when looking down
    if (camera.basis.fy > -0.15) return;
  }

  const snapX = Math.floor(camera.x / STEP_X) * STEP_X;
  const snapZ = Math.floor(camera.z / STEP_Z) * STEP_Z;
  const halfSpanX = ((GRID_COLS - 1) * STEP_X) * 0.5;

  const pos = terrainMesh.pos;
  const norm = terrainMesh.norm;
  const uvs = terrainMesh.uvs;

  // Pass 1: sample each height vertex ONCE (5x faster than finite-difference resampling)
  let pIdx = 0;
  let uIdx = 0;
  for (let r = 0; r < GRID_ROWS; r++) {
    const wz = snapZ + (r - 1) * STEP_Z;
    for (let c = 0; c < GRID_COLS; c++) {
      const wx = snapX - halfSpanX + c * STEP_X;
      const wy = sampleTerrainHeight(wx, wz, biome, noise);

      pos[pIdx] = wx;
      pos[pIdx + 1] = wy;
      pos[pIdx + 2] = wz;
      uvs[uIdx] = wx * 0.1;
      uvs[uIdx + 1] = wz * 0.1;

      pIdx += 3;
      uIdx += 2;
    }
  }

  // Pass 2: compute central-difference normals directly from stored neighbor heights
  const rowStride = GRID_COLS * 3;
  for (let r = 0; r < GRID_ROWS; r++) {
    const rPrev = r > 0 ? r - 1 : 0;
    const rNext = r < GRID_ROWS - 1 ? r + 1 : GRID_ROWS - 1;
    const dzSpan = (rNext - rPrev) * STEP_Z;
    for (let c = 0; c < GRID_COLS; c++) {
      const cPrev = c > 0 ? c - 1 : 0;
      const cNext = c < GRID_COLS - 1 ? c + 1 : GRID_COLS - 1;
      const dxSpan = (cNext - cPrev) * STEP_X;

      const idx = (r * GRID_COLS + c) * 3;
      const hL = pos[(r * GRID_COLS + cPrev) * 3 + 1];
      const hR = pos[(r * GRID_COLS + cNext) * 3 + 1];
      const hB = pos[rPrev * rowStride + c * 3 + 1];
      const hF = pos[rNext * rowStride + c * 3 + 1];

      const nx = (hL - hR) / dxSpan;
      const ny = 1.0;
      const nz = (hB - hF) / dzSpan;
      const invLen = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      norm[idx] = nx * invLen;
      norm[idx + 1] = invLen;
      norm[idx + 2] = nz * invLen;
    }
  }

  renderMesh(fb, camera, biome, noise, time, terrainMesh, IDENTITY_TRANSFORM, terrainShader, {
    entityId: 1,
    material: MAT_SAND,
    doubleSided: false,
    skipFrustumXY: true,
    specPower: 8,
    fresnelScale: 0.18,
    receiveCaustics: true,
    instance: biome,
  });
}
