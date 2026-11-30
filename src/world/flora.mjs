import { createPRNG } from '../core/prng.mjs';
import { hslToRgb } from '../core/color.mjs';
import { clamp, lerp } from '../core/math3d.mjs';
import { MAT_CORAL, MAT_GLOW, MAT_KELP, MAT_ROCK } from '../engine/framebuffer.mjs';
import { renderMesh } from '../engine/rasterizer.mjs';
import { buildAirfoilFin, buildLoftedBody, buildTaperedTube, mergeParts, recomputeNormals } from '../creatures/mesh-builder.mjs';
import { sampleTerrainHeight } from './terrain.mjs';

function buildBranchingCoralMesh(rng) {
  const parts = [];
  const branches = rng.int(4, 6);
  const baseHeight = rng.range(2.2, 3.6);

  for (let b = 0; b < branches; b++) {
    const angle = (b / branches) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const tilt = rng.range(0.32, 0.72);
    const len = baseHeight * rng.range(0.75, 1.15);
    const dx = Math.cos(angle) * tilt;
    const dz = Math.sin(angle) * tilt;

    const spine = [];
    const radii = [];
    const segs = 5;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const curve = Math.sin(t * Math.PI * 0.7) * 0.35;
      spine.push({
        x: dx * t * len + Math.cos(angle + 1.2) * curve,
        y: t * len,
        z: dz * t * len + Math.sin(angle + 1.2) * curve,
      });
      radii.push(lerp(0.28, 0.04, Math.pow(t, 0.75)));
    }
    parts.push(buildTaperedTube(spine, radii, 6, 0));

    // Secondary fork
    if (b % 2 === 0) {
      const forkStart = spine[2];
      const fAngle = angle + rng.range(0.45, 0.95);
      const subSpine = [
        { ...forkStart },
        {
          x: forkStart.x + Math.cos(fAngle) * 0.55,
          y: forkStart.y + 0.75,
          z: forkStart.z + Math.sin(fAngle) * 0.55,
        },
        {
          x: forkStart.x + Math.cos(fAngle) * 0.95,
          y: forkStart.y + 1.45,
          z: forkStart.z + Math.sin(fAngle) * 0.95,
        },
      ];
      parts.push(buildTaperedTube(subSpine, [0.16, 0.11, 0.03], 5, 0));
    }
  }

  return mergeParts(parts);
}

function buildSpongeClusterMesh(rng) {
  const parts = [];
  const tubes = rng.int(3, 5);
  for (let i = 0; i < tubes; i++) {
    const a = (i / tubes) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const ox = i === 0 ? 0 : Math.cos(a) * rng.range(0.45, 0.85);
    const oz = i === 0 ? 0 : Math.sin(a) * rng.range(0.45, 0.85);
    const h = i === 0 ? rng.range(2.2, 3.3) : rng.range(1.2, 2.4);
    const r = rng.range(0.30, 0.46);
    const stations = [
      { z: 0, rx: r * 0.75, ry: r * 0.75, yOffset: 0 },
      { z: h * 0.35, rx: r * 1.15, ry: r * 1.15, yOffset: 0 },
      { z: h * 0.75, rx: r * 1.0, ry: r * 1.0, yOffset: 0 },
      { z: h, rx: r * 0.85, ry: r * 0.85, yOffset: 0 },
      { z: h * 1.01, rx: r * 0.02, ry: r * 0.02, yOffset: 0 },
    ];
    // Rotate lofted tube upright (+Z -> +Y)
    const tube = buildLoftedBody(stations, 8, 1);
    for (let v = 0; v < tube.vertCount; v++) {
      const x = tube.pos[v * 3];
      const y = tube.pos[v * 3 + 1];
      const z = tube.pos[v * 3 + 2];
      tube.pos[v * 3] = x + ox;
      tube.pos[v * 3 + 1] = z;
      tube.pos[v * 3 + 2] = y + oz;
      tube.basePos[v * 3] = tube.pos[v * 3];
      tube.basePos[v * 3 + 1] = tube.pos[v * 3 + 1];
      tube.basePos[v * 3 + 2] = tube.pos[v * 3 + 2];
    }
    recomputeNormals(tube);
    tube.baseNorm.set(tube.norm);
    parts.push(tube);
  }
  return mergeParts(parts);
}

