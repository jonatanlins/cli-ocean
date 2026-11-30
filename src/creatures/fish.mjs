import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_EYE, MAT_GLOW, MAT_SKIN } from '../engine/framebuffer.mjs';
import { renderMesh, renderSphereSprite } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, buildTaperedTube, mergeParts, recomputeNormals } from './mesh-builder.mjs';
import { sampleTerrainHeight } from '../world/terrain.mjs';

function buildStandardFishMesh(tallRatio = 1.0, banner = false) {
  const parts = [];

  // Compact sculpted fish body (part 0)
  const stations = [
    { z: -0.45, rx: 0.02, ry: 0.05 * tallRatio, yOffset: 0 },
    { z: -0.26, rx: 0.06, ry: 0.14 * tallRatio, yOffset: 0 },
    { z: 0.00, rx: 0.13, ry: 0.24 * tallRatio, yOffset: 0 },
    { z: 0.24, rx: 0.12, ry: 0.20 * tallRatio, yOffset: 0 },
    { z: 0.42, rx: 0.06, ry: 0.11 * tallRatio, yOffset: -0.01 },
    { z: 0.50, rx: 0.01, ry: 0.02 * tallRatio, yOffset: -0.01 },
  ];
  parts.push(buildLoftedBody(stations, 10, 0));

  // Dorsal fin (part 1) - Moorish Idol gets dramatic trailing pennant!
  parts.push(buildAirfoilFin(
    banner ? 5 : 3,
    2,
    (su, cv) => {
      const h = banner ? (0.20 + su * 0.65) : (0.18 * tallRatio + su * 0.16);
      const sweep = banner ? su * 0.55 : su * 0.14;
      const chord = banner ? lerp(0.24, 0.05, su) : (0.26 - su * 0.10);
      return {
        x: 0,
        y: h,
        z: 0.14 - sweep - cv * chord,
        thickness: 0.025,
        nx: 1, ny: 0, nz: 0,
      };
    },
    1, false,
  ));

  // Forked tail fin (part 2)
  parts.push(buildAirfoilFin(
    4,
    2,
    (su, cv) => {
      const y = lerp(-0.20 * tallRatio, 0.20 * tallRatio, su);
      const fork = Math.abs(su - 0.5) * 0.16;
      return {
        x: 0,
        y,
        z: -0.42 - fork - cv * (0.20 - Math.abs(su - 0.5) * 0.08),
        thickness: 0.02,
        nx: 1, ny: 0, nz: 0,
      };
    },
    2, false,
  ));

  // Small pectoral fins (part 3)
  const pecFn = (su, cv) => ({
    x: 0.09 + su * 0.16,
    y: -0.04,
    z: lerp(0.14 - su * 0.12, 0.02 - su * 0.10, cv),
    thickness: 0.018,
    nx: 0, ny: 1, nz: 0,
  });
  parts.push(buildAirfoilFin(2, 2, pecFn, 3, false));
  parts.push(buildAirfoilFin(2, 2, pecFn, 3, true));

  return mergeParts(parts);
}

function buildAnglerFishMesh() {
  const parts = [];
  // Globular abyssal angler body (part 0)
  const stations = [
    { z: -0.65, rx: 0.04, ry: 0.10, yOffset: 0 },
    { z: -0.35, rx: 0.22, ry: 0.28, yOffset: 0 },
    { z: 0.05, rx: 0.42, ry: 0.46, yOffset: 0.02 },
    { z: 0.42, rx: 0.40, ry: 0.42, yOffset: 0.00 },
    { z: 0.68, rx: 0.24, ry: 0.24, yOffset: -0.03 },
    { z: 0.78, rx: 0.03, ry: 0.04, yOffset: -0.03 },
  ];
  parts.push(buildLoftedBody(stations, 12, 0));

  // Tail fin (part 2)
  parts.push(buildAirfoilFin(
    3, 2,
    (su, cv) => ({
      x: 0,
      y: lerp(-0.28, 0.28, su),
      z: -0.60 - cv * 0.32,
      thickness: 0.03,
      nx: 1, ny: 0, nz: 0,
    }),
    2, false,
  ));

  // Curved glowing esca lure stalk arching over head (part 4)
  const lureSpine = [
    { x: 0, y: 0.34, z: 0.35 },
    { x: 0, y: 0.74, z: 0.62 },
    { x: 0, y: 0.62, z: 0.98 },
    { x: 0, y: 0.36, z: 1.12 },
  ];
  parts.push(buildTaperedTube(lureSpine, [0.035, 0.025, 0.020, 0.045], 5, 4));

  return mergeParts(parts);
}

