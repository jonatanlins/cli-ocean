import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_GLOW, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildLoftedBody, buildTaperedTube, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildJellyfishMesh() {
  const parts = [];

  // Ribbed scalloped translucent umbrella dome (+Y is top of bell; build along Z then rotate Z->Y)
  const bellStations = [
    { z: 0.0, rx: 0.95, ry: 0.95, yOffset: 0 },
    { z: 0.14, rx: 1.05, ry: 1.05, yOffset: 0 },
    { z: 0.42, rx: 1.00, ry: 1.00, yOffset: 0 },
    { z: 0.72, rx: 0.78, ry: 0.78, yOffset: 0 },
    { z: 0.94, rx: 0.42, ry: 0.42, yOffset: 0 },
    { z: 1.04, rx: 0.02, ry: 0.02, yOffset: 0 },
  ];
  const bell = buildLoftedBody(bellStations, 20, 0);
  for (let v = 0; v < bell.vertCount; v++) {
    const x = bell.pos[v * 3];
    const y = bell.pos[v * 3 + 1];
    const z = bell.pos[v * 3 + 2];
    const angle = Math.atan2(y, x);
    // 10 subtle radial umbrella ribs + scalloped rim
    const rib = 1 + 0.055 * Math.cos(angle * 10);
    const scallop = z < 0.18 ? -0.055 * Math.abs(Math.sin(angle * 5)) : 0;
    bell.pos[v * 3] = x * rib;
    bell.pos[v * 3 + 1] = z + scallop;
    bell.pos[v * 3 + 2] = y * rib;
    bell.basePos[v * 3] = bell.pos[v * 3];
    bell.basePos[v * 3 + 1] = bell.pos[v * 3 + 1];
    bell.basePos[v * 3 + 2] = bell.pos[v * 3 + 2];
  }
  recomputeNormals(bell);
  bell.baseNorm.set(bell.norm);
  parts.push(bell);

  // Glowing inner nucleus/organ core suspended inside bell (part 1)
  const coreStations = [
    { z: 0.05, rx: 0.02, ry: 0.02, yOffset: 0 },
    { z: 0.25, rx: 0.36, ry: 0.36, yOffset: 0 },
    { z: 0.55, rx: 0.38, ry: 0.38, yOffset: 0 },
    { z: 0.75, rx: 0.18, ry: 0.18, yOffset: 0 },
    { z: 0.80, rx: 0.01, ry: 0.01, yOffset: 0 },
  ];
  const core = buildLoftedBody(coreStations, 10, 1);
  for (let v = 0; v < core.vertCount; v++) {
    const x = core.pos[v * 3];
    const y = core.pos[v * 3 + 1];
    const z = core.pos[v * 3 + 2];
    core.pos[v * 3] = x;
    core.pos[v * 3 + 1] = z;
    core.pos[v * 3 + 2] = y;
    core.basePos[v * 3] = x;
    core.basePos[v * 3 + 1] = z;
    core.basePos[v * 3 + 2] = y;
  }
  recomputeNormals(core);
  core.baseNorm.set(core.norm);
  parts.push(core);

  // 4 thicker ruffled oral arms hanging from center (part 2)
  for (let a = 0; a < 4; a++) {
    const ang = (a / 4) * Math.PI * 2 + 0.4;
    const rad0 = 0.16;
    const spine = [];
    const radii = [];
    for (let s = 0; s <= 7; s++) {
      const t = s / 7;
      spine.push({
        x: Math.cos(ang + t * 0.8) * (rad0 + t * 0.16),
        y: 0.25 - t * 2.35,
        z: Math.sin(ang + t * 0.8) * (rad0 + t * 0.16),
      });
      radii.push(lerp(0.11, 0.02, t) * (1 + 0.25 * Math.sin(t * 14)));
    }
    parts.push(buildTaperedTube(spine, radii, 5, 2));
  }

  // 10 delicate long trailing marginal tentacles around the bell rim (part 3)
  for (let k = 0; k < 10; k++) {
    const ang = (k / 10) * Math.PI * 2;
    const rx = Math.cos(ang) * 0.82;
    const rz = Math.sin(ang) * 0.82;
    const spine = [];
    const radii = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      spine.push({
        x: rx * (1 - t * 0.15),
        y: 0.02 - t * 3.10,
        z: rz * (1 - t * 0.15),
      });
      radii.push(lerp(0.036, 0.008, t));
    }
    parts.push(buildTaperedTube(spine, radii, 4, 3));
  }

  return mergeParts(parts);
}

const JELLY_PALETTES = [
  { bell: [0.22, 0.82, 1.05], core: [0.92, 0.36, 1.05], rim: [0.35, 1.08, 1.25] }, // Electric Cyan & Violet
  { bell: [1.02, 0.34, 0.78], core: [1.15, 0.84, 0.28], rim: [1.15, 0.52, 0.98] }, // Neon Magenta & Gold
  { bell: [0.26, 0.98, 0.72], core: [0.22, 0.72, 1.15], rim: [0.46, 1.18, 0.92] }, // Emerald Biolume
  { bell: [0.58, 0.42, 1.10], core: [0.32, 0.98, 1.12], rim: [0.80, 0.65, 1.25] }, // Deep Ultraviolet
];

function jellyCoreShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  if (partId !== 1 && partId !== 2) {
    out.alpha = 0;
    return;
  }
  const pulse = 0.78 + 0.28 * Math.sin(time * inst.pulseFreq + inst.phase);
  const c = inst.palette.core;
  out.r = c[0] * 0.45;
  out.g = c[1] * 0.45;
  out.b = c[2] * 0.45;
  out.er = c[0] * pulse * (partId === 1 ? 1.15 : 0.65);
  out.eg = c[1] * pulse * (partId === 1 ? 1.15 : 0.65);
  out.eb = c[2] * pulse * (partId === 1 ? 1.15 : 0.65);
  out.mat = MAT_GLOW;
}

function jellyShellShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  const pal = inst.palette;
  if (partId === 0) {
    const rimBand = clamp(1 - ly / 0.45, 0, 1);
    const radialAngle = Math.atan2(lz, lx);
    const ribGlow = 0.5 + 0.5 * Math.cos(radialAngle * 10);
    const p = 0.68 + 0.32 * Math.sin(time * inst.pulseFreq + inst.phase - ly * 2.0);
    out.r = lerp(pal.bell[0], pal.rim[0], rimBand * 0.7);
    out.g = lerp(pal.bell[1], pal.rim[1], rimBand * 0.7);
    out.b = lerp(pal.bell[2], pal.rim[2], rimBand * 0.7);
    const emit = (0.35 + rimBand * 0.65 + ribGlow * 0.30) * p;
    out.er = pal.rim[0] * emit * 0.72;
    out.eg = pal.rim[1] * emit * 0.72;
    out.eb = pal.rim[2] * emit * 0.72;
    out.alpha = 0.28 + rimBand * 0.24;
    out.mat = MAT_GLOW;
  } else if (partId === 3) {
    const fade = clamp((ly + 3.1) / 3.1, 0.15, 1);
    out.r = pal.rim[0] * 0.6;
    out.g = pal.rim[1] * 0.6;
    out.b = pal.rim[2] * 0.6;
    out.er = pal.rim[0] * fade * 0.78;
    out.eg = pal.rim[1] * fade * 0.78;
    out.eb = pal.rim[2] * fade * 0.78;
    out.alpha = 0.48 * fade + 0.2;
    out.mat = MAT_GLOW;
  } else {
    out.alpha = 0;
  }
}

export function createJellyfish(rng, id, x, y, z) {
  const mesh = buildJellyfishMesh();
  const palette = rng.pick(JELLY_PALETTES);
  return {
    kind: 'jellyfish',
    label: 'Bioluminescent Jellyfish',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(0, 6.283),
    pitch: rng.range(-0.22, 0.22),
    roll: rng.range(-0.22, 0.22),
    scale: rng.range(0.65, 1.35),
    speed: rng.range(0.35, 0.75),
    phase: rng.range(0, 6.283),
    pulseFreq: rng.range(1.65, 2.35),
    baseY: y,
    palette,
  };
}

export function animateJellyfish(inst, time) {
  const { mesh, phase, pulseFreq } = inst;
  const { basePos, pos, partIds, vertCount } = mesh;
  const t = time * pulseFreq + phase;

  // Asymmetric swimming bell pulse: quick squeeze, languid open glide
  const pulse = Math.sin(t) + 0.34 * Math.sin(t * 2 - 0.5);
  const bellContract = 1 - 0.20 * pulse;
  const bellStretch = 1 + 0.16 * pulse;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const part = partIds[i];
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];

    if (part === 0 || part === 1) {
      const rimWeight = part === 0 ? clamp(1 - by * 0.9, 0.1, 1) : 0.4;
      const radialScale = lerp(1, bellContract, rimWeight);
      pos[i3] = bx * radialScale;
      pos[i3 + 1] = by * bellStretch;
      pos[i3 + 2] = bz * radialScale;
    } else {
      // Oral arms and trailing tentacles follow with delayed traveling waves
      const depthT = clamp(-by / 3.1, 0, 1);
      const ang = Math.atan2(bz, bx);
      const waveX = Math.sin(t - depthT * 3.4 + ang) * (0.06 + depthT * 0.36);
      const waveZ = Math.cos(t * 0.85 - depthT * 3.1 - ang) * (0.06 + depthT * 0.36);
      const pullIn = lerp(bellContract, 1.0, clamp(depthT * 1.4, 0, 1));
      pos[i3] = bx * pullIn + waveX;
      pos[i3 + 1] = by - pulse * 0.08 * (1 - depthT);
      pos[i3 + 2] = bz * pullIn + waveZ;
    }
  }
  recomputeNormals(mesh);
}

export function renderJellyfish(fb, camera, biome, noise, time, inst) {
  animateJellyfish(inst, time);
  // Pass 1: glowing opaque inner core & oral arms
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, jellyCoreShader, {
    entityId: inst.id,
    material: MAT_GLOW,
    doubleSided: false,
    translucent: false,
    specPower: 14,
    fresnelScale: 0.7,
    receiveCaustics: false,
    instance: inst,
  });

  // Pass 2: translucent Fresnel-lit umbrella dome & luminous tentacles
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, jellyShellShader, {
    entityId: inst.id,
    material: MAT_GLOW,
    doubleSided: true,
    translucent: true,
    additive: false,
    specPower: 36,
    fresnelScale: 1.6,
    receiveCaustics: false,
    instance: inst,
  });
}
