import { createPRNG } from '../core/prng.mjs';
import { lerp, smoothstep } from '../core/math3d.mjs';

export const BIOME_ORDER_DEFAULT = ['reef', 'kelp', 'pelagic', 'abyss'];

export const BIOME_DEFS = {
  reef: {
    id: 'reef',
    name: 'Coral Cathedral',
    waterTop: [0.14, 0.72, 0.84],
    waterMid: [0.05, 0.36, 0.56],
    waterDeep: [0.02, 0.14, 0.30],
    fogColor: [0.05, 0.34, 0.54],
    absorb: [0.048, 0.020, 0.011],
    sunDir: [0.28, 0.90, 0.33],
    sunColor: [1.12, 1.04, 0.88],
    sunIntensity: 1.0,
    rimColor: [0.35, 0.95, 1.05],
    rimStrength: 0.72,
    godRayIntensity: 0.95,
    causticStrength: 1.15,
    bounceStrength: 0.42,
    biolumBoost: 0.35,
    surfaceHeight: 16.0,
    terrainDepth: -8.2,
    terrainAmp: 3.4,
    canyonWall: 1.6,
    sandColor: [0.76, 0.69, 0.52],
    rockColor: [0.32, 0.36, 0.40],
    coralDensity: 1.0,
    kelpDensity: 0.12,
    ventDensity: 0.0,
    creatureWeights: {
      turtle: 2.3,
      manta: 1.8,
      shark: 1.0,
      octopus: 1.2,
      jellyfish: 0.9,
      whale: 0.18,
      schoolReef: 3.4,
      schoolPelagic: 0.4,
      schoolAbyss: 0.0,
    },
  },
  kelp: {
    id: 'kelp',
    name: 'Emerald Kelp Canyon',
    waterTop: [0.16, 0.64, 0.58],
    waterMid: [0.04, 0.30, 0.32],
    waterDeep: [0.01, 0.11, 0.15],
    fogColor: [0.04, 0.27, 0.30],
    absorb: [0.052, 0.023, 0.019],
    sunDir: [-0.36, 0.86, 0.36],
    sunColor: [1.02, 1.06, 0.76],
    sunIntensity: 0.85,
    rimColor: [0.46, 0.92, 0.62],
    rimStrength: 0.68,
    godRayIntensity: 0.88,
    causticStrength: 0.72,
    bounceStrength: 0.25,
    biolumBoost: 0.45,
    surfaceHeight: 18.0,
    terrainDepth: -8.8,
    terrainAmp: 4.2,
    canyonWall: 5.8,
    sandColor: [0.48, 0.46, 0.35],
    rockColor: [0.22, 0.28, 0.26],
    coralDensity: 0.22,
    kelpDensity: 1.0,
    ventDensity: 0.0,
    creatureWeights: {
      turtle: 0.8,
      manta: 1.0,
      shark: 2.0,
      octopus: 2.2,
      jellyfish: 1.1,
      whale: 0.2,
      schoolReef: 1.4,
      schoolPelagic: 1.8,
      schoolAbyss: 0.0,
    },
  },
  pelagic: {
    id: 'pelagic',
    name: 'Pelagic Open Blue',
    waterTop: [0.10, 0.54, 0.92],
    waterMid: [0.03, 0.22, 0.55],
    waterDeep: [0.01, 0.06, 0.22],
    fogColor: [0.03, 0.20, 0.50],
    absorb: [0.060, 0.026, 0.010],
    sunDir: [0.16, 0.93, 0.32],
    sunColor: [0.85, 0.96, 1.15],
    sunIntensity: 0.92,
    rimColor: [0.36, 0.82, 1.15],
    rimStrength: 0.88,
    godRayIntensity: 1.05,
    causticStrength: 0.40,
    bounceStrength: 0.10,
    biolumBoost: 0.55,
    surfaceHeight: 22.0,
    terrainDepth: -18.5,
    terrainAmp: 3.2,
    canyonWall: 0.6,
    sandColor: [0.32, 0.36, 0.45],
    rockColor: [0.18, 0.23, 0.34],
    coralDensity: 0.0,
    kelpDensity: 0.0,
    ventDensity: 0.0,
    creatureWeights: {
      turtle: 0.9,
      manta: 2.6,
      shark: 2.5,
      octopus: 0.2,
      jellyfish: 1.4,
      whale: 1.65,
      schoolReef: 0.3,
      schoolPelagic: 3.6,
      schoolAbyss: 0.0,
    },
  },
  abyss: {
    id: 'abyss',
    name: 'Bioluminescent Abyss',
    waterTop: [0.04, 0.09, 0.24],
    waterMid: [0.015, 0.03, 0.11],
    waterDeep: [0.005, 0.008, 0.04],
    fogColor: [0.015, 0.03, 0.11],
    absorb: [0.056, 0.036, 0.017],
    sunDir: [0.08, 0.95, 0.28],
    sunColor: [0.22, 0.36, 0.72],
    sunIntensity: 0.22,
    rimColor: [0.18, 0.88, 1.10],
    rimStrength: 0.95,
    godRayIntensity: 0.18,
    causticStrength: 0.10,
    bounceStrength: 0.18,
    biolumBoost: 1.85,
    surfaceHeight: 35.0,
    terrainDepth: -8.6,
    terrainAmp: 4.5,
    canyonWall: 4.8,
    sandColor: [0.14, 0.15, 0.22],
    rockColor: [0.09, 0.10, 0.16],
    coralDensity: 0.32,
    kelpDensity: 0.0,
    ventDensity: 1.0,
    creatureWeights: {
      turtle: 0.0,
      manta: 0.45,
      shark: 0.65,
      octopus: 1.6,
      jellyfish: 3.8,
      whale: 0.45,
      schoolReef: 0.0,
      schoolPelagic: 0.3,
      schoolAbyss: 3.4,
    },
  },
};