function buildBrainCoralMesh(rng) {
  const rx = rng.range(1.2, 1.9);
  const ry = rng.range(0.85, 1.35);
  const stations = [];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = (t - 0.5) * Math.PI;
    const rad = Math.cos(angle);
    stations.push({
      z: Math.sin(angle) * rx,
      rx: Math.max(0.01, rad * rx),
      ry: Math.max(0.01, rad * ry),
      yOffset: 0,
      flatBottom: 0.7,
    });
  }
  return buildLoftedBody(stations, 12, 2);
}

function buildKelpStalkMesh(rng) {
  const parts = [];
  const height = rng.range(8.5, 13.5);

  // Main flexible stem
  const spine = [];
  const radii = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    spine.push({ x: 0, y: t * height, z: 0 });
    radii.push(lerp(0.14, 0.04, t));
  }
  parts.push(buildTaperedTube(spine, radii, 5, 0));

  // Alternating broad translucent kelp blades
  const leaves = 6;
  for (let l = 0; l < leaves; l++) {
    const tBase = 0.18 + (l / leaves) * 0.76;
    const yBase = tBase * height;
    const side = l % 2 === 0 ? 1 : -1;
    const yawAng = rng.range(-0.5, 0.5);
    const leafLen = rng.range(1.6, 2.5);
    const leafWid = rng.range(0.45, 0.72);

    const blade = buildAirfoilFin(
      4,
      2,
      (su, cv) => {
        const w = Math.sin(su * Math.PI) * leafWid * (1 - su * 0.25);
        const drop = Math.sin(su * Math.PI * 0.8) * 0.25;
        return {
          x: side * su * leafLen * Math.cos(yawAng),
          y: yBase + su * 0.55 - drop,
          z: (cv - 0.5) * w + side * su * leafLen * Math.sin(yawAng) * 0.5,
          thickness: 0.04,
          nx: 0,
          ny: 1,
          nz: 0,
        };
      },
      1,
      false,
    );
    parts.push(blade);
  }

  const merged = mergeParts(parts);
  merged.height = height;
  return merged;
}

function buildVentMesh(rng) {
  const height = rng.range(3.5, 5.4);
  const rBase = rng.range(1.1, 1.65);
  const stations = [
    { z: 0, rx: rBase, ry: rBase, yOffset: 0 },
    { z: height * 0.28, rx: rBase * 0.82, ry: rBase * 0.85, yOffset: 0.08 },
    { z: height * 0.62, rx: rBase * 0.58, ry: rBase * 0.54, yOffset: -0.05 },
    { z: height * 0.90, rx: rBase * 0.42, ry: rBase * 0.42, yOffset: 0 },
    { z: height, rx: rBase * 0.24, ry: rBase * 0.24, yOffset: 0 },
    { z: height * 1.01, rx: 0.02, ry: 0.02, yOffset: 0 },
  ];
  const mesh = buildLoftedBody(stations, 10, 3);
  for (let v = 0; v < mesh.vertCount; v++) {
    const x = mesh.pos[v * 3];
    const y = mesh.pos[v * 3 + 1];
    const z = mesh.pos[v * 3 + 2];
    const crag = 1 + 0.16 * Math.sin(z * 2.5 + x * 3.1) * Math.cos(y * 2.9);
    mesh.pos[v * 3] = x * crag;
    mesh.pos[v * 3 + 1] = z;
    mesh.pos[v * 3 + 2] = y * crag;
    mesh.basePos[v * 3] = mesh.pos[v * 3];
    mesh.basePos[v * 3 + 1] = mesh.pos[v * 3 + 1];
    mesh.basePos[v * 3 + 2] = mesh.pos[v * 3 + 2];
  }
  recomputeNormals(mesh);
  mesh.baseNorm.set(mesh.norm);
  mesh.height = height;
  return mesh;
}

function coralShader(u, v, lx, ly, lz, wnx, wny, wnz, time, prop, partId, out) {
  const tipGlow = clamp((ly - 0.6) * 0.42, 0, 1);
  out.r = clamp(prop.color[0] + tipGlow * 0.16, 0, 1.2);
  out.g = clamp(prop.color[1] + tipGlow * 0.16, 0, 1.2);
  out.b = clamp(prop.color[2] + tipGlow * 0.16, 0, 1.2);
  out.mat = MAT_CORAL;

  if (prop.isBrain) {
    // Labyrinthine brain-coral grooves
    const ridge = Math.sin(lx * 6.5 + Math.cos(lz * 5.5) * 1.6) * Math.cos(lz * 6.2 + ly * 3.5);
    const shade = 0.68 + 0.36 * ridge;
    out.r *= shade;
    out.g *= shade;
    out.b *= shade;
  }

  // Bioluminescent coral polyps in deep/abyssal water
  if (prop.glowStrength > 0.05) {
    const pulse = 0.65 + 0.35 * Math.sin(time * 1.8 + prop.phase + ly * 1.5);
    const gFactor = (0.35 + 0.65 * tipGlow) * prop.glowStrength * pulse;
    out.er = prop.glowColor[0] * gFactor;
    out.eg = prop.glowColor[1] * gFactor;
    out.eb = prop.glowColor[2] * gFactor;
    if (gFactor > 0.35) out.mat = MAT_GLOW;
  }
}

