import { createPRNG } from '../core/prng.mjs';
import { clamp, lerp } from '../core/math3d.mjs';
import { sampleTerrainHeight } from '../world/terrain.mjs';
import { createManta, renderManta } from './manta.mjs';
import { createTurtle, renderTurtle } from './turtle.mjs';
import { createJellyfish, renderJellyfish } from './jellyfish.mjs';
import { createWhale, renderWhale } from './whale.mjs';
import { createShark, renderShark } from './shark.mjs';
import { createOctopus, renderOctopus } from './octopus.mjs';
import { createFishSchool, updateFishSchool, renderFishSchool } from './fish.mjs';

const HERO_KINDS = ['manta', 'turtle', 'jellyfish', 'shark', 'octopus', 'whale'];

/**
 * Procedural underwater ecology director: populates and recycles hero marine fauna
 * and 3D Boids fish schools along the infinite journey according to biome weights.
 */
export class Ecosystem {
  constructor(seed, biomeDirector, noise) {
    this.rng = createPRNG(seed ^ 0x85ebca6b);
    this.biomeDirector = biomeDirector;
    this.noise = noise;
    this.heroes = [];
    this.schools = [];
    this.nextId = 1000;
    this.initialized = false;
  }

  allocId(span = 1) {
    const id = this.nextId;
    this.nextId += span;
    if (this.nextId > 60000) this.nextId = 1000;
    return id;
  }

  pickHeroKind(biome) {
    const weights = biome.creatureWeights;
    let total = 0;
    for (const k of HERO_KINDS) total += weights[k] || 0;
    if (total <= 0) return 'manta';
    let r = this.rng.next() * total;
    for (const k of HERO_KINDS) {
      r -= weights[k] || 0;
      if (r <= 0) return k;
    }
    return 'manta';
  }

  pickSchoolSpecies(biome) {
    const w = biome.creatureWeights;
    const wReef = w.schoolReef || 0;
    const wPelagic = w.schoolPelagic || 0;
    const wAbyss = w.schoolAbyss || 0;
    const tot = wReef + wPelagic + wAbyss;
    if (tot <= 0) return 'baitball';
    const r = this.rng.next() * tot;
    if (r < wReef) return this.rng.pick(['clownfish', 'bluetang', 'moorish']);
    if (r < wReef + wPelagic) return 'baitball';
    return 'abyssal';
  }

  spawnHeroAt(z, camera, biome, forceKind = null) {
    const kind = forceKind || this.pickHeroKind(biome);
    const pathX = camera.computePathX(z);
    const xOffset = kind === 'whale'
      ? (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(6.5, 13.0)
      : this.rng.range(-12.5, 12.5);
    const x = pathX + xOffset;
    const floorY = sampleTerrainHeight(x, z, biome, this.noise);
    const minClear = kind === 'whale' ? 5.2 : 2.6;
    const y = Math.max(floorY + minClear, camera.y + this.rng.range(-3.8, 4.2));
    const id = this.allocId(1);

    let inst;
    switch (kind) {
      case 'manta': inst = createManta(this.rng, id, x, y, z); break;
      case 'turtle': inst = createTurtle(this.rng, id, x, y, z); break;
      case 'jellyfish': inst = createJellyfish(this.rng, id, x, y, z); break;
      case 'whale': inst = createWhale(this.rng, id, x, y, z); break;
      case 'shark': inst = createShark(this.rng, id, x, y, z); break;
      case 'octopus': inst = createOctopus(this.rng, id, x, y, z); break;
      default: inst = createManta(this.rng, id, x, y, z);
    }

    // Orient creature naturally so it crosses or swims gracefully in view
    inst.baseY = y;
    if (kind === 'jellyfish') {
      inst.yaw = this.rng.range(0, 6.283);
    } else {
      // Cross diagonally across camera path for striking 3D silhouettes
      const towardCenter = Math.atan2(pathX - x, this.rng.range(4, 14));
      inst.yaw = towardCenter + this.rng.range(-0.55, 0.55);
    }

    return inst;
  }

  spawnSchoolAt(z, camera, biome) {
    const species = this.pickSchoolSpecies(biome);
    const pathX = camera.computePathX(z);
    const x = pathX + this.rng.range(-10, 10);
    const floorY = sampleTerrainHeight(x, z, biome, this.noise);
    const y = Math.max(floorY + 2.5, camera.y + this.rng.range(-2.5, 3.0));
    const count = species === 'baitball' ? this.rng.int(18, 26) : this.rng.int(12, 18);
    const id = this.allocId(count + 2);
    return createFishSchool(this.rng, id, species, x, y, z, count);
  }

  initVista(camera, biome) {
    this.initialized = true;
    this.heroes.length = 0;
    this.schools.length = 0;

    // Seed an unforgettable opening frame composition with varied depth layers
    const starterKinds = biome.id === 'abyss'
      ? ['jellyfish', 'jellyfish', 'octopus', 'jellyfish', 'shark', 'jellyfish', 'manta']
      : biome.id === 'pelagic'
        ? ['manta', 'shark', 'whale', 'manta', 'turtle', 'jellyfish', 'shark']
        : biome.id === 'kelp'
          ? ['shark', 'octopus', 'turtle', 'manta', 'jellyfish', 'shark', 'turtle']
          : ['turtle', 'manta', 'octopus', 'jellyfish', 'shark', 'turtle', 'manta'];

    const depths = [11.5, 17.5, 24.5, 31.0, 38.0, 45.0, 52.0];
    for (let i = 0; i < depths.length; i++) {
      this.heroes.push(this.spawnHeroAt(camera.z + depths[i], camera, biome, starterKinds[i]));
    }

    // Add 3 thriving 3D fish schools at staggered distances
    this.schools.push(this.spawnSchoolAt(camera.z + 13.5, camera, biome));
    this.schools.push(this.spawnSchoolAt(camera.z + 27.0, camera, biome));
    this.schools.push(this.spawnSchoolAt(camera.z + 42.0, camera, biome));
  }

  update(dt, camera, biome, time) {
    if (!this.initialized) {
      this.initVista(camera, biome);
    }

    // Update and recycle hero creatures
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];

      if (h.kind === 'jellyfish') {
        const pulseSpeed = h.speed * (0.65 + 0.55 * Math.max(0, Math.sin(time * h.pulseFreq + h.phase)));
        h.y += Math.cos(h.pitch) * pulseSpeed * dt * 0.45;
        h.x += Math.sin(h.yaw) * 0.25 * dt;
        h.z += Math.cos(h.yaw) * 0.25 * dt;
        h.roll = Math.sin(time * 0.6 + h.phase) * 0.14;
      } else {
        // Organic cruising steering & banking
        const turnRate = Math.sin(time * h.turnFreq + h.phase) * h.turnAmp;
        h.yaw += turnRate * dt;
        h.roll = lerp(h.roll, clamp(-turnRate * 0.45, -0.38, 0.38), dt * 3.0);

        const targetY = Math.max(
          sampleTerrainHeight(h.x, h.z, biome, this.noise) + (h.kind === 'whale' ? 4.8 : 2.3),
          h.baseY + Math.sin(time * 0.55 + h.phase) * 1.4,
        );
        const dy = targetY - h.y;
        h.pitch = lerp(h.pitch, clamp(-dy * 0.28, -0.35, 0.35), dt * 2.5);

        const horizSpd = h.speed * Math.cos(h.pitch);
        h.vx = Math.sin(h.yaw) * horizSpd;
        h.vy = -Math.sin(h.pitch) * h.speed;
        h.vz = Math.cos(h.yaw) * horizSpd;

        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.z += h.vz * dt;

        // Keep creatures gently inside the navigable visual corridor
        const pathX = camera.computePathX(h.z);
        if (Math.abs(h.x - pathX) > 19) {
          const backYaw = Math.atan2(pathX - h.x, 8);
          h.yaw = lerp(h.yaw, backYaw, dt * 1.4);
        }

        // Prevent creatures from clipping directly into the camera lens
        const cdx = h.x - camera.x;
        const cdy = h.y - camera.y;
        const cdz = h.z - camera.z;
        const dist = Math.hypot(cdx, cdy, cdz);
        if (dist < 4.5 && dist > 0.01) {
          h.x += (cdx / dist) * 2.5 * dt;
          h.y += (cdy / dist) * 2.5 * dt;
        }
      }

      // Recycle if well behind camera or too far ahead
      if (h.z < camera.z - 5.5 || h.z > camera.z + 82) {
        const spawnZ = camera.z + this.rng.range(48, 70);
        this.heroes[i] = this.spawnHeroAt(spawnZ, camera, biome);
      }
    }