function cloneBiome(b) {
  return {
    id: b.id,
    name: b.name,
    waterTop: [...b.waterTop],
    waterMid: [...b.waterMid],
    waterDeep: [...b.waterDeep],
    fogColor: [...b.fogColor],
    absorb: [...b.absorb],
    sunDir: [...b.sunDir],
    sunColor: [...b.sunColor],
    sunIntensity: b.sunIntensity,
    rimColor: [...b.rimColor],
    rimStrength: b.rimStrength,
    godRayIntensity: b.godRayIntensity,
    causticStrength: b.causticStrength,
    bounceStrength: b.bounceStrength,
    biolumBoost: b.biolumBoost,
    surfaceHeight: b.surfaceHeight,
    terrainDepth: b.terrainDepth,
    terrainAmp: b.terrainAmp,
    canyonWall: b.canyonWall,
    sandColor: [...b.sandColor],
    rockColor: [...b.rockColor],
    coralDensity: b.coralDensity,
    kelpDensity: b.kelpDensity,
    ventDensity: b.ventDensity,
    coralHueShift: 0,
    creatureWeights: { ...b.creatureWeights },
  };
}

function lerpVec3(out, a, b, t) {
  out[0] = lerp(a[0], b[0], t);
  out[1] = lerp(a[1], b[1], t);
  out[2] = lerp(a[2], b[2], t);
}

/**
 * Manages procedural biome ordering, seed-specific color/solar variations,
 * and smooth continuous blending across an infinite underwater journey.
 */
export class BiomeDirector {
  constructor(seed, startBiomeId = null) {
    this.rng = createPRNG(seed ^ 0x243f6a88);
    this.hueShift = this.rng.range(-0.18, 0.18);
    this.sunYawShift = this.rng.range(-0.55, 0.55);

    const ids = [...BIOME_ORDER_DEFAULT];
    this.rng.shuffle(ids);
    if (startBiomeId && BIOME_DEFS[startBiomeId]) {
      const idx = ids.indexOf(startBiomeId);
      if (idx > 0) {
        ids.splice(idx, 1);
        ids.unshift(startBiomeId);
      }
    }

    this.sequence = ids;
    this.variants = {};
    for (const id of ids) {
      const v = cloneBiome(BIOME_DEFS[id]);
      // Subtle per-seed variations in sun angle and aquatic hue so every run is unique
      const sx = v.sunDir[0] + this.sunYawShift * 0.25;
      const sy = v.sunDir[1];
      const sz = v.sunDir[2] + this.rng.range(-0.12, 0.12);
      const sLen = Math.hypot(sx, sy, sz);
      v.sunDir[0] = sx / sLen;
      v.sunDir[1] = sy / sLen;
      v.sunDir[2] = sz / sLen;

      const tintShift = this.rng.range(-0.04, 0.04);
      v.waterMid[1] = Math.max(0.01, v.waterMid[1] + tintShift);
      v.waterTop[1] = Math.max(0.02, v.waterTop[1] + tintShift);
      v.coralHueShift = this.hueShift;
      this.variants[id] = v;
    }

    this.biomeIndex = 0;
    this.stageTime = 0;
    this.stageDuration = 38.0;
    this.blendWindow = 10.0;
    this.manualBlendTimer = -1;
    this.manualBlendDuration = 3.2;

    this.current = cloneBiome(this.variants[this.sequence[0]]);
  }