function fishShader(u, v, lx, ly, lz, wnx, wny, wnz, time, fishCtx, partId, out) {
  const sp = fishCtx.species;

  // Eyes near front head
  if (partId === 0 && lz > 0.28 && lz < 0.40 && Math.abs(lx) > 0.06 && ly > 0.01) {
    out.r = 0.04; out.g = 0.05; out.b = 0.06;
    out.mat = MAT_EYE;
    return;
  }

  if (sp === 'clownfish') {
    // Vibrant tangerine-orange with bold black-edged white vertical bands
    const band1 = Math.abs(lz - 0.18) < 0.07;
    const band2 = Math.abs(lz + 0.08) < 0.08;
    const edge1 = Math.abs(lz - 0.18) < 0.095;
    const edge2 = Math.abs(lz + 0.08) < 0.105;
    if (band1 || band2) {
      out.r = 0.96; out.g = 0.97; out.b = 0.99;
    } else if (edge1 || edge2 || partId === 2) {
      out.r = 0.10; out.g = 0.08; out.b = 0.08;
    } else {
      out.r = 1.02; out.g = 0.38; out.b = 0.06;
    }
    out.mat = MAT_SKIN;
  } else if (sp === 'bluetang') {
    // Royal electric blue with black dorsal palette & vivid yellow tail
    if (partId === 2) {
      out.r = 1.02; out.g = 0.88; out.b = 0.10;
    } else if (ly > 0.06 && lz > -0.18 && lz < 0.25) {
      out.r = 0.08; out.g = 0.10; out.b = 0.18;
    } else {
      out.r = 0.12; out.g = 0.45; out.b = 1.02;
    }
    out.mat = MAT_SKIN;
  } else if (sp === 'moorish') {
    // Tall Moorish Idol: crisp black, cream-white, and golden yellow bands + white pennant
    if (partId === 1) {
      out.r = 0.96; out.g = 0.96; out.b = 0.92;
    } else if (lz > 0.14 || (lz > -0.22 && lz < -0.02)) {
      out.r = 0.95; out.g = 0.92; out.b = 0.72;
    } else if (lz > -0.35 && lz <= -0.22) {
      out.r = 0.96; out.g = 0.76; out.b = 0.12;
    } else {
      out.r = 0.07; out.g = 0.07; out.b = 0.10;
    }
    out.mat = MAT_SKIN;
  } else if (sp === 'baitball') {
    // Metallic silver-cyan pelagic schooling fish flashing brightly as they turn
    const dorsal = ly > 0.05 ? 0.65 : 1.0;
    out.r = 0.66 * dorsal;
    out.g = 0.82 * dorsal;
    out.b = 0.95 * dorsal;
    out.mat = MAT_SKIN;
  } else if (sp === 'angler') {
    if (partId === 4 && lz > 0.96) {
      // Glowing cyan-gold esca bait
      out.r = 0.4; out.g = 1.0; out.b = 1.0;
      out.er = 0.55; out.eg = 1.25; out.eb = 1.35;
      out.mat = MAT_GLOW;
    } else {
      out.r = 0.18; out.g = 0.12; out.b = 0.24;
      out.mat = MAT_SKIN;
    }
  } else {
    // Abyssal lanternfish with glowing cyan lateral photophores
    out.r = 0.10; out.g = 0.16; out.b = 0.34;
    const dot = Math.sin(lz * 26) > 0.55 && Math.abs(ly + 0.06) < 0.045;
    if (dot) {
      const tw = 0.65 + 0.35 * Math.sin(time * 4.5 + fishCtx.phase + lz * 12);
      out.er = 0.22 * tw;
      out.eg = 0.98 * tw;
      out.eb = 1.22 * tw;
      out.mat = MAT_GLOW;
    } else {
      out.mat = MAT_SKIN;
    }
  }
}

const ARCHETYPES = {
  clownfish: null,
  bluetang: null,
  moorish: null,
  baitball: null,
  abyssal: null,
  angler: null,
};

