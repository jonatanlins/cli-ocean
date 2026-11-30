import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildHumpbackMesh() {
  const parts = [];

  // Monumental whale fuselage (part 0, length ~8.4)
  const stations = [
    { z: -4.10, rx: 0.14, ry: 0.10, yOffset: 0.04 },
    { z: -3.55, rx: 0.24, ry: 0.24, yOffset: 0.02 },
    { z: -2.80, rx: 0.38, ry: 0.42, yOffset: 0.00, dorsalPinch: 0.18 },
    { z: -1.90, rx: 0.62, ry: 0.66, yOffset: -0.02, dorsalPinch: 0.14 },
    { z: -0.90, rx: 0.92, ry: 0.94, yOffset: -0.04, dorsalPinch: 0.10 },
    { z: 0.20, rx: 1.15, ry: 1.12, yOffset: -0.04 },
    { z: 1.35, rx: 1.18, ry: 1.08, yOffset: -0.05 },
    { z: 2.40, rx: 1.02, ry: 0.92, yOffset: -0.04 },
    { z: 3.30, rx: 0.78, ry: 0.66, yOffset: -0.03, flatBottom: 0.25 },
    { z: 3.95, rx: 0.45, ry: 0.36, yOffset: -0.02, flatBottom: 0.35 },
    { z: 4.30, rx: 0.04, ry: 0.04, yOffset: -0.01 },
  ];
  parts.push(buildLoftedBody(stations, 18, 0));

  // Extra-long sweeping scalloped humpback pectoral wings (parts 1 & 2)
  const pecFn = (su, cv) => {
    const x = 0.85 + su * 2.85;
    const zLead = 1.65 - su * 1.45;
    const zTrail = 0.85 - su * 1.32;
    const scallop = Math.sin(su * Math.PI * 5) * 0.07 * (1 - cv);
    const z = lerp(zLead + scallop, zTrail, cv);
    const y = -0.35 - su * 0.45;
    const thick = (0.18 * (1 - su * 0.72) + 0.03) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.03, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(8, 4, pecFn, 1, false));
  parts.push(buildAirfoilFin(8, 4, pecFn, 2, true));

  // Characteristic dorsal hump + small curved fin (part 3)
  const dorsal = buildAirfoilFin(
    4,
    3,
    (su, cv) => ({
      x: 0,
      y: 0.54 + su * 0.42,
      z: -1.15 - su * 0.35 - cv * (0.75 - su * 0.35),
      thickness: 0.11 * (1 - su * 0.7),
      nx: 1,
      ny: 0,
      nz: 0,
    }),
    3,
    false,
  );
  parts.push(dorsal);

  // Broad notched horizontal tail flukes (parts 4 & 5)
  const flukeFn = (su, cv) => {
    const x = 0.06 + su * 1.68;
    const zLead = -3.85 - su * 0.65;
    const zTrail = -4.55 - su * 0.48 + Math.sin(su * Math.PI) * 0.18;
    const z = lerp(zLead, zTrail, cv);
    const y = 0.04;
    const thick = 0.12 * (1 - su * 0.72) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.025, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(6, 3, flukeFn, 4, false));
  parts.push(buildAirfoilFin(6, 3, flukeFn, 4, true));

  return mergeParts(parts);
}

function buildWhaleSharkMesh() {
  const parts = [];

  // Broad flat-snouted whale shark body (part 0, length ~8.2)
  const stations = [
    { z: -3.95, rx: 0.12, ry: 0.24, yOffset: 0 },
    { z: -3.20, rx: 0.22, ry: 0.36, yOffset: 0 },
    { z: -2.20, rx: 0.48, ry: 0.56, yOffset: 0 },
    { z: -1.00, rx: 0.86, ry: 0.80, yOffset: 0 },
    { z: 0.40, rx: 1.15, ry: 0.94, yOffset: 0, flatBottom: 0.3 },
    { z: 1.80, rx: 1.18, ry: 0.88, yOffset: 0, flatBottom: 0.45 },
    { z: 3.10, rx: 1.05, ry: 0.62, yOffset: -0.02, flatBottom: 0.55 },
    { z: 3.90, rx: 0.82, ry: 0.32, yOffset: -0.05, flatBottom: 0.65 },
    { z: 4.18, rx: 0.42, ry: 0.14, yOffset: -0.06 },
    { z: 4.26, rx: 0.02, ry: 0.02, yOffset: -0.06 },
  ];
  parts.push(buildLoftedBody(stations, 18, 0));

  // First & second dorsal fins (part 1)
  parts.push(buildAirfoilFin(
    5, 3,
    (su, cv) => ({
      x: 0,
      y: 0.78 + su * 1.12,
      z: 0.35 - su * 0.48 - cv * (0.95 - su * 0.52),
      thickness: 0.11 * (1 - su * 0.72),
      nx: 1, ny: 0, nz: 0,
    }),
    1, false,
  ));
  parts.push(buildAirfoilFin(
    3, 2,
    (su, cv) => ({
      x: 0,
      y: 0.45 + su * 0.54,
      z: -1.65 - su * 0.28 - cv * (0.52 - su * 0.26),
      thickness: 0.07 * (1 - su * 0.72),
      nx: 1, ny: 0, nz: 0,
    }),
    1, false,
  ));

  // Broad swept pectorals (part 2)
  const pecFn = (su, cv) => {
    const x = 0.82 + su * 1.85;
    const zLead = 1.95 - su * 1.15;
    const zTrail = 0.95 - su * 1.05;
    const z = lerp(zLead, zTrail, cv);
    const y = -0.32 - su * 0.28;
    const thick = 0.16 * (1 - su * 0.7) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.03, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(6, 3, pecFn, 2, false));
  parts.push(buildAirfoilFin(6, 3, pecFn, 2, true));

  // Tall asymmetrical vertical tail fin (part 3)
  parts.push(buildAirfoilFin(
    6, 3,
    (su, cv) => ({
      x: 0,
      y: lerp(-0.85, 1.55, su),
      z: -3.72 - Math.abs(su - 0.35) * 1.05 - cv * (0.72 - Math.abs(su - 0.4) * 0.35),
      thickness: 0.11 * (1 - Math.abs(su - 0.4) * 0.55),
      nx: 1, ny: 0, nz: 0,
    }),
    3, false,
  ));

  return mergeParts(parts);
}

function humpbackShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  if (partId === 0 && lz > 2.8 && lz < 3.25 && Math.abs(lx) > 0.62 && ly < 0.15 && ly > -0.18) {
    out.r = 0.04; out.g = 0.05; out.b = 0.08;
    out.mat = MAT_EYE;
    return;
  }

  // Iconic bright white underside on long humpback pectoral wings
  if ((partId === 1 || partId === 2) && wny < 0.05) {
    out.r = 0.88;
    out.g = 0.93;
    out.b = 0.96;
    out.mat = MAT_SKIN;
    return;
  }

  // Ventral throat pleats & cream belly
  if (partId === 0 && ly < -0.25) {
    const pleats = lz > 0.2 ? 0.82 + 0.18 * Math.sin(lx * 24) : 1.0;
    out.r = 0.80 * pleats;
    out.g = 0.85 * pleats;
    out.b = 0.90 * pleats;
    out.mat = MAT_SKIN;
    return;
  }

  // Deep slate-charcoal oceanic back with subtle mottling
  const mottle = 0.92 + 0.10 * Math.sin(lz * 2.4 + lx * 3.1);
  out.r = 0.15 * mottle;
  out.g = 0.22 * mottle;
  out.b = 0.33 * mottle;
  out.mat = MAT_SKIN;
}

function whaleSharkShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  if (partId === 0 && ly < -0.22) {
    out.r = 0.86;
    out.g = 0.90;
    out.b = 0.94;
    out.mat = MAT_SKIN;
    return;
  }

  // Steel blue-gray back with signature white polka-dot constellation & pale vertical bars
  let r = 0.14;
  let g = 0.25;
  let b = 0.40;

  const gx = Math.sin(lx * 7.8) * Math.sin(lz * 5.2);
  const gridBar = Math.pow(Math.max(0, Math.cos(lz * 2.8)), 10) * 0.45;
  if (gx > 0.62 || gridBar > 0.28) {
    const dotStrength = clamp(Math.max((gx - 0.62) * 3.5, gridBar), 0, 1);
    r = lerp(r, 0.92, dotStrength);
    g = lerp(g, 0.95, dotStrength);
    b = lerp(b, 0.98, dotStrength);
  }

  out.r = r;
  out.g = g;
  out.b = b;
  out.mat = MAT_SKIN;
}

export function createWhale(rng, id, x, y, z) {
  const variant = rng.chance(0.58) ? 'humpback' : 'whaleshark';
  const mesh = variant === 'humpback' ? buildHumpbackMesh() : buildWhaleSharkMesh();
  return {
    kind: 'whale',
    variant,
    label: variant === 'humpback' ? 'Humpback Whale' : 'Whale Shark',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(-0.6, 0.6),
    pitch: 0,
    roll: 0,
    scale: rng.range(1.15, 1.55),
    speed: rng.range(2.2, 3.0),
    phase: rng.range(0, 6.283),
    swimFreq: variant === 'humpback' ? 0.95 : 1.15,
    turnFreq: 0.16,
    turnAmp: 0.35,
    baseY: y,
  };
}

export function animateWhale(inst, time) {
  const { mesh, phase, swimFreq, variant } = inst;
  const { basePos, pos, partIds, vertCount } = mesh;
  const t = time * swimFreq + phase;

  if (variant === 'humpback') {
    // Vertical dorsoventral undulation growing toward tail flukes
    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const part = partIds[i];
      const bx = basePos[i3];
      const by = basePos[i3 + 1];
      const bz = basePos[i3 + 2];

      const backT = clamp((1.5 - bz) / 6.0, 0, 1);
      const dy = Math.sin(t - backT * 2.6) * backT * backT * 0.95;
      const wingWave = (part === 1 || part === 2)
        ? Math.sin(t * 0.8 - Math.abs(bx) * 0.45) * clamp((Math.abs(bx) - 0.85) / 2.85, 0, 1) * 0.32
        : 0;

      pos[i3] = bx;
      pos[i3 + 1] = by + dy + wingWave;
      pos[i3 + 2] = bz;
    }
  } else {
    // Lateral carangiform S-wave for whale shark
    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const bx = basePos[i3];
      const by = basePos[i3 + 1];
      const bz = basePos[i3 + 2];

      const backT = clamp((2.0 - bz) / 6.5, 0, 1);
      const dx = Math.sin(t - backT * 3.1) * backT * backT * 0.88;

      pos[i3] = bx + dx;
      pos[i3 + 1] = by;
      pos[i3 + 2] = bz;
    }
  }
  recomputeNormals(mesh);
}

export function renderWhale(fb, camera, biome, noise, time, inst) {
  animateWhale(inst, time);
  const shader = inst.variant === 'humpback' ? humpbackShader : whaleSharkShader;
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, shader, {
    entityId: inst.id,
    material: MAT_SKIN,
    doubleSided: false,
    specPower: 22,
    fresnelScale: 1.0,
    receiveCaustics: true,
    instance: inst,
  });
}