    // Update fish schools (Boids)
    for (let i = 0; i < this.schools.length; i++) {
      const s = this.schools[i];
      updateFishSchool(s, dt, camera, biome, this.noise, this.heroes, time);
      if (s.anchorZ < camera.z - 5 || s.anchorZ > camera.z + 76) {
        const spawnZ = camera.z + this.rng.range(40, 62);
        this.schools[i] = this.spawnSchoolAt(spawnZ, camera, biome);
      }
    }
  }

  render(fb, camera, biome, time) {
    // Opaque pass first: fish schools & opaque hero creatures
    for (let i = 0; i < this.schools.length; i++) {
      renderFishSchool(fb, camera, biome, this.noise, time, this.schools[i]);
    }

    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      if (h.kind === 'jellyfish') continue; // Translucent pass runs last!
      switch (h.kind) {
        case 'manta': renderManta(fb, camera, biome, this.noise, time, h); break;
        case 'turtle': renderTurtle(fb, camera, biome, this.noise, time, h); break;
        case 'whale': renderWhale(fb, camera, biome, this.noise, time, h); break;
        case 'shark': renderShark(fb, camera, biome, this.noise, time, h); break;
        case 'octopus': renderOctopus(fb, camera, biome, this.noise, time, h); break;
      }
    }

    // Translucent/bioluminescent pass after all opaque geometry
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      if (h.kind === 'jellyfish') {
        renderJellyfish(fb, camera, biome, this.noise, time, h);
      }
    }
  }

  getHeroGazeTarget(camera) {
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      const dz = h.z - camera.z;
      if (dz < 6 || dz > 36) continue;
      const lateral = Math.abs(h.x - camera.x);
      if (lateral > 14) continue;
      const weight = h.kind === 'whale' ? 1.8 : 1.0;
      const score = (weight * 20) / (dz + lateral * 0.7);
      if (score > bestScore) {
        bestScore = score;
        best = h;
      }
    }
    return best;
  }

  getNearbyCreatureNames(camera) {
    const names = [];
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      const dz = h.z - camera.z;
      if (dz >= 2 && dz <= 42 && !names.includes(h.label)) {
        names.push(h.label);
        if (names.length >= 3) break;
      }
    }
    if (names.length < 3) {
      for (let i = 0; i < this.schools.length; i++) {
        const s = this.schools[i];
        const dz = s.anchorZ - camera.z;
        if (dz >= 2 && dz <= 42 && !names.includes(s.label)) {
          names.push(s.label);
          if (names.length >= 3) break;
        }
      }
    }
    return names;
  }
}