function getFishMesh(species) {
  if (!ARCHETYPES.clownfish) {
    ARCHETYPES.clownfish = buildStandardFishMesh(1.05, false);
    ARCHETYPES.bluetang = buildStandardFishMesh(1.18, false);
    ARCHETYPES.moorish = buildStandardFishMesh(1.45, true);
    ARCHETYPES.baitball = buildStandardFishMesh(0.88, false);
    ARCHETYPES.abyssal = buildStandardFishMesh(0.95, false);
    ARCHETYPES.angler = buildAnglerFishMesh();
  }
  return ARCHETYPES[species] || ARCHETYPES.baitball;
}

function animateFishMesh(mesh, time, phase, freq) {
  const { basePos, pos, vertCount } = mesh;
  const t = time * freq + phase;
  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const bx = basePos[i3];
    const by = basePos[i3 + 1];
    const bz = basePos[i3 + 2];
    const tailT = clamp((0.25 - bz) / 0.85, 0, 1);
    const dx = Math.sin(t - tailT * 3.4) * tailT * tailT * 0.14;
    pos[i3] = bx + dx;
    pos[i3 + 1] = by;
    pos[i3 + 2] = bz;
  }
  recomputeNormals(mesh);
}

/**
 * Creates a 3D Boids school of fish cruising along the ocean corridor.
 */
export function createFishSchool(rng, baseId, species, x, y, z, count = 16) {
  const boids = [];
  for (let i = 0; i < count; i++) {
    boids.push({
      id: baseId + i,
      x: x + rng.range(-3.2, 3.2),
      y: y + rng.range(-1.8, 1.8),
      z: z + rng.range(-3.5, 3.5),
      vx: rng.range(-0.6, 0.6),
      vy: rng.range(-0.2, 0.2),
      vz: rng.range(1.6, 3.2),
      yaw: 0,
      pitch: 0,
      roll: 0,
      scale: species === 'baitball' ? rng.range(0.65, 0.95) : rng.range(0.75, 1.20),
      phase: rng.range(0, 6.283),
      species: species === 'abyssal' && i === 0 ? 'angler' : species,
    });
  }

  return {
    kind: 'school',
    species,
    label: species === 'clownfish' ? 'Clownfish School'
      : species === 'bluetang' ? 'Blue Tang School'
        : species === 'moorish' ? 'Moorish Idols'
          : species === 'baitball' ? 'Silver Baitball'
            : 'Abyssal Lanternfish',
    id: baseId,
    anchorX: x,
    anchorY: y,
    anchorZ: z,
    driftVx: rng.range(-0.9, 0.9),
    driftVz: rng.range(2.0, 3.4),
    boids,
    phase: rng.range(0, 6.283),
    maxSpeed: species === 'baitball' ? 4.8 : 3.6,
  };
}

