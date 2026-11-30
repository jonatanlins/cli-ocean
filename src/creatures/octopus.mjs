import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_GLOW, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildLoftedBody, buildTaperedTube, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildOctopusMesh() {
  const parts = [];

  // Bulbous expressive mantle & head collar (part 0)
  const mantleStations = [
    { z: -1.35, rx: 0.04, ry: 0.04, yOffset: 0.34 },
    { z: -1.10, rx: 0.36, ry: 0.34, yOffset: 0.32 },
    { z: -0.65, rx: 0.62, ry: 0.56, yOffset: 0.28 },
    { z: -0.15, rx: 0.54, ry: 0.46, yOffset: 0.20 },
    { z: 0.22, rx: 0.32, ry: 0.28, yOffset: 0.12 },
    { z: 0.48, rx: 0.38, ry: 0.30, yOffset: 0.08 },
    { z: 0.68, rx: 0.22, ry: 0.18, yOffset: 0.02 },
    { z: 0.76, rx: 0.02, ry: 0.02, yOffset: 0.00 },
  ];
  parts.push(buildLoftedBody(mantleStations, 14, 0));

  // Prominent protruding eye ridges (part 1)
  for (const side of [1, -1]) {
    const eyeStations = [
      { z: 0.30, rx: 0.02, ry: 0.02, yOffset: 0.26, xOffset: side * 0.22 },
      { z: 0.40, rx: 0.12, ry: 0.12, yOffset: 0.26, xOffset: side * 0.24 },
      { z: 0.52, rx: 0.11, ry: 0.11, yOffset: 0.26, xOffset: side * 0.24 },
      { z: 0.58, rx: 0.02, ry: 0.02, yOffset: 0.26, xOffset: side * 0.22 },
    ];
    parts.push(buildLoftedBody(eyeStations, 8, 1));
  }

  // 8 articulated 3D spline arms radiating & trailing gracefully (parts 2..9)
  for (let a = 0; a < 8; a++) {
    const fanAngle = ((a - 3.5) / 3.5) * 1.15;
    const altY = (a % 2 === 0 ? 1 : -1) * 0.08;
    const spine = [];
    const radii = [];
    const segs = 9;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const spread = 0.22 + t * 1.65;
      const reachZ = 0.55 + t * 2.05;
      const archY = altY + Math.sin(t * Math.PI * 0.9) * 0.24 - t * t * 0.45;
      spine.push({
        x: Math.sin(fanAngle) * spread,
        y: archY,
        z: Math.cos(fanAngle * 0.65) * reachZ,
      });
      radii.push(lerp(0.14, 0.018, Math.pow(t, 0.72)));
    }
    parts.push(buildTaperedTube(spine, radii, 6, 2 + a));
  }

  return mergeParts(parts);
}

function octopusShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  if (partId === 1) {
    out.r = 0.92;
    out.g = 0.80;
    out.b = 0.30;
    if (wnz > 0.1 || Math.abs(wnx) > 0.5) {
      // Horizontal slit pupil vibe
      if (Math.abs(ly - 0.26) < 0.035) {
        out.r = 0.03; out.g = 0.03; out.b = 0.04;
      }
    }
    out.mat = MAT_EYE;
    return;
  }

  // Pale cream suction-cup underside on arms
  if (partId >= 2 && wny < -0.25) {
    const suckerPattern = 0.85 + 0.15 * Math.sin(lz * 18) * Math.cos(lx * 18);
    out.r = 0.92 * suckerPattern;
    out.g = 0.84 * suckerPattern;
    out.b = 0.76 * suckerPattern;
    out.mat = MAT_SKIN;
    return;
  }

  // Dynamic chromatophore wave rippling along mantle and arms
  const chromaWave = 0.5 + 0.5 * Math.sin(time * 2.4 - lz * 2.8 + inst.phase);
  const spot = Math.sin(lx * 10 + lz * 9) * Math.cos(ly * 11 - lz * 8);

  let r = lerp(inst.baseColor[0], inst.flashColor[0], chromaWave * 0.65);
  let g = lerp(inst.baseColor[1], inst.flashColor[1], chromaWave * 0.65);
  let b = lerp(inst.baseColor[2], inst.flashColor[2], chromaWave * 0.65);

  if (spot > 0.35) {
    r *= 1.18;
    g *= 1.15;
    b *= 1.12;
  }

  out.r = r;
  out.g = g;
  out.b = b;

  if (inst.biolumDots && spot > 0.68) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 3.2 + lz * 4);
    out.er = 0.25 * pulse;
    out.eg = 0.85 * pulse;
    out.eb = 1.05 * pulse;
    out.mat = MAT_GLOW;
  } else {
    out.mat = MAT_SKIN;
  }
}

export function createOctopus(rng, id, x, y, z) {
  const mesh = buildOctopusMesh();
  const isDeep = rng.chance(0.45);
  return {
    kind: 'octopus',
    label: 'Giant Pacific Octopus',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(-0.9, 0.9),
    pitch: 0,
    roll: 0,
    scale: rng.range(0.80, 1.20),
    speed: rng.range(1.4, 2.3),
    phase: rng.range(0, 6.283),
    armFreq: rng.range(1.8, 2.5),
    turnFreq: 0.30,
    turnAmp: 0.45,
    baseY: y,
    baseColor: isDeep ? [0.68, 0.16, 0.38] : [0.76, 0.24, 0.16],
    flashColor: isDeep ? [0.95, 0.48, 0.24] : [0.92, 0.62, 0.22],
    biolumDots: isDeep,
  };
}

export function animateOctopus(inst, time) {
  const { mesh, phase, armFreq } = inst;
  const { basePos, pos, partIds, vertCount } = mesh;
  const t = time * armFreq + phase;

  // Mantle jet-pulse breathing
  const mantlePulse = 1 + 0.11 * Math.sin(t * 1.1);

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const part = partIds[i];
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];

    if (part === 0) {
      const mWeight = clamp(-bz / 1.2, 0, 1);
      const s = lerp(1, mantlePulse, mWeight);
      pos[i3] = bx * s;
      pos[i3 + 1] = by * s;
      pos[i3 + 2] = bz;
    } else if (part >= 2) {
      const armIdx = part - 2;
      const armPhase = armIdx * 0.85;
      const armT = clamp((bz - 0.50) / 2.15, 0, 1);
      const curlY = Math.sin(t - armT * 3.4 + armPhase) * armT * 0.52;
      const swayX = Math.cos(t * 0.78 - armT * 2.8 + armPhase * 1.3) * armT * 0.36;
      const tipCurlZ = -Math.pow(armT, 2.2) * (0.24 + 0.18 * Math.sin(t + armPhase));
      pos[i3] = bx + swayX;
      pos[i3 + 1] = by + curlY;
      pos[i3 + 2] = bz + tipCurlZ;
    } else {
      pos[i3] = bx;
      pos[i3 + 1] = by;
      pos[i3 + 2] = bz;
    }
  }
  recomputeNormals(mesh);
}

export function renderOctopus(fb, camera, biome, noise, time, inst) {
  animateOctopus(inst, time);
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, octopusShader, {
    entityId: inst.id,
    material: MAT_SKIN,
    doubleSided: false,
    specPower: 20,
    fresnelScale: 0.95,
    receiveCaustics: true,
    instance: inst,
  });
}
