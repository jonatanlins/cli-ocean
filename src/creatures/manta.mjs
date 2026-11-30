import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, buildTaperedTube, mergeParts, recomputeNormals } from './mesh-builder.mjs';

function buildMantaMesh() {
  const parts = [];

  // Central streamlined disc body (tail -Z to cephalic nose +Z)
  const bodyStations = [
    { z: -1.45, rx: 0.04, ry: 0.03, yOffset: 0 },
    { z: -1.05, rx: 0.26, ry: 0.11, yOffset: 0.02 },
    { z: -0.55, rx: 0.65, ry: 0.22, yOffset: 0.04, flatBottom: 0.5 },
    { z: 0.05, rx: 0.96, ry: 0.28, yOffset: 0.05, flatBottom: 0.6 },
    { z: 0.65, rx: 0.88, ry: 0.25, yOffset: 0.03, flatBottom: 0.6 },
    { z: 1.10, rx: 0.60, ry: 0.16, yOffset: 0.01, flatBottom: 0.5 },
    { z: 1.32, rx: 0.22, ry: 0.07, yOffset: -0.01 },
    { z: 1.40, rx: 0.01, ry: 0.01, yOffset: -0.01 },
  ];
  parts.push(buildLoftedBody(bodyStations, 16, 0));

  // Right & left broad swept diamond wings (span up to +-3.15)
  const wingFn = (su, cv) => {
    const x = 0.72 + su * 2.48;
    // Leading edge sweeps gracefully back; trailing edge curves inward
    const zLead = 0.92 - su * 1.45 - Math.pow(su, 1.8) * 0.45;
    const zTrail = -0.95 + Math.sin(su * Math.PI * 0.75) * 0.25 - su * 0.42;
    const z = lerp(zLead, zTrail, cv);
    const camber = Math.sin(cv * Math.PI) * (1 - su * 0.72) * 0.11;
    const thick = (0.24 * (1 - su * 0.84) + 0.025) * Math.sin(cv * Math.PI * 0.92 + 0.12);
    return { x, y: camber, z, thickness: Math.max(0.025, thick), nx: 0, ny: 1, nz: 0 };
  };
  parts.push(buildAirfoilFin(10, 6, wingFn, 1, false));
  parts.push(buildAirfoilFin(10, 6, wingFn, 2, true));

  // Twin forward cephalic lobes flanking the mouth
  for (const side of [1, -1]) {
    const spine = [
      { x: side * 0.42, y: -0.01, z: 1.15 },
      { x: side * 0.46, y: -0.03, z: 1.52 },
      { x: side * 0.36, y: -0.02, z: 1.84 },
    ];
    parts.push(buildTaperedTube(spine, [0.11, 0.08, 0.025], 6, 4));
  }

  // Small dorsal fin near tail base
  const dorsal = buildAirfoilFin(
    3,
    3,
    (su, cv) => ({
      x: 0,
      y: 0.11 + su * 0.24,
      z: -0.78 - su * 0.22 - cv * 0.34,
      thickness: 0.04 * (1 - su * 0.6),
      nx: 1,
      ny: 0,
      nz: 0,
    }),
    5,
    false,
  );
  parts.push(dorsal);

  // Long graceful whip tail
  const tailSpine = [];
  const tailRadii = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    tailSpine.push({ x: 0, y: -0.02 * t, z: -1.30 - t * 2.55 });
    tailRadii.push(lerp(0.06, 0.008, t));
  }
  parts.push(buildTaperedTube(tailSpine, tailRadii, 6, 3));

  return mergeParts(parts);
}

