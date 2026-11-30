import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildSharkMesh(isHammerhead) {
  const parts = [];

  // Sleek hydrodynamic torpedo body (part 0, length ~4.3)
  const stations = [
    { z: -2.05, rx: 0.05, ry: 0.14, yOffset: 0.02 },
    { z: -1.55, rx: 0.10, ry: 0.20, yOffset: 0.00 },
    { z: -0.95, rx: 0.22, ry: 0.30, yOffset: -0.01 },
    { z: -0.35, rx: 0.36, ry: 0.42, yOffset: -0.01, dorsalPinch: 0.12 },
    { z: 0.35, rx: 0.46, ry: 0.48, yOffset: 0.00, flatBottom: 0.30 },
    { z: 0.95, rx: 0.44, ry: 0.44, yOffset: 0.00, flatBottom: 0.40 },
    { z: 1.48, rx: 0.34, ry: 0.32, yOffset: -0.02, flatBottom: 0.45 },
    { z: 1.92, rx: 0.18, ry: 0.18, yOffset: -0.03, flatBottom: 0.50 },
    { z: 2.15, rx: 0.02, ry: 0.02, yOffset: -0.03 },
  ];
  parts.push(buildLoftedBody(stations, 16, 0));

  // Tall curved 1st dorsal fin (part 1)
  parts.push(buildAirfoilFin(
    5, 3,
    (su, cv) => ({
      x: 0,
      y: 0.38 + su * 0.82,
      z: 0.42 - su * 0.42 - cv * (0.64 - su * 0.42),
      thickness: 0.08 * (1 - su * 0.72),
      nx: 1, ny: 0, nz: 0,
    }),
    1, false,
  ));

  // Small 2nd dorsal fin (part 2)
  parts.push(buildAirfoilFin(
    3, 2,
    (su, cv) => ({
      x: 0,
      y: 0.18 + su * 0.28,
      z: -1.05 - su * 0.18 - cv * (0.28 - su * 0.14),
      thickness: 0.045 * (1 - su * 0.7),
      nx: 1, ny: 0, nz: 0,
    }),
    2, false,
  ));

  // Swept pectoral fins (part 3)
  const pecFn = (su, cv) => {
    const x = 0.30 + su * 0.95;
    const zLead = 0.82 - su * 0.65;
    const zTrail = 0.25 - su * 0.58;
    const z = lerp(zLead, zTrail, cv);
    const y = -0.18 - su * 0.18;
    const thick = 0.085 * (1 - su * 0.72) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.02, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(5, 3, pecFn, 3, false));
  parts.push(buildAirfoilFin(5, 3, pecFn, 3, true));

  // Asymmetric heterocercal crescent tail fin (part 4)
  parts.push(buildAirfoilFin(
    7, 3,
    (su, cv) => {
      const y = lerp(-0.52, 0.96, su);
      const sweep = Math.abs(su - 0.34) * 0.68;
      const chord = 0.46 - Math.abs(su - 0.36) * 0.26;
      return {
        x: 0,
        y,
        z: -1.86 - sweep - cv * chord,
        thickness: 0.075 * (1 - Math.abs(su - 0.38) * 0.6),
        nx: 1, ny: 0, nz: 0,
      };
    },
    4, false,
  ));

  // Optional Hammerhead lateral cephalofoil (part 5)
  if (isHammerhead) {
    const hammerFn = (su, cv) => {
      const x = 0.08 + su * 0.78;
      const zLead = 2.04 - su * 0.16;
      const zTrail = 1.72 - su * 0.12;
      const z = lerp(zLead, zTrail, cv);
      const thick = 0.11 * (1 - su * 0.35) * Math.sin(cv * Math.PI * 0.85 + 0.2);
      return { x, y: -0.01, z, thickness: Math.max(0.03, thick), nx: 0, ny: 1, nz: 0 };
    };
    parts.push(buildAirfoilFin(4, 3, hammerFn, 5, false));
    parts.push(buildAirfoilFin(4, 3, hammerFn, 5, true));
  }

  return mergeParts(parts);
}

function sharkShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  // Eyes
  if (inst.variant === 'hammerhead') {
    if (partId === 5 && Math.abs(lx) > 0.72 && lz > 1.72) {
      out.r = 0.04; out.g = 0.05; out.b = 0.06;
      out.mat = MAT_EYE;
      return;
    }
  } else if (partId === 0 && lz > 1.56 && lz < 1.76 && Math.abs(lx) > 0.18 && ly > -0.08 && ly < 0.10) {
    out.r = 0.04; out.g = 0.05; out.b = 0.06;
    out.mat = MAT_EYE;
    return;
  }

  // Dark fin tips on reef shark
  if (inst.variant === 'reef' && (partId === 1 || partId === 3 || partId === 4)) {
    const tipDist = partId === 1 ? (ly - 0.92) : partId === 3 ? (Math.abs(lx) - 1.02) : (Math.abs(ly) - 0.65);
    if (tipDist > 0) {
      out.r = 0.09; out.g = 0.11; out.b = 0.14;
      out.mat = MAT_SKIN;
      return;
    }
  }

  // Crisp countershading: slate-steel dorsal back, bright silver-white ventral belly
  if (ly < -0.06 && partId === 0) {
    out.r = 0.86;
    out.g = 0.90;
    out.b = 0.94;
    out.mat = MAT_SKIN;
    return;
  }

  let r = inst.dorsalColor[0];
  let g = inst.dorsalColor[1];
  let b = inst.dorsalColor[2];

  // 5 dark gill slits along neck flanks
  if (partId === 0 && lz > 0.92 && lz < 1.38 && Math.abs(lx) > 0.24 && ly > -0.14 && ly < 0.18) {
    const gillWave = Math.sin((lz - 0.92) * 34);
    if (gillWave > 0.62) {
      r *= 0.28;
      g *= 0.28;
      b *= 0.30;
    }
  }

  out.r = r;
  out.g = g;
  out.b = b;
  out.mat = MAT_SKIN;
}

export function createShark(rng, id, x, y, z) {
  const variant = rng.chance(0.38) ? 'hammerhead' : 'reef';
  const mesh = buildSharkMesh(variant === 'hammerhead');
  return {
    kind: 'shark',
    variant,
    label: variant === 'hammerhead' ? 'Hammerhead Shark' : 'Blacktip Reef Shark',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(-0.8, 0.8),
    pitch: 0,
    roll: 0,
    scale: rng.range(0.85, 1.30),
    speed: rng.range(3.6, 5.2),
    phase: rng.range(0, 6.283),
    swimFreq: rng.range(2.6, 3.6),
    turnFreq: rng.range(0.32, 0.55),
    turnAmp: rng.range(0.45, 0.85),
    baseY: y,
    dorsalColor: variant === 'hammerhead' ? [0.36, 0.42, 0.46] : [0.28, 0.38, 0.48],
  };
}

export function animateShark(inst, time) {
  const { mesh, phase, swimFreq } = inst;
  const { basePos, pos, vertCount } = mesh;
  const t = time * swimFreq + phase;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];

    const tailT = clamp((1.15 - bz) / 3.5, 0, 1);
    const dx = Math.sin(t - tailT * 3.8) * tailT * tailT * 0.46;

    pos[i3] = bx + dx;
    pos[i3 + 1] = by;
    pos[i3 + 2] = bz;
  }
  recomputeNormals(mesh);
}

export function renderShark(fb, camera, biome, noise, time, inst) {
  animateShark(inst, time);
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, sharkShader, {
    entityId: inst.id,
    material: MAT_SKIN,
    doubleSided: false,
    specPower: 32,
    fresnelScale: 1.0,
    receiveCaustics: true,
    instance: inst,
  });
}