function kelpShader(u, v, lx, ly, lz, wnx, wny, wnz, time, prop, partId, out) {
  const heightNorm = clamp(ly / prop.height, 0, 1);
  const translucent = partId === 1 ? 0.16 : 0;
  out.r = prop.color[0] + heightNorm * 0.14 + translucent;
  out.g = prop.color[1] + heightNorm * 0.22 + translucent * 0.8;
  out.b = prop.color[2] + heightNorm * 0.04;
  out.mat = MAT_KELP;
}

function ventShader(u, v, lx, ly, lz, wnx, wny, wnz, time, prop, partId, out) {
  const hNorm = clamp(ly / prop.height, 0, 1);
  const fissure = Math.sin(lx * 5.2 + ly * 2.8) * Math.cos(lz * 5.4 - ly * 2.2);
  const nearOrifice = hNorm > 0.86;
  out.r = 0.14;
  out.g = 0.13;
  out.b = 0.16;
  out.mat = MAT_ROCK;

  if (nearOrifice || (hNorm > 0.45 && fissure > 0.56)) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 2.8 + prop.phase + ly * 2.0);
    const glow = (nearOrifice ? 1.15 : 0.65) * pulse;
    out.er = 1.25 * glow;
    out.eg = 0.42 * glow;
    out.eb = 0.08 * glow;
    out.mat = MAT_GLOW;
  }
}

/**
 * Streaming procedural underwater flora & hydrothermal vent system.
 * Props spawn in scenic left/right corridors ahead of the camera and recycle seamlessly.
 */
export class FloraSystem {
  constructor(seed, noise) {
    this.rng = createPRNG(seed ^ 0x9e3779b9);
    this.noise = noise;

    // Pre-build reusable mesh archetypes per seed
    this.coralMeshes = [
      buildBranchingCoralMesh(this.rng),
      buildBranchingCoralMesh(this.rng),
      buildSpongeClusterMesh(this.rng),
      buildBrainCoralMesh(this.rng),
    ];
    this.kelpMeshes = [
      buildKelpStalkMesh(this.rng),
      buildKelpStalkMesh(this.rng),
    ];
    this.ventMesh = buildVentMesh(this.rng);

    this.props = [];
    this.nextEntityId = 20;
    this.initialized = false;
  }

  ensurePopulated(camera, biome) {
    if (!this.initialized) {
      this.initialized = true;
      for (let i = 0; i < 32; i++) {
        const z = camera.z + 6 + (i / 32) * 78;
        this.props.push(this.createProp(z, camera, biome, i));
      }
      return;
    }

    for (let i = 0; i < this.props.length; i++) {
      if (this.props[i].z < camera.z - 6) {
        const z = camera.z + this.rng.range(64, 88);
        this.props[i] = this.createProp(z, camera, biome, i);
      }
    }
  }

