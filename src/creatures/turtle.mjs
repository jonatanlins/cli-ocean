import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_SHELL, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildTurtleMesh() {
  const parts = [];

  // Sculpted domed carapace + flattened plastron (part 0)
  const shellStations = [
    { z: -1.15, rx: 0.04, ry: 0.03, yOffset: 0.04 },
    { z: -0.95, rx: 0.42, ry: 0.22, yOffset: 0.08, flatBottom: 0.75 },
    { z: -0.55, rx: 0.78, ry: 0.39, yOffset: 0.10, dorsalPinch: 0.08, flatBottom: 0.78 },
    { z: 0.00, rx: 0.94, ry: 0.46, yOffset: 0.11, dorsalPinch: 0.10, flatBottom: 0.80 },
    { z: 0.55, rx: 0.86, ry: 0.42, yOffset: 0.09, dorsalPinch: 0.08, flatBottom: 0.78 },
    { z: 0.92, rx: 0.54, ry: 0.26, yOffset: 0.06, flatBottom: 0.72 },
    { z: 1.06, rx: 0.16, ry: 0.10, yOffset: 0.02 },
    { z: 1.10, rx: 0.01, ry: 0.01, yOffset: 0.02 },
  ];
  parts.push(buildLoftedBody(shellStations, 18, 0));

  // Neck & expressive sculpted head (part 1)
  const headStations = [
    { z: 0.95, rx: 0.20, ry: 0.16, yOffset: 0.05 },
    { z: 1.24, rx: 0.19, ry: 0.16, yOffset: 0.09 },
    { z: 1.50, rx: 0.24, ry: 0.20, yOffset: 0.13 },
    { z: 1.72, rx: 0.18, ry: 0.16, yOffset: 0.11 },
    { z: 1.86, rx: 0.09, ry: 0.09, yOffset: 0.08 },
    { z: 1.92, rx: 0.01, ry: 0.01, yOffset: 0.07 },
  ];
  parts.push(buildLoftedBody(headStations, 12, 1));

  // Long sweeping hydrofoil front flippers (parts 2 & 3)
  const frontFlipperFn = (su, cv) => {
    const x = 0.62 + su * 1.38;
    const zLead = 0.78 - su * 0.72 - Math.pow(su, 1.5) * 0.22;
    const zTrail = 0.34 - su * 0.56 - Math.pow(su, 1.4) * 0.18;
    const z = lerp(zLead, zTrail, cv);
    const y = -0.02 - su * 0.10 + Math.sin(su * Math.PI) * 0.05;
    const thick = (0.14 * (1 - su * 0.75) + 0.025) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.025, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(8, 4, frontFlipperFn, 2, false));
  parts.push(buildAirfoilFin(8, 4, frontFlipperFn, 3, true));

  // Rear steering paddle flippers (parts 4 & 5)
  const rearFlipperFn = (su, cv) => {
    const x = 0.36 + su * 0.56;
    const zLead = -0.80 - su * 0.44;
    const zTrail = -1.06 - su * 0.46;
    const z = lerp(zLead, zTrail, cv);
    const y = -0.04 - su * 0.06;
    const thick = 0.08 * (1 - su * 0.65) * Math.sin(cv * Math.PI * 0.9 + 0.15);
    return { x, y, z, thickness: Math.max(0.02, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(5, 3, rearFlipperFn, 4, false));
  parts.push(buildAirfoilFin(5, 3, rearFlipperFn, 5, true));

  return mergeParts(parts);
}

/**
 * Computes distance to nearest hexagonal cell boundary for realistic turtle scutes.
 */
function hexEdgeFactor(px, py) {
  const s = 1.7320508;
  const rx = px * 2.6;
  const ry = py * 2.6;
  const hx = rx;
  const hy = ry;

  const gx = Math.floor(hx / s);
  const gy = Math.floor(hy);

  let minD = 9;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const cx = (gx + ox + ((gy + oy) & 1) * 0.5) * s;
      const cy = gy + oy;
      const d = Math.hypot(hx - cx, hy - cy);
      if (d < minD) minD = d;
    }
  }
  return clamp((0.56 - minD) * 5.2, 0, 1);
}

function turtleShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  if (partId === 0) {
    // Carapace vs ventral cream plastron
    if (ly < -0.06) {
      out.r = 0.88;
      out.g = 0.82;
      out.b = 0.64;
      out.mat = MAT_SHELL;
      return;
    }

    // Hexagonal scute plates on dome
    const scute = hexEdgeFactor(lx, lz);
    const radialShade = 0.8 + 0.25 * Math.sin(lx * 7.5 + lz * 6.5);
    out.r = lerp(inst.seamColor[0], inst.scuteColor[0] * radialShade, scute);
    out.g = lerp(inst.seamColor[1], inst.scuteColor[1] * radialShade, scute);
    out.b = lerp(inst.seamColor[2], inst.scuteColor[2] * radialShade, scute);
    out.mat = MAT_SHELL;
    return;
  }

  if (partId === 1) {
    // Glossy eyes on head sides
    if (lz > 1.54 && lz < 1.72 && Math.abs(lx) > 0.13 && ly > 0.08) {
      out.r = 0.05;
      out.g = 0.06;
      out.b = 0.07;
      out.mat = MAT_EYE;
      return;
    }
  }

  // Olive-emerald mottled skin on head and flippers
  const spot = Math.sin(lx * 9.5 + lz * 8.2) * Math.cos(lz * 7.5 - ly * 6.0);
  const scaleMod = spot > 0.25 ? 0.72 : 1.08;
  out.r = inst.skinColor[0] * scaleMod;
  out.g = inst.skinColor[1] * scaleMod;
  out.b = inst.skinColor[2] * scaleMod;
  out.mat = MAT_SKIN;
}

export function createTurtle(rng, id, x, y, z) {
  const mesh = buildTurtleMesh();
  const isHawksbill = rng.chance(0.45);
  return {
    kind: 'turtle',
    label: 'Sea Turtle',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(-0.7, 0.7),
    pitch: 0,
    roll: 0,
    scale: rng.range(0.85, 1.30),
    speed: rng.range(1.9, 2.8),
    phase: rng.range(0, 6.283),
    strokeFreq: rng.range(1.45, 2.05),
    turnFreq: rng.range(0.22, 0.40),
    turnAmp: rng.range(0.32, 0.65),
    baseY: y,
    scuteColor: isHawksbill ? [0.68, 0.45, 0.18] : [0.34, 0.56, 0.30],
    seamColor: [0.20, 0.13, 0.08],
    skinColor: isHawksbill ? [0.46, 0.48, 0.28] : [0.36, 0.54, 0.34],
  };
}

export function animateTurtle(inst, time) {
  const { mesh, phase, strokeFreq } = inst;
  const { basePos, pos, partIds, vertCount } = mesh;
  const t = time * strokeFreq + phase;

  // Figure-8 underwater flipper flight angles
  const flap = Math.sin(t) * 0.72;
  const sweep = Math.cos(t) * 0.38;
  const rearKick = Math.sin(t + 1.4) * 0.18;
  const headBob = Math.sin(t * 0.5) * 0.04;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const part = partIds[i];
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];

    if (part === 2 || part === 3) {
      const sign = part === 2 ? 1 : -1;
      const span = clamp((Math.abs(bx) - 0.62) / 1.38, 0, 1);
      const yDisp = Math.sin(t - span * 0.55) * span * 0.85;
      const zDisp = Math.cos(t - span * 0.35) * span * 0.44;
      const xPull = -sign * Math.abs(flap) * span * 0.22;
      pos[i3] = bx + xPull;
      pos[i3 + 1] = by + yDisp;
      pos[i3 + 2] = bz + zDisp + sweep * span * 0.15;
    } else if (part === 4 || part === 5) {
      const span = clamp((Math.abs(bx) - 0.36) / 0.56, 0, 1);
      pos[i3] = bx;
      pos[i3 + 1] = by + rearKick * span * (part === 4 ? 1 : -1);
      pos[i3 + 2] = bz;
    } else if (part === 1) {
      const neckT = clamp((bz - 0.95) / 0.95, 0, 1);
      pos[i3] = bx;
      pos[i3 + 1] = by + headBob * neckT;
      pos[i3 + 2] = bz;
    } else {
      pos[i3] = bx;
      pos[i3 + 1] = by;
      pos[i3 + 2] = bz;
    }
  }
  recomputeNormals(mesh);
}

export function renderTurtle(fb, camera, biome, noise, time, inst) {
  animateTurtle(inst, time);
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, turtleShader, {
    entityId: inst.id,
    material: MAT_SHELL,
    doubleSided: false,
    specPower: 28,
    fresnelScale: 0.90,
    receiveCaustics: true,
    instance: inst,
  });
}
