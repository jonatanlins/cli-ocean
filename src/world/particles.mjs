import { createPRNG } from '../core/prng.mjs';
import { MAT_BUBBLE, MAT_GLOW } from '../engine/framebuffer.mjs';
import { renderSphereSprite } from '../engine/rasterizer.mjs';

const BUBBLE_COUNT = 54;
const SNOW_COUNT = 64;
const PLANKTON_COUNT = 56;

const PLANKTON_PALETTE = [
  [0.18, 0.95, 1.15], // Electric cyan
  [0.95, 0.30, 0.92], // Bioluminescent magenta
  [0.25, 1.05, 0.72], // Aqua emerald
  [1.05, 0.82, 0.25], // Golden amber
];

/**
 * 3D parallax particle system managing spiral bubble columns, drifting marine snow,
 * and sparkling bioluminescent plankton around the moving underwater camera.
 */
export class ParticleSystem {
  constructor(seed) {
    this.rng = createPRNG(seed ^ 0x5bd1e995);
    this.particles = [];
    this.initialized = false;
  }

  initAround(camera) {
    this.initialized = true;
    this.particles.length = 0;

    for (let i = 0; i < BUBBLE_COUNT; i++) {
      this.particles.push(this.spawnParticle('bubble', camera, true, i));
    }
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.particles.push(this.spawnParticle('snow', camera, true, i));
    }
    for (let i = 0; i < PLANKTON_COUNT; i++) {
      this.particles.push(this.spawnParticle('plankton', camera, true, i));
    }
  }

  spawnParticle(kind, camera, initialSpread, idx) {
    const zMin = initialSpread ? 2.5 : 32;
    const zMax = initialSpread ? 52 : 54;
    const z = camera.z + this.rng.range(zMin, zMax);
    const pathX = camera.computePathX(z);
    const x = pathX + this.rng.range(-22, 22);
    const y = kind === 'bubble'
      ? camera.y + this.rng.range(-8.5, 4.0)
      : camera.y + this.rng.range(-9.5, 9.5);

    const color = this.rng.pick(PLANKTON_PALETTE);
    return {
      kind,
      id: 450 + idx,
      x,
      y,
      z,
      vy: kind === 'bubble' ? this.rng.range(1.4, 3.2) : this.rng.range(-0.22, 0.14),
      vx: this.rng.range(-0.22, 0.22),
      radius: kind === 'bubble'
        ? this.rng.range(0.08, 0.22)
        : kind === 'plankton'
          ? this.rng.range(0.06, 0.13)
          : this.rng.range(0.04, 0.08),
      phase: this.rng.range(0, 6.283),
      freq: this.rng.range(1.6, 3.8),
      color,
    };
  }

  update(dt, camera, floraProps = null) {
    if (!this.initialized) {
      this.initAround(camera);
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.phase += dt * p.freq;
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(p.phase) * (p.kind === 'bubble' ? 0.55 : 0.18)) * dt;
      p.z += Math.cos(p.phase * 0.7) * 0.15 * dt;

      // Recycle behind camera or high above ceiling
      if (p.z < camera.z + 0.8 || p.y > camera.y + 12.5 || p.y < camera.y - 12.5) {
        const z = p.z < camera.z + 0.8
          ? camera.z + this.rng.range(38, 54)
          : camera.z + this.rng.range(4, 48);

        // Bias some bubbles to rise directly out of hydrothermal vents or reefs
        if (p.kind === 'bubble' && floraProps && floraProps.length > 0 && this.rng.chance(0.38)) {
          const prop = floraProps[this.rng.int(0, floraProps.length - 1)];
          if (prop.z > camera.z + 3 && prop.z < camera.z + 48) {
            p.x = prop.x + this.rng.range(-0.5, 0.5);
            p.y = prop.y + (prop.height ? prop.height * 0.9 : 1.0);
            p.z = prop.z + this.rng.range(-0.5, 0.5);
            continue;
          }
        }

        p.z = z;
        p.x = camera.computePathX(z) + this.rng.range(-22, 22);
        p.y = p.kind === 'bubble'
          ? camera.y - this.rng.range(4.0, 9.0)
          : camera.y + this.rng.range(-8.5, 8.5);
      }
    }
  }

  render(fb, camera, biome, time) {
    const bioIntensity = biome.biolumBoost;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind === 'bubble') {
        renderSphereSprite(fb, camera, biome, p.x, p.y, p.z, p.radius, 0.82, 0.95, 1.05, {
          entityId: p.id,
          material: MAT_BUBBLE,
          bubble: true,
          alpha: 0.92,
        });
      } else if (p.kind === 'plankton') {
        const twinkle = 0.35 + 0.65 * Math.max(0, Math.sin(time * p.freq + p.phase));
        const str = twinkle * (0.35 + 0.85 * bioIntensity);
        if (str < 0.22) continue;
        renderSphereSprite(
          fb, camera, biome, p.x, p.y, p.z, p.radius,
          p.color[0] * str, p.color[1] * str, p.color[2] * str,
          {
            entityId: p.id,
            material: MAT_GLOW,
            additive: true,
            glow: 1.45,
            alpha: 0.78,
          },
        );
      } else {
        // Subtle sunlit marine snow
        renderSphereSprite(
          fb, camera, biome, p.x, p.y, p.z, p.radius,
          biome.sunColor[0] * 0.45, biome.sunColor[1] * 0.50, biome.sunColor[2] * 0.55,
          {
            entityId: 0,
            material: MAT_BUBBLE,
            alpha: 0.42,
          },
        );
      }
    }
  }
}