  createProp(z, camera, biome, slotIdx) {
    const side = (slotIdx % 2 === 0 ? 1 : -1) * (this.rng.chance(0.85) ? 1 : -1);
    const pathX = camera.computePathX(z);
    const offsetX = this.rng.range(4.8, 22.0) * side;
    const x = pathX + offsetX;
    const y = sampleTerrainHeight(x, z, biome, this.noise) - 0.15;

    // Pick prop kind based on active biome densities
    const wCoral = biome.coralDensity + 0.05;
    const wKelp = biome.kelpDensity;
    const wVent = biome.ventDensity;
    const total = wCoral + wKelp + wVent;
    const roll = this.rng.next() * total;

    const rgb = { r: 0, g: 0, b: 0 };
    const entityId = 20 + (slotIdx % 400);

    if (roll < wVent && wVent > 0.05) {
      return {
        kind: 'vent',
        entityId,
        mesh: this.ventMesh,
        x, y, z,
        yaw: this.rng.range(0, 6.283),
        scale: this.rng.range(0.9, 1.35),
        height: this.ventMesh.height,
        phase: this.rng.range(0, 6.283),
        color: [0.16, 0.14, 0.18],
      };
    }

    if (roll < wVent + wKelp && wKelp > 0.05) {
      const mesh = this.rng.pick(this.kelpMeshes);
      const h = (0.24 + this.rng.range(-0.04, 0.05)) % 1;
      hslToRgb(h, 0.65, 0.34, rgb);
      return {
        kind: 'kelp',
        entityId,
        mesh,
        x, y, z,
        yaw: this.rng.range(0, 6.283),
        scale: this.rng.range(0.85, 1.25),
        height: mesh.height,
        phase: this.rng.range(0, 6.283),
        color: [rgb.r, rgb.g, rgb.b],
      };
    }

    // Vibrant coral / sponge cluster with seed-harmonized hues
    const meshIdx = this.rng.int(0, this.coralMeshes.length - 1);
    const mesh = this.coralMeshes[meshIdx];
    const baseHues = [0.96, 0.06, 0.84, 0.50, 0.13]; // Coral pink, tangerine, violet, teal, gold
    const hue = (this.rng.pick(baseHues) + biome.coralHueShift + this.rng.range(-0.03, 0.03) + 1) % 1;
    hslToRgb(hue, this.rng.range(0.72, 0.92), this.rng.range(0.50, 0.64), rgb);

    const gHue = (hue + 0.45) % 1;
    const gCol = { r: 0, g: 0, b: 0 };
    hslToRgb(gHue, 0.95, 0.62, gCol);

    return {
      kind: 'coral',
      entityId,
      mesh,
      isBrain: meshIdx === 3,
      x, y, z,
      yaw: this.rng.range(0, 6.283),
      scale: this.rng.range(0.85, 1.45),
      phase: this.rng.range(0, 6.283),
      color: [rgb.r, rgb.g, rgb.b],
      glowColor: [gCol.r, gCol.g, gCol.b],
      glowStrength: biome.biolumBoost > 0.9 ? this.rng.range(0.45, 0.95) : 0,
    };
  }

  render(fb, camera, biome, time) {
    this.ensurePopulated(camera, biome);

    // Deform shared kelp archetypes smoothly by current wave before drawing
    for (let k = 0; k < this.kelpMeshes.length; k++) {
      const km = this.kelpMeshes[k];
      const basePos = km.basePos;
      const pos = km.pos;
      const invH = 1 / km.height;
      const phase = k * 1.9;
      for (let v = 0; v < km.vertCount; v++) {
        const i3 = v * 3;
        const bx = basePos[i3];
        const by = basePos[i3 + 1];
        const bz = basePos[i3 + 2];
        const hNorm = clamp(by * invH, 0, 1);
        const swayAmt = hNorm * hNorm * 1.15;
        const waveX = Math.sin(time * 1.35 + by * 0.42 + phase) * swayAmt;
        const waveZ = Math.cos(time * 1.05 + by * 0.36 + phase * 1.4) * swayAmt * 0.7;
        pos[i3] = bx + waveX;
        pos[i3 + 1] = by;
        pos[i3 + 2] = bz + waveZ;
      }
      recomputeNormals(km);
    }

    const xform = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.z < camera.z + 0.5 || p.z > camera.z + 86) continue;
      if (p.kind === 'kelp' && biome.kelpDensity < 0.04) continue;
      if (p.kind === 'vent' && biome.ventDensity < 0.04) continue;

      xform.x = p.x;
      xform.y = p.y;
      xform.z = p.z;
      xform.yaw = p.yaw;
      xform.scale = p.scale;

      if (p.kind === 'kelp') {
        renderMesh(fb, camera, biome, this.noise, time, p.mesh, xform, kelpShader, {
          entityId: p.entityId,
          material: MAT_KELP,
          doubleSided: true,
          specPower: 10,
          fresnelScale: 0.75,
          receiveCaustics: true,
          instance: p,
        });
      } else if (p.kind === 'vent') {
        renderMesh(fb, camera, biome, this.noise, time, p.mesh, xform, ventShader, {
          entityId: p.entityId,
          material: MAT_ROCK,
          doubleSided: false,
          specPower: 8,
          fresnelScale: 0.35,
          receiveCaustics: false,
          instance: p,
        });
      } else {
        renderMesh(fb, camera, biome, this.noise, time, p.mesh, xform, coralShader, {
          entityId: p.entityId,
          material: MAT_CORAL,
          doubleSided: false,
          specPower: 18,
          fresnelScale: 0.65,
          receiveCaustics: true,
          instance: p,
        });
      }
    }
  }
}