function mantaShader(u, v, lx, ly, lz, wnx, wny, wnz, time, inst, partId, out) {
  const isVentral = ly < -0.03 && partId !== 5;
  if (isVentral) {
    // Luminous pearl-cream belly with subtle spot margins
    out.r = inst.bellyColor[0];
    out.g = inst.bellyColor[1];
    out.b = inst.bellyColor[2];
    out.mat = MAT_SKIN;
    return;
  }

  // Deep velvety dorsal blue-charcoal with iconic pale shoulder chevrons
  let r = inst.dorsalColor[0];
  let g = inst.dorsalColor[1];
  let b = inst.dorsalColor[2];

  const absX = Math.abs(lx);
  const chevron = absX > 0.26 && absX < 1.35 && lz > -0.15 + absX * 0.42 && lz < 0.55 + absX * 0.35;
  if (chevron) {
    const edge = Math.sin(clamp((lz - (-0.15 + absX * 0.42)) / 0.70, 0, 1) * Math.PI);
    const m = edge * 0.72;
    r = lerp(r, inst.chevronColor[0], m);
    g = lerp(g, inst.chevronColor[1], m);
    b = lerp(b, inst.chevronColor[2], m);
  }

  // Lateral eye glint near cephalic lobe base
  if (partId === 4 && lz > 1.28 && lz < 1.46 && Math.abs(lx) > 0.43) {
    out.r = 0.06;
    out.g = 0.08;
    out.b = 0.12;
    out.mat = MAT_EYE;
    return;
  }

  out.r = r;
  out.g = g;
  out.b = b;
  out.mat = MAT_SKIN;
}

export function createManta(rng, id, x, y, z) {
  const mesh = buildMantaMesh();
  const isOceanic = rng.chance(0.55);
  return {
    kind: 'manta',
    label: 'Giant Manta Ray',
    id,
    mesh,
    x, y, z,
    vx: 0, vy: 0, vz: 0,
    yaw: rng.range(-0.6, 0.6),
    pitch: 0,
    roll: 0,
    scale: rng.range(0.95, 1.45),
    speed: rng.range(3.2, 4.6),
    phase: rng.range(0, 6.283),
    flapFreq: rng.range(1.65, 2.25),
    turnFreq: rng.range(0.25, 0.48),
    turnAmp: rng.range(0.35, 0.75),
    baseY: y,
    dorsalColor: isOceanic ? [0.18, 0.27, 0.44] : [0.22, 0.30, 0.42],
    chevronColor: [0.74, 0.90, 0.98],
    bellyColor: [0.92, 0.96, 0.99],
  };
}

export function animateManta(inst, time) {
  const { mesh, phase, flapFreq } = inst;
  const { basePos, pos, vertCount } = mesh;
  const t = time * flapFreq + phase;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];

    const absX = Math.abs(bx);
    const wingFactor = clamp((absX - 0.55) / 2.55, 0, 1);
    const wave = Math.sin(t - absX * 1.18 - bz * 0.22);
    const dyWing = wave * Math.pow(wingFactor, 1.25) * 0.92;
    const dxWing = -Math.sign(bx) * Math.abs(wave) * wingFactor * 0.12;

    // Gentle following whip wave on long tail
    let dxTail = 0;
    let dyTail = 0;
    if (bz < -1.25) {
      const tailT = clamp((-bz - 1.25) / 2.55, 0, 1);
      dyTail = Math.sin(t - 2.4 - tailT * 2.2) * tailT * 0.28;
      dxTail = Math.cos(t * 0.7 - tailT * 2.8) * tailT * 0.14;
    }

    pos[i3] = bx + dxWing + dxTail;
    pos[i3 + 1] = by + dyWing + dyTail;
    pos[i3 + 2] = bz;
  }
  recomputeNormals(mesh);
}

export function renderManta(fb, camera, biome, noise, time, inst) {
  animateManta(inst, time);
  renderMesh(fb, camera, biome, noise, time, inst.mesh, inst, mantaShader, {
    entityId: inst.id,
    material: MAT_SKIN,
    doubleSided: false,
    specPower: 26,
    fresnelScale: 1.05,
    receiveCaustics: true,
    instance: inst,
  });
}
