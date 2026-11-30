import { clamp } from '../core/math3d.mjs';
import { applyBeerLambert } from '../core/color.mjs';
import { FAR_PLANE, MAT_WATER } from './framebuffer.mjs';

/**
 * Renders the underwater ocean backdrop (depth gradient, Snell's surface ripples,
 * and volumetric parallax god-rays) into the 2x2 supersampled framebuffer.
 * Evaluated per terminal cell with subpixel vertical shading for high frame rates.
 */
export function renderWaterBackdrop(fb, camera, biome, noise, time) {
  const { cols, rows, W, zBuf, rBuf, gBuf, bBuf, nxBuf, nyBuf, nzBuf, idBuf, matBuf } = fb;
  const { halfW, halfH, fx, fy, basis } = {
    halfW: fb.halfW,
    halfH: fb.halfH,
    fx: fb.fx,
    fy: fb.fy,
    basis: camera.basis,
  };

  zBuf.fill(FAR_PLANE);
  idBuf.fill(0);
  matBuf.fill(MAT_WATER);
  nxBuf.fill(0);
  nyBuf.fill(0);
  nzBuf.fill(-1);

  const rx = basis.rx;
  const ry = basis.ry;
  const rz = basis.rz;
  const ux = basis.ux;
  const uy = basis.uy;
  const uz = basis.uz;
  const ffx = basis.fx;
  const ffy = basis.fy;
  const ffz = basis.fz;

  const sunX = biome.sunDir[0];
  const sunY = biome.sunDir[1];
  const sunZ = biome.sunDir[2];
  const sunColR = biome.sunColor[0];
  const sunColG = biome.sunColor[1];
  const sunColB = biome.sunColor[2];

  const topR = biome.waterTop[0];
  const topG = biome.waterTop[1];
  const topB = biome.waterTop[2];
  const midR = biome.waterMid[0];
  const midG = biome.waterMid[1];
  const midB = biome.waterMid[2];
  const deepR = biome.waterDeep[0];
  const deepG = biome.waterDeep[1];
  const deepB = biome.waterDeep[2];

  const godRayStrength = biome.godRayIntensity;
  const invFx = 1 / fx;
  const invFy = 1 / fy;

  const camX = camera.x;
  const camY = camera.y;
  const camZ = camera.z;
  const surfaceY = camY + biome.surfaceHeight;
  const sunSlopeX = sunX / Math.max(0.25, sunY);
  const sunSlopeZ = sunZ / Math.max(0.25, sunY);

  const subStepY = invFy;
  const tFlow = time * 0.55;

  for (let cy = 0; cy < rows; cy++) {
    const syTop = cy * 2;
    const syMid = syTop + 0.5;
    const syBot = syTop + 1;
    const rowTop = syTop * W;
    const rowBot = syBot * W;

    const ryMid = (halfH - syMid) * invFy;

    for (let cx = 0; cx < cols; cx++) {
      const sxMid = cx * 2 + 0.5;
      const rxMid = (sxMid - halfW) * invFx;

      // World ray direction through cell center
      const dxRaw = rxMid * rx + ryMid * ux + ffx;
      const dyRaw = rxMid * ry + ryMid * uy + ffy;
      const dzRaw = rxMid * rz + ryMid * uz + ffz;
      const invLen = 1 / Math.hypot(dxRaw, dyRaw, dzRaw);
      const dx = dxRaw * invLen;
      const dy = dyRaw * invLen;
      const dz = dzRaw * invLen;

      // Vertical gradient: above horizon -> top/mid, below -> mid/deep
      let baseR;
      let baseG;
      let baseB;
      if (dy >= 0) {
        const u = clamp(dy * 1.35, 0, 1);
        const t = Math.sqrt(u) * (0.45 + 0.55 * u);
        baseR = midR + (topR - midR) * t;
        baseG = midG + (topG - midG) * t;
        baseB = midB + (topB - midB) * t;
      } else {
        const u = clamp(-dy * 1.45, 0, 1);
        const t = Math.sqrt(u) * (0.45 + 0.55 * u);
        baseR = midR + (deepR - midR) * t;
        baseG = midG + (deepG - midG) * t;
        baseB = midB + (deepB - midB) * t;
      }

      // Forward scattering around underwater sun direction
      const sunCos = clamp(dx * sunX + dy * sunY + dz * sunZ, -1, 1);
      const sf = sunCos > 0 ? sunCos : 0;
      const sunForward = sf * sf * sf;
      const sh = sunCos * 0.5 + 0.5;
      const sunHalo = sh * sh * Math.sqrt(sh);

      baseR += sunColR * (sunForward * 0.24 + sunHalo * 0.05) * (0.25 + godRayStrength * 0.75);
      baseG += sunColG * (sunForward * 0.26 + sunHalo * 0.06) * (0.25 + godRayStrength * 0.75);
      baseB += sunColB * (sunForward * 0.22 + sunHalo * 0.07) * (0.25 + godRayStrength * 0.75);

      // Volumetric parallax god rays (3 depth slices projected along sun vector)
      if (godRayStrength > 0.02 && dy > -0.62) {
        let shaft = 0;
        // Slice d = 14
        let px = camX + dx * 14;
        let py = camY + dy * 14;
        let pz = camZ + dz * 14;
        let up = surfaceY - py;
        let sx1 = (px + up * sunSlopeX) * 0.13;
        let sz1 = (pz + up * sunSlopeZ) * 0.13;
        const g1 = Math.sin(sx1 * 1.45 + sz1 * 0.9 + tFlow) * Math.cos(sx1 * 0.8 - sz1 * 1.35 - tFlow * 0.7);
        shaft += Math.max(0, g1) * 0.48;

        // Slice d = 30
        px = camX + dx * 30;
        py = camY + dy * 30;
        pz = camZ + dz * 30;
        up = surfaceY - py;
        sx1 = (px + up * sunSlopeX) * 0.11;
        sz1 = (pz + up * sunSlopeZ) * 0.11;
        const g2 = Math.sin(sx1 * 1.2 - sz1 * 1.1 + tFlow * 0.85) * Math.sin(sx1 * 1.6 + sz1 * 0.65 + 1.3);
        shaft += Math.max(0, g2) * 0.58;

        // Slice d = 52
        px = camX + dx * 52;
        py = camY + dy * 52;
        pz = camZ + dz * 52;
        up = surfaceY - py;
        sx1 = (px + up * sunSlopeX) * 0.095;
        sz1 = (pz + up * sunSlopeZ) * 0.095;
        const g3 = Math.cos(sx1 * 1.15 + sz1 * 1.25 - tFlow * 0.65);
        shaft += Math.max(0, g3) * 0.36;

        const verticalFade = clamp((dy + 0.62) * 1.1, 0, 1);
        const rayBoost = shaft * godRayStrength * verticalFade * (0.35 + 0.65 * sunHalo);
        baseR += sunColR * rayBoost * 0.42;
        baseG += sunColG * rayBoost * 0.50;
        baseB += sunColB * rayBoost * 0.46;
      }

      // Snell's window surface shimmer when looking upward
      if (dy > 0.18) {
        const surfDist = clamp((surfaceY - camY) / Math.max(0.18, dy), 2, 70);
        const wx = camX + dx * surfDist;
        const wz = camZ + dz * surfDist;
        const ripple = noise.caustic2D(wx * 0.18, wz * 0.18, time * 0.85);
        const snell = clamp((dy - 0.18) / 0.55, 0, 1);
        const surfStrength = ripple * snell * snell * (0.2 + 0.8 * godRayStrength);
        baseR += sunColR * surfStrength * 0.55;
        baseG += sunColG * surfStrength * 0.65;
        baseB += sunColB * surfStrength * 0.60;
      }

      // Apply subtle subpixel vertical micro-gradient for smooth halfblock / SSAA borders
      const gradDelta = subStepY * 0.22;
      const rTop = baseR + gradDelta * (topR - deepR) * 0.4;
      const gTop = baseG + gradDelta * (topG - deepG) * 0.4;
      const bTop = baseB + gradDelta * (topB - deepB) * 0.4;
      const rBot = Math.max(0, baseR - gradDelta * (topR - deepR) * 0.4);
      const gBot = Math.max(0, baseG - gradDelta * (topG - deepG) * 0.4);
      const bBot = Math.max(0, baseB - gradDelta * (topB - deepB) * 0.4);

      const x0 = cx * 2;
      const iTL = rowTop + x0;
      const iTR = iTL + 1;
      const iBL = rowBot + x0;
      const iBR = iBL + 1;

      rBuf[iTL] = rTop;
      gBuf[iTL] = gTop;
      bBuf[iTL] = bTop;
      rBuf[iTR] = rTop;
      gBuf[iTR] = gTop;
      bBuf[iTR] = bTop;

      rBuf[iBL] = rBot;
      gBuf[iBL] = gBot;
      bBuf[iBL] = bBot;
      rBuf[iBR] = rBot;
      gBuf[iBR] = gBot;
      bBuf[iBR] = bBot;
    }
  }
}