export function updateFishSchool(school, dt, camera, biome, noise, predators, time) {
  const boids = school.boids;
  const n = boids.length;
  if (n === 0) return;

  // Move school anchor smoothly along ocean
  school.anchorX += (school.driftVx + Math.sin(time * 0.45 + school.phase) * 1.1) * dt;
  school.anchorZ += school.driftVz * dt;
  const pathX = camera.computePathX(school.anchorZ);
  // Keep anchor near camera corridor
  school.anchorX = lerp(school.anchorX, pathX + Math.sin(time * 0.28 + school.phase) * 6.5, dt * 0.4);
  const floorY = sampleTerrainHeight(school.anchorX, school.anchorZ, biome, noise);
  school.anchorY = Math.max(floorY + 2.4, camera.y + Math.sin(time * 0.5 + school.phase) * 2.2);

  for (let i = 0; i < n; i++) {
    const b = boids[i];
    let sepX = 0, sepY = 0, sepZ = 0;
    let aliX = 0, aliY = 0, aliZ = 0;
    let cohX = 0, cohY = 0, cohZ = 0;
    let neighbors = 0;

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const o = boids[j];
      const dx = o.x - b.x;
      const dy = o.y - b.y;
      const dz = o.z - b.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 22 && d2 > 1e-5) {
        neighbors++;
        aliX += o.vx; aliY += o.vy; aliZ += o.vz;
        cohX += o.x; cohY += o.y; cohZ += o.z;
        if (d2 < 3.4) {
          const invD = 1 / (d2 + 0.15);
          sepX -= dx * invD;
          sepY -= dy * invD;
          sepZ -= dz * invD;
        }
      }
    }

    let ax = (school.anchorX - b.x) * 0.65;
    let ay = (school.anchorY - b.y) * 0.85;
    let az = (school.anchorZ - b.z) * 0.65;

    if (neighbors > 0) {
      const invN = 1 / neighbors;
      ax += sepX * 3.2 + (aliX * invN - b.vx) * 1.1 + (cohX * invN - b.x) * 0.7;
      ay += sepY * 3.2 + (aliY * invN - b.vy) * 1.1 + (cohY * invN - b.y) * 0.7;
      az += sepZ * 3.2 + (aliZ * invN - b.vz) * 1.1 + (cohZ * invN - b.z) * 0.7;
    }

    // Flee nearby sharks / whales
    for (let p = 0; p < predators.length; p++) {
      const pred = predators[p];
      if (pred.kind !== 'shark' && pred.kind !== 'whale') continue;
      const pdx = b.x - pred.x;
      const pdy = b.y - pred.y;
      const pdz = b.z - pred.z;
      const pd2 = pdx * pdx + pdy * pdy + pdz * pdz;
      if (pd2 < 42 && pd2 > 1e-4) {
        const flee = 14 / (pd2 + 0.8);
        ax += pdx * flee;
        ay += pdy * flee;
        az += pdz * flee;
      }
    }

    b.vx += ax * dt;
    b.vy += ay * dt;
    b.vz += az * dt;

    const spd = Math.hypot(b.vx, b.vy, b.vz) || 1;
    const targetSpd = clamp(spd, 1.4, school.maxSpeed);
    const scaleSpd = targetSpd / spd;
    b.vx *= scaleSpd;
    b.vy *= scaleSpd;
    b.vz *= scaleSpd;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    // Terrain clearance
    const bFloor = sampleTerrainHeight(b.x, b.z, biome, noise) + 1.4;
    if (b.y < bFloor) {
      b.y = bFloor;
      b.vy = Math.abs(b.vy) + 0.5;
    }

    const desiredYaw = Math.atan2(b.vx, b.vz);
    const desiredPitch = -Math.atan2(b.vy, Math.hypot(b.vx, b.vz));
    b.yaw = desiredYaw;
    b.pitch = desiredPitch;
    b.roll = clamp((desiredYaw - b.yaw) * 0.4, -0.35, 0.35);
  }
}

const _fishCtx = { species: 'baitball', phase: 0 };

export function renderFishSchool(fb, camera, biome, noise, time, school) {
  const boids = school.boids;
  const specPow = school.species === 'baitball' ? 44 : 20;

  // Deform each species archetype once per frame for super fast rendering
  const baseSpeciesMesh = getFishMesh(school.species);
  animateFishMesh(baseSpeciesMesh, time, school.phase, school.species === 'baitball' ? 9.5 : 7.2);

  for (let i = 0; i < boids.length; i++) {
    const b = boids[i];
    if (b.z < camera.z + 0.8 || b.z > camera.z + 64) continue;

    const mesh = b.species === 'angler' ? getFishMesh('angler') : baseSpeciesMesh;
    if (b.species === 'angler') {
      animateFishMesh(mesh, time, b.phase, 3.6);
    }

    _fishCtx.species = b.species;
    _fishCtx.phase = b.phase;

    renderMesh(fb, camera, biome, noise, time, mesh, b, fishShader, {
      entityId: b.id,
      material: MAT_SKIN,
      doubleSided: false,
      specPower: specPow,
      fresnelScale: 0.75,
      receiveCaustics: true,
      instance: _fishCtx,
    });

    // Dangling luminous esca lure halo on Abyssal Anglerfish
    if (b.species === 'angler') {
      const lureR = 1.12 * b.scale;
      const lx = b.x + Math.sin(b.yaw) * lureR;
      const ly = b.y + (0.36 + Math.sin(time * 3.5) * 0.05) * b.scale;
      const lz = b.z + Math.cos(b.yaw) * lureR;
      renderSphereSprite(fb, camera, biome, lx, ly, lz, 0.22 * b.scale, 0.45, 1.25, 1.35, {
        entityId: b.id,
        material: MAT_GLOW,
        additive: true,
        glow: 1.9,
        alpha: 0.85,
      });
    }
  }
}
