import { createPRNG } from '../core/prng.mjs';
import { buildBasis, clamp, lerp } from '../core/math3d.mjs';
import { sampleTerrainHeight } from './terrain.mjs';

/**
 * Endless procedural 3D underwater camera gliding along an organic spline
 * with terrain clearance, subtle hero-creature gaze tracking, and gentle manual nudges.
 */
export class UnderwaterCamera {
  constructor(seed) {
    const rng = createPRNG(seed ^ 0x6c8e9cf5);
    this.phaseX1 = rng.range(0, 6.283);
    this.phaseX2 = rng.range(0, 6.283);
    this.phaseY1 = rng.range(0, 6.283);
    this.phaseY2 = rng.range(0, 6.283);

    this.x = 0;
    this.y = 0.8;
    this.z = 0;
    this.speed = 3.8;
    this.speedMultiplier = 1.0;

    this.yawOffset = 0;
    this.pitchOffset = 0;
    this.strafeOffset = 0;

    this.gazeX = 0;
    this.gazeY = 0;
    this.roll = 0;

    this.basis = {
      rx: 1, ry: 0, rz: 0,
      ux: 0, uy: 1, uz: 0,
      fx: 0, fy: 0, fz: 1,
    };

    // Initialize basis immediately
    this.computePathX(0);
    buildBasis(0, 0, 1, 0, this.basis);
  }

  computePathX(z) {
    return (
      Math.sin(z * 0.031 + this.phaseX1) * 5.2 +
      Math.sin(z * 0.013 + this.phaseX2) * 3.4
    );
  }

  computePathY(z) {
    return (
      0.8 +
      Math.sin(z * 0.028 + this.phaseY1) * 1.45 +
      Math.cos(z * 0.014 + this.phaseY2) * 0.85
    );
  }

  nudge(dYaw, dPitch, dStrafe = 0) {
    this.yawOffset = clamp(this.yawOffset + dYaw, -0.65, 0.65);
    this.pitchOffset = clamp(this.pitchOffset + dPitch, -0.42, 0.48);
    this.strafeOffset = clamp(this.strafeOffset + dStrafe, -5.0, 5.0);
  }

  adjustSpeed(delta) {
    this.speedMultiplier = clamp(this.speedMultiplier + delta, 0.4, 2.5);
    return this.speedMultiplier;
  }

  update(dt, biome, noise, heroTarget = null) {
    const step = this.speed * this.speedMultiplier * dt;
    this.z += step;

    // Exponential decay of manual nudges back to serene autopilot
    const decay = Math.exp(-dt * 1.15);
    this.yawOffset *= decay;
    this.pitchOffset *= decay;
    this.strafeOffset *= Math.exp(-dt * 0.55);

    const targetX = this.computePathX(this.z) + this.strafeOffset;
    const floorY = sampleTerrainHeight(targetX, this.z + 4, biome, noise);
    const minSafeY = floorY + 5.0;
    const desiredY = Math.max(minSafeY, this.computePathY(this.z));

    const smooth = 1 - Math.exp(-dt * 2.5);
    this.x = lerp(this.x, targetX, smooth);
    this.y = lerp(this.y, desiredY, smooth);

    // Look ahead along the spline
    const lookZ = this.z + 14.0;
    const lookX = this.computePathX(lookZ) + this.strafeOffset * 0.4;
    const lookFloorY = sampleTerrainHeight(lookX, lookZ, biome, noise);
    const lookY = Math.max(lookFloorY + 3.2, this.computePathY(lookZ) - 0.35);

    // Subtle gaze tracking toward nearby prominent hero creature
    let desiredGazeX = 0;
    let desiredGazeY = 0;
    if (heroTarget) {
      const dz = Math.max(4, heroTarget.z - this.z);
      desiredGazeX = clamp((heroTarget.x - lookX) * 0.16, -2.4, 2.4);
      desiredGazeY = clamp((heroTarget.y - lookY) * 0.14, -1.6, 1.6);
      if (dz > 34) {
        desiredGazeX *= 0.4;
        desiredGazeY *= 0.4;
      }
    }
    const gazeSmooth = 1 - Math.exp(-dt * 1.8);
    this.gazeX = lerp(this.gazeX, desiredGazeX, gazeSmooth);
    this.gazeY = lerp(this.gazeY, desiredGazeY, gazeSmooth);

    let fx = lookX + this.gazeX - this.x;
    let fy = lookY + this.gazeY - this.y;
    let fz = lookZ - this.z;

    // Apply manual yaw & pitch offsets cleanly
    if (Math.abs(this.yawOffset) > 1e-4) {
      const cy = Math.cos(this.yawOffset);
      const sy = Math.sin(this.yawOffset);
      const nfx = fx * cy + fz * sy;
      const nfz = -fx * sy + fz * cy;
      fx = nfx;
      fz = nfz;
    }
    if (Math.abs(this.pitchOffset) > 1e-4) {
      fy += Math.tan(this.pitchOffset) * Math.hypot(fx, fz);
    }

    // Gentle submarine roll into lateral curves
    const curveSlope = (this.computePathX(this.z + 3) - this.computePathX(this.z - 3)) / 6;
    const targetRoll = clamp(-curveSlope * 0.12 - this.yawOffset * 0.08, -0.14, 0.14);
    this.roll = lerp(this.roll, targetRoll, 1 - Math.exp(-dt * 2.0));

    buildBasis(fx, fy, fz, this.roll, this.basis);
  }
}