  getActiveName() {
    return this.current.name;
  }

  nextBiome() {
    if (this.manualBlendTimer >= 0) {
      this.biomeIndex = (this.biomeIndex + 1) % this.sequence.length;
    }
    this.stageTime = 0;
    this.manualBlendTimer = 0;
  }

  update(dt) {
    let tBlend = 0;
    let fromIdx = this.biomeIndex;
    let toIdx = (this.biomeIndex + 1) % this.sequence.length;

    if (this.manualBlendTimer >= 0) {
      this.manualBlendTimer += dt;
      tBlend = smoothstep(0, this.manualBlendDuration, this.manualBlendTimer);
      if (this.manualBlendTimer >= this.manualBlendDuration) {
        this.biomeIndex = toIdx;
        this.manualBlendTimer = -1;
        this.stageTime = 0;
        tBlend = 0;
        fromIdx = this.biomeIndex;
        toIdx = (this.biomeIndex + 1) % this.sequence.length;
      }
    } else {
      this.stageTime += dt;
      const blendStart = this.stageDuration - this.blendWindow;
      if (this.stageTime > blendStart) {
        tBlend = smoothstep(blendStart, this.stageDuration, this.stageTime);
      }
      if (this.stageTime >= this.stageDuration) {
        this.biomeIndex = toIdx;
        this.stageTime = 0;
        tBlend = 0;
        fromIdx = this.biomeIndex;
        toIdx = (this.biomeIndex + 1) % this.sequence.length;
      }
    }

    const a = this.variants[this.sequence[fromIdx]];
    const b = this.variants[this.sequence[toIdx]];
    const c = this.current;

    c.id = tBlend < 0.5 ? a.id : b.id;
    c.name = tBlend < 0.5 ? a.name : b.name;
    c.coralHueShift = this.hueShift;

    lerpVec3(c.waterTop, a.waterTop, b.waterTop, tBlend);
    lerpVec3(c.waterMid, a.waterMid, b.waterMid, tBlend);
    lerpVec3(c.waterDeep, a.waterDeep, b.waterDeep, tBlend);
    lerpVec3(c.fogColor, a.fogColor, b.fogColor, tBlend);
    lerpVec3(c.absorb, a.absorb, b.absorb, tBlend);
    lerpVec3(c.sunDir, a.sunDir, b.sunDir, tBlend);
    const sLen = Math.hypot(c.sunDir[0], c.sunDir[1], c.sunDir[2]) || 1;
    c.sunDir[0] /= sLen; c.sunDir[1] /= sLen; c.sunDir[2] /= sLen;

    lerpVec3(c.sunColor, a.sunColor, b.sunColor, tBlend);
    lerpVec3(c.rimColor, a.rimColor, b.rimColor, tBlend);
    lerpVec3(c.sandColor, a.sandColor, b.sandColor, tBlend);
    lerpVec3(c.rockColor, a.rockColor, b.rockColor, tBlend);

    c.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, tBlend);
    c.rimStrength = lerp(a.rimStrength, b.rimStrength, tBlend);
    c.godRayIntensity = lerp(a.godRayIntensity, b.godRayIntensity, tBlend);
    c.causticStrength = lerp(a.causticStrength, b.causticStrength, tBlend);
    c.bounceStrength = lerp(a.bounceStrength, b.bounceStrength, tBlend);
    c.biolumBoost = lerp(a.biolumBoost, b.biolumBoost, tBlend);
    c.surfaceHeight = lerp(a.surfaceHeight, b.surfaceHeight, tBlend);
    c.terrainDepth = lerp(a.terrainDepth, b.terrainDepth, tBlend);
    c.terrainAmp = lerp(a.terrainAmp, b.terrainAmp, tBlend);
    c.canyonWall = lerp(a.canyonWall, b.canyonWall, tBlend);
    c.coralDensity = lerp(a.coralDensity, b.coralDensity, tBlend);
    c.kelpDensity = lerp(a.kelpDensity, b.kelpDensity, tBlend);
    c.ventDensity = lerp(a.ventDensity, b.ventDensity, tBlend);

    for (const key of Object.keys(c.creatureWeights)) {
      c.creatureWeights[key] = lerp(a.creatureWeights[key], b.creatureWeights[key], tBlend);
    }

    return c;
  }
}