const _fogTmp = { r: 0, g: 0, b: 0 };

/**
 * Full underwater fragment shading: directional sunlight, hemisphere ambient,
 * seabed bounce light, projected caustics, Fresnel rim lighting, Blinn-Phong
 * speculars, emissive bioluminescence, and spectral Beer-Lambert distance fog.
 */
export function shadeSurface(
  albedoR,
  albedoG,
  albedoB,
  emitR,
  emitG,
  emitB,
  wx,
  wy,
  wz,
  wnx,
  wny,
  wnz,
  viewDirX,
  viewDirY,
  viewDirZ,
  dist,
  biome,
  noise,
  time,
  specPower,
  fresnelScale,
  receiveCaustics,
  out,
) {
  const sunX = biome.sunDir[0];
  const sunY = biome.sunDir[1];
  const sunZ = biome.sunDir[2];

  // Directional sun diffuse + soft wrap lighting so shadow sides keep rich 3D readability
  const ndotl = wnx * sunX + wny * sunY + wnz * sunZ;
  const wrapDiff = clamp((ndotl + 0.25) / 1.25, 0, 1);
  const directDiff = Math.max(0, ndotl);

  // Hemisphere sky/floor ambient + upward sand bounce
  const hemi = wny * 0.5 + 0.5;
  const bounce = Math.max(0, -wny) * biome.bounceStrength;

  // Projected dancing caustics onto upward-facing surfaces
  let caustic = 0;
  if (receiveCaustics && biome.causticStrength > 0.01 && wny > -0.15) {
    const upFactor = clamp((wny + 0.15) * 0.9, 0, 1);
    const depthAtten = Math.exp(-Math.max(0, -wy + 4) * 0.038);
    caustic = noise.caustic2D(wx * 0.24, wz * 0.24, time) * upFactor * biome.causticStrength * depthAtten;
  }

  const sunFloor = 0.12 + 0.14 * biome.sunIntensity;
  const ambR = biome.waterDeep[0] * (0.34 + 0.36 * hemi) + biome.waterMid[0] * 0.45 + sunFloor * 0.45;
  const ambG = biome.waterDeep[1] * (0.34 + 0.36 * hemi) + biome.waterMid[1] * 0.50 + sunFloor * 0.65;
  const ambB = biome.waterDeep[2] * (0.34 + 0.36 * hemi) + biome.waterMid[2] * 0.55 + sunFloor * 0.85;

  const lightR = ambR + biome.sunColor[0] * (wrapDiff * 0.85 + caustic * 0.95) + biome.sandColor[0] * bounce;
  const lightG = ambG + biome.sunColor[1] * (wrapDiff * 0.90 + caustic * 1.05) + biome.sandColor[1] * bounce;
  const lightB = ambB + biome.sunColor[2] * (wrapDiff * 0.88 + caustic * 0.95) + biome.sandColor[2] * bounce;

  let r = albedoR * lightR;
  let g = albedoG * lightG;
  let b = albedoB * lightB;

  // Blinn-Phong specular highlight (viewDir points from surface to camera)
  const ndotv = clamp(wnx * viewDirX + wny * viewDirY + wnz * viewDirZ, 0, 1);
  if (specPower > 0 && directDiff > 0) {
    let hx = sunX + viewDirX;
    let hy = sunY + viewDirY;
    let hz = sunZ + viewDirZ;
    const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz);
    if (hLen > 1e-6) {
      const invH = 1 / hLen;
      hx *= invH;
      hy *= invH;
      hz *= invH;
      const ndoth = Math.max(0, wnx * hx + wny * hy + wnz * hz);
      const spec = Math.pow(ndoth, specPower) * (0.24 + 0.36 * biome.sunIntensity);
      r += biome.sunColor[0] * spec;
      g += biome.sunColor[1] * spec;
      b += biome.sunColor[2] * spec;
    }
  }

  // Fresnel rim lighting separates curved 3D bodies sharply against the water
  if (fresnelScale > 0) {
    const omv = 1 - ndotv;
    const fresnel = omv * omv * Math.sqrt(omv) * biome.rimStrength * fresnelScale;
    r += biome.rimColor[0] * fresnel;
    g += biome.rimColor[1] * fresnel;
    b += biome.rimColor[2] * fresnel;
  }

  // Emissive bioluminescence (amplified in deep/abyssal waters)
  const bio = biome.biolumBoost;
  r += emitR * bio;
  g += emitG * bio;
  b += emitB * bio;

  // Spectral Beer-Lambert absorption & underwater fog
  applyBeerLambert(
    r,
    g,
    b,
    dist,
    biome.absorb[0],
    biome.absorb[1],
    biome.absorb[2],
    biome.fogColor[0],
    biome.fogColor[1],
    biome.fogColor[2],
    _fogTmp,
  );

  out.r = _fogTmp.r;
  out.g = _fogTmp.g;
  out.b = _fogTmp.b;
  return out;
}
