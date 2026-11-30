import { clamp } from '../core/math3d.mjs';
import { applyBeerLambert } from '../core/color.mjs';
import { FAR_PLANE, NEAR_PLANE, MAT_BUBBLE, MAT_SKIN } from './framebuffer.mjs';
import { shadeSurface } from './lighting.mjs';

const INITIAL_VERT_CAP = 8192;

// Pre-allocated vertex transformation buffers
let vCap = INITIAL_VERT_CAP;
let bufVx = new Float32Array(vCap);
let bufVy = new Float32Array(vCap);
let bufVz = new Float32Array(vCap);
let bufWx = new Float32Array(vCap);
let bufWy = new Float32Array(vCap);
let bufWz = new Float32Array(vCap);
let bufWnx = new Float32Array(vCap);
let bufWny = new Float32Array(vCap);
let bufWnz = new Float32Array(vCap);
let bufVnx = new Float32Array(vCap);
let bufVny = new Float32Array(vCap);
let bufVnz = new Float32Array(vCap);
let bufU = new Float32Array(vCap);
let bufV = new Float32Array(vCap);
let bufLx = new Float32Array(vCap);
let bufLy = new Float32Array(vCap);
let bufLz = new Float32Array(vCap);

function ensureVertexCapacity(needed) {
  if (needed <= vCap) return;
  while (vCap < needed) vCap *= 2;
  bufVx = new Float32Array(vCap);
  bufVy = new Float32Array(vCap);
  bufVz = new Float32Array(vCap);
  bufWx = new Float32Array(vCap);
  bufWy = new Float32Array(vCap);
  bufWz = new Float32Array(vCap);
  bufWnx = new Float32Array(vCap);
  bufWny = new Float32Array(vCap);
  bufWnz = new Float32Array(vCap);
  bufVnx = new Float32Array(vCap);
  bufVny = new Float32Array(vCap);
  bufVnz = new Float32Array(vCap);
  bufU = new Float32Array(vCap);
  bufV = new Float32Array(vCap);
  bufLx = new Float32Array(vCap);
  bufLy = new Float32Array(vCap);
  bufLz = new Float32Array(vCap);
}

// Reusable clipped vertex slots (at most 4 vertices after clipping a triangle against 1 plane)
function makeClipVert() {
  return {
    vx: 0, vy: 0, vz: 0,
    wx: 0, wy: 0, wz: 0,
    wnx: 0, wny: 0, wnz: 0,
    vnx: 0, vny: 0, vnz: 0,
    u: 0, v: 0,
    lx: 0, ly: 0, lz: 0,
    sx: 0, sy: 0, invZ: 0,
  };
}

const cv0 = makeClipVert();
const cv1 = makeClipVert();
const cv2 = makeClipVert();
const cvA = makeClipVert();
const cvB = makeClipVert();

const _matOut = {
  r: 1,
  g: 1,
  b: 1,
  er: 0,
  eg: 0,
  eb: 0,
  alpha: 1,
  mat: -1,
};

const _shadeOut = { r: 0, g: 0, b: 0 };
const _fogSprite = { r: 0, g: 0, b: 0 };

function loadVert(idx, out) {
  out.vx = bufVx[idx];
  out.vy = bufVy[idx];
  out.vz = bufVz[idx];
  out.wx = bufWx[idx];
  out.wy = bufWy[idx];
  out.wz = bufWz[idx];
  out.wnx = bufWnx[idx];
  out.wny = bufWny[idx];
  out.wnz = bufWnz[idx];
  out.vnx = bufVnx[idx];
  out.vny = bufVny[idx];
  out.vnz = bufVnz[idx];
  out.u = bufU[idx];
  out.v = bufV[idx];
  out.lx = bufLx[idx];
  out.ly = bufLy[idx];
  out.lz = bufLz[idx];
}

function interpNear(inV, outV, dst) {
  const t = (NEAR_PLANE - inV.vz) / (outV.vz - inV.vz);
  dst.vx = inV.vx + (outV.vx - inV.vx) * t;
  dst.vy = inV.vy + (outV.vy - inV.vy) * t;
  dst.vz = NEAR_PLANE;
  dst.wx = inV.wx + (outV.wx - inV.wx) * t;
  dst.wy = inV.wy + (outV.wy - inV.wy) * t;
  dst.wz = inV.wz + (outV.wz - inV.wz) * t;
  dst.wnx = inV.wnx + (outV.wnx - inV.wnx) * t;
  dst.wny = inV.wny + (outV.wny - inV.wny) * t;
  dst.wnz = inV.wnz + (outV.wnz - inV.wnz) * t;
  dst.vnx = inV.vnx + (outV.vnx - inV.vnx) * t;
  dst.vny = inV.vny + (outV.vny - inV.vny) * t;
  dst.vnz = inV.vnz + (outV.vnz - inV.vnz) * t;
  dst.u = inV.u + (outV.u - inV.u) * t;
  dst.v = inV.v + (outV.v - inV.v) * t;
  dst.lx = inV.lx + (outV.lx - inV.lx) * t;
  dst.ly = inV.ly + (outV.ly - inV.ly) * t;
  dst.lz = inV.lz + (outV.lz - inV.lz) * t;
}

function projectVert(vert, halfW, halfH, fx, fy) {
  const invZ = 1 / vert.vz;
  vert.invZ = invZ;
  vert.sx = halfW + vert.vx * fx * invZ;
  vert.sy = halfH - vert.vy * fy * invZ;
}

/**
 * Software 3D triangle rasterizer with near-plane clipping, perspective-correct
 * barycentric interpolation, procedural shaders, opaque Z-buffer & translucent passes.
 */
export function renderMesh(fb, camera, biome, noise, time, mesh, transform, shaderFn, options = {}) {
  const vertCount = mesh.vertCount;
  const triCount = mesh.triCount;
  if (vertCount === 0 || triCount === 0) return;

  const scale = transform.scale !== undefined ? transform.scale : 1;
  const tx = transform.x || 0;
  const ty = transform.y || 0;
  const tz = transform.z || 0;

  // Bounding sphere frustum & distance culling
  const basis = camera.basis;
  const relCx = tx - camera.x;
  const relCy = ty - camera.y;
  const relCz = tz - camera.z;
  const boundR = (mesh.boundRadius || 4) * scale;

  const centerVz = relCx * basis.fx + relCy * basis.fy + relCz * basis.fz;
  if (centerVz + boundR < NEAR_PLANE || centerVz - boundR > FAR_PLANE) return;

  if (!options.skipFrustumXY && centerVz > boundR + 1.0) {
    const centerVx = relCx * basis.rx + relCy * basis.ry + relCz * basis.rz;
    const centerVy = relCx * basis.ux + relCy * basis.uy + relCz * basis.uz;
    const maxScreenHalfX = (fb.halfW / fb.fx) * (centerVz + boundR) + boundR * 1.15;
    const maxScreenHalfY = (fb.halfH / fb.fy) * (centerVz + boundR) + boundR * 1.15;
    if (Math.abs(centerVx) > maxScreenHalfX || Math.abs(centerVy) > maxScreenHalfY) {
      return;
    }
  }

  ensureVertexCapacity(vertCount);

  // Build model rotation matrix (Yaw -> Pitch -> Roll in creature space, or identity for world meshes)
  const yaw = transform.yaw || 0;
  const pitch = transform.pitch || 0;
  const roll = transform.roll || 0;

  let m00 = 1, m01 = 0, m02 = 0;
  let m10 = 0, m11 = 1, m12 = 0;
  let m20 = 0, m21 = 0, m22 = 1;

  if (yaw !== 0 || pitch !== 0 || roll !== 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    // Rotation Y(yaw) * X(pitch) * Z(roll)
    m00 = cy * cr + sy * sp * sr;
    m01 = -cy * sr + sy * sp * cr;
    m02 = sy * cp;
    m10 = cp * sr;
    m11 = cp * cr;
    m12 = -sp;
    m20 = -sy * cr + cy * sp * sr;
    m21 = sy * sr + cy * sp * cr;
    m22 = cy * cp;
  }

  const pos = mesh.pos;
  const norm = mesh.norm;
  const uvs = mesh.uvs;
  const partIds = mesh.partIds;

  const camX = camera.x;
  const camY = camera.y;
  const camZ = camera.z;

  const brx = basis.rx, bry = basis.ry, brz = basis.rz;
  const bux = basis.ux, buy = basis.uy, buz = basis.uz;
  const bfx = basis.fx, bfy = basis.fy, bfz = basis.fz;

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const i2 = i * 2;
    const lx = pos[i3];
    const ly = pos[i3 + 1];
    const lz = pos[i3 + 2];

    const sx = lx * scale;
    const sy = ly * scale;
    const sz = lz * scale;

    const wx = m00 * sx + m01 * sy + m02 * sz + tx;
    const wy = m10 * sx + m11 * sy + m12 * sz + ty;
    const wz = m20 * sx + m21 * sy + m22 * sz + tz;

    const dx = wx - camX;
    const dy = wy - camY;
    const dz = wz - camZ;

    bufVx[i] = dx * brx + dy * bry + dz * brz;
    bufVy[i] = dx * bux + dy * buy + dz * buz;
    bufVz[i] = dx * bfx + dy * bfy + dz * bfz;

    bufWx[i] = wx;
    bufWy[i] = wy;
    bufWz[i] = wz;
    bufLx[i] = lx;
    bufLy[i] = ly;
    bufLz[i] = lz;

    const lnx = norm[i3];
    const lny = norm[i3 + 1];
    const lnz = norm[i3 + 2];
    const wnx = m00 * lnx + m01 * lny + m02 * lnz;
    const wny = m10 * lnx + m11 * lny + m12 * lnz;
    const wnz = m20 * lnx + m21 * lny + m22 * lnz;

    bufWnx[i] = wnx;
    bufWny[i] = wny;
    bufWnz[i] = wnz;

    bufVnx[i] = wnx * brx + wny * bry + wnz * brz;
    bufVny[i] = wnx * bux + wny * buy + wnz * buz;
    bufVnz[i] = wnx * bfx + wny * bfy + wnz * bfz;

    bufU[i] = uvs[i2];
    bufV[i] = uvs[i2 + 1];
  }

  const indices = mesh.indices;
  const entityId = options.entityId !== undefined ? options.entityId : 1000;
  const defaultMat = options.material !== undefined ? options.material : MAT_SKIN;
  const doubleSided = Boolean(options.doubleSided);
  const translucent = Boolean(options.translucent);
  const additive = Boolean(options.additive);
  const specPower = options.specPower !== undefined ? options.specPower : 24;
  const fresnelScale = options.fresnelScale !== undefined ? options.fresnelScale : 1.0;
  const receiveCaustics = options.receiveCaustics !== undefined ? options.receiveCaustics : true;
  const instance = options.instance || null;

  const { W, H, halfW, halfH, fx, fy } = fb;

  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const i0 = indices[t3];
    const i1 = indices[t3 + 1];
    const i2 = indices[t3 + 2];

    const z0 = bufVz[i0];
    const z1 = bufVz[i1];
    const z2 = bufVz[i2];

    // Fast reject if behind near plane or entirely beyond far plane
    if (z0 < NEAR_PLANE && z1 < NEAR_PLANE && z2 < NEAR_PLANE) continue;
    if (z0 > FAR_PLANE && z1 > FAR_PLANE && z2 > FAR_PLANE) continue;

    const partId = partIds ? partIds[i0] : 0;

    if (z0 >= NEAR_PLANE && z1 >= NEAR_PLANE && z2 >= NEAR_PLANE) {
      loadVert(i0, cv0);
      loadVert(i1, cv1);
      loadVert(i2, cv2);
      rasterizeClippedTriangle(
        fb, cv0, cv1, cv2, halfW, halfH, fx, fy, W, H,
        camera, biome, noise, time, entityId, defaultMat, doubleSided,
        translucent, additive, specPower, fresnelScale, receiveCaustics,
        shaderFn, instance, partId,
      );
    } else {
      // Clip triangle against vz = NEAR_PLANE
      const in0 = z0 >= NEAR_PLANE ? 1 : 0;
      const in1 = z1 >= NEAR_PLANE ? 1 : 0;
      const in2 = z2 >= NEAR_PLANE ? 1 : 0;
      const countIn = in0 + in1 + in2;

      if (countIn === 1) {
        if (in0) {
          loadVert(i0, cv0); loadVert(i1, cv1); loadVert(i2, cv2);
        } else if (in1) {
          loadVert(i1, cv0); loadVert(i2, cv1); loadVert(i0, cv2);
        } else {
          loadVert(i2, cv0); loadVert(i0, cv1); loadVert(i1, cv2);
        }
        interpNear(cv0, cv1, cvA);
        interpNear(cv0, cv2, cvB);
        rasterizeClippedTriangle(
          fb, cv0, cvA, cvB, halfW, halfH, fx, fy, W, H,
          camera, biome, noise, time, entityId, defaultMat, doubleSided,
          translucent, additive, specPower, fresnelScale, receiveCaustics,
          shaderFn, instance, partId,
        );
      } else if (countIn === 2) {
        if (!in0) {
          loadVert(i1, cv0); loadVert(i2, cv1); loadVert(i0, cv2);
        } else if (!in1) {
          loadVert(i2, cv0); loadVert(i0, cv1); loadVert(i1, cv2);
        } else {
          loadVert(i0, cv0); loadVert(i1, cv1); loadVert(i2, cv2);
        }
        interpNear(cv0, cv2, cvA);
        interpNear(cv1, cv2, cvB);

        // Emit first clipped triangle (cv0, cv1, cvB)
        rasterizeClippedTriangle(
          fb, cv0, cv1, cvB, halfW, halfH, fx, fy, W, H,
          camera, biome, noise, time, entityId, defaultMat, doubleSided,
          translucent, additive, specPower, fresnelScale, receiveCaustics,
          shaderFn, instance, partId,
        );
        // Emit second clipped triangle (cv0, cvB, cvA)
        rasterizeClippedTriangle(
          fb, cv0, cvB, cvA, halfW, halfH, fx, fy, W, H,
          camera, biome, noise, time, entityId, defaultMat, doubleSided,
          translucent, additive, specPower, fresnelScale, receiveCaustics,
          shaderFn, instance, partId,
        );
      }
    }
  }
}

function rasterizeClippedTriangle(
  fb, v0, v1, v2, halfW, halfH, fx, fy, W, H,
  camera, biome, noise, time, entityId, defaultMat, doubleSided,
  translucent, additive, specPower, fresnelScale, receiveCaustics,
  shaderFn, instance, partId,
) {
  projectVert(v0, halfW, halfH, fx, fy);
  projectVert(v1, halfW, halfH, fx, fy);
  projectVert(v2, halfW, halfH, fx, fy);

  let area = (v1.sx - v0.sx) * (v2.sy - v0.sy) - (v1.sy - v0.sy) * (v2.sx - v0.sx);
  let flipNormal = 1;

  if (area <= 0.001) {
    if (!doubleSided || area >= -0.001) return;
    const tmp = v1;
    v1 = v2;
    v2 = tmp;
    area = -area;
    flipNormal = -1;
  }

  const minX = Math.max(0, Math.floor(Math.min(v0.sx, v1.sx, v2.sx)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(v0.sx, v1.sx, v2.sx)));
  const minY = Math.max(0, Math.floor(Math.min(v0.sy, v1.sy, v2.sy)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(v0.sy, v1.sy, v2.sy)));
  if (minX > maxX || minY > maxY) return;

  const invArea = 1 / area;

  const x0 = v0.sx, y0 = v0.sy;
  const x1 = v1.sx, y1 = v1.sy;
  const x2 = v2.sx, y2 = v2.sy;

  const iz0 = v0.invZ, iz1 = v1.invZ, iz2 = v2.invZ;
  const u0z = v0.u * iz0, u1z = v1.u * iz1, u2z = v2.u * iz2;
  const v0z = v0.v * iz0, v1z = v1.v * iz1, v2z = v2.v * iz2;

  const lx0z = v0.lx * iz0, lx1z = v1.lx * iz1, lx2z = v2.lx * iz2;
  const ly0z = v0.ly * iz0, ly1z = v1.ly * iz1, ly2z = v2.ly * iz2;
  const lz0z = v0.lz * iz0, lz1z = v1.lz * iz1, lz2z = v2.lz * iz2;

  const wx0z = v0.wx * iz0, wx1z = v1.wx * iz1, wx2z = v2.wx * iz2;
  const wy0z = v0.wy * iz0, wy1z = v1.wy * iz1, wy2z = v2.wy * iz2;
  const wz0z = v0.wz * iz0, wz1z = v1.wz * iz1, wz2z = v2.wz * iz2;

  const { zBuf, rBuf, gBuf, bBuf, nxBuf, nyBuf, nzBuf, idBuf, matBuf } = fb;
  const camX = camera.x, camY = camera.y, camZ = camera.z;

  // Edge function step increments for fast scanline rasterization
  const dx12 = y1 - y2, dy12 = x2 - x1;
  const dx20 = y2 - y0, dy20 = x0 - x2;
  const dx01 = y0 - y1, dy01 = x1 - x0;

  for (let py = minY; py <= maxY; py++) {
    const sy = py + 0.5;
    const rowOffset = py * W;

    let w0Row = (minX + 0.5 - x1) * dx12 + (sy - y1) * dy12;
    let w1Row = (minX + 0.5 - x2) * dx20 + (sy - y2) * dy20;
    let w2Row = (minX + 0.5 - x0) * dx01 + (sy - y0) * dy01;

    for (let px = minX; px <= maxX; px++) {
      if (w0Row >= -1e-4 && w1Row >= -1e-4 && w2Row >= -1e-4) {
        const b0 = w0Row * invArea;
        const b1 = w1Row * invArea;
        const b2 = w2Row * invArea;

        const invZ = b0 * iz0 + b1 * iz1 + b2 * iz2;
        if (invZ > 1e-6) {
          const z = 1 / invZ;
          const idx = rowOffset + px;

          if (z < zBuf[idx] && z >= NEAR_PLANE && z <= FAR_PLANE) {
            const u = (b0 * u0z + b1 * u1z + b2 * u2z) * z;
            const v = (b0 * v0z + b1 * v1z + b2 * v2z) * z;
            const lx = (b0 * lx0z + b1 * lx1z + b2 * lx2z) * z;
            const ly = (b0 * ly0z + b1 * ly1z + b2 * ly2z) * z;
            const lz = (b0 * lz0z + b1 * lz1z + b2 * lz2z) * z;
            const wx = (b0 * wx0z + b1 * wx1z + b2 * wx2z) * z;
            const wy = (b0 * wy0z + b1 * wy1z + b2 * wy2z) * z;
            const wz = (b0 * wz0z + b1 * wz1z + b2 * wz2z) * z;

            let wnx = (b0 * v0.wnx + b1 * v1.wnx + b2 * v2.wnx) * flipNormal;
            let wny = (b0 * v0.wny + b1 * v1.wny + b2 * v2.wny) * flipNormal;
            let wnz = (b0 * v0.wnz + b1 * v1.wnz + b2 * v2.wnz) * flipNormal;
            const wnLen = Math.sqrt(wnx * wnx + wny * wny + wnz * wnz);
            if (wnLen > 1e-6) {
              const invWn = 1 / wnLen;
              wnx *= invWn;
              wny *= invWn;
              wnz *= invWn;
            }

            let vnx = (b0 * v0.vnx + b1 * v1.vnx + b2 * v2.vnx) * flipNormal;
            let vny = (b0 * v0.vny + b1 * v1.vny + b2 * v2.vny) * flipNormal;
            let vnz = (b0 * v0.vnz + b1 * v1.vnz + b2 * v2.vnz) * flipNormal;
            const vnLen = Math.sqrt(vnx * vnx + vny * vny + vnz * vnz);
            if (vnLen > 1e-6) {
              const invVn = 1 / vnLen;
              vnx *= invVn;
              vny *= invVn;
              vnz *= invVn;
            }

            // World vector from surface point to camera
            let vdx = camX - wx;
            let vdy = camY - wy;
            let vdz = camZ - wz;
            const dist = Math.sqrt(vdx * vdx + vdy * vdy + vdz * vdz);
            if (dist > 1e-6) {
              const invD = 1 / dist;
              vdx *= invD;
              vdy *= invD;
              vdz *= invD;
            }

            _matOut.er = 0;
            _matOut.eg = 0;
            _matOut.eb = 0;
            _matOut.alpha = 1;
            _matOut.mat = -1;

            shaderFn(u, v, lx, ly, lz, wnx, wny, wnz, time, instance, partId, _matOut);

            shadeSurface(
              _matOut.r, _matOut.g, _matOut.b,
              _matOut.er, _matOut.eg, _matOut.eb,
              wx, wy, wz,
              wnx, wny, wnz,
              vdx, vdy, vdz,
              dist,
              biome,
              noise,
              time,
              specPower,
              fresnelScale,
              receiveCaustics,
              _shadeOut,
            );

            const matTag = _matOut.mat >= 0 ? _matOut.mat : defaultMat;

            if (!translucent) {
              zBuf[idx] = z;
              rBuf[idx] = _shadeOut.r;
              gBuf[idx] = _shadeOut.g;
              bBuf[idx] = _shadeOut.b;
              nxBuf[idx] = vnx;
              nyBuf[idx] = vny;
              nzBuf[idx] = vnz;
              idBuf[idx] = entityId;
              matBuf[idx] = matTag;
            } else {
              // Fresnel-weighted translucency for jellyfish domes & luminous veils
              const ndotv = clamp(wnx * vdx + wny * vdy + wnz * vdz, 0, 1);
              const rimAlpha = Math.pow(1 - ndotv, 1.8) * 0.55;
              const alpha = clamp(_matOut.alpha + rimAlpha, 0.08, 0.94);

              if (additive) {
                rBuf[idx] += _shadeOut.r * alpha;
                gBuf[idx] += _shadeOut.g * alpha;
                bBuf[idx] += _shadeOut.b * alpha;
              } else {
                const invA = 1 - alpha;
                rBuf[idx] = rBuf[idx] * invA + _shadeOut.r * alpha;
                gBuf[idx] = gBuf[idx] * invA + _shadeOut.g * alpha;
                bBuf[idx] = bBuf[idx] * invA + _shadeOut.b * alpha;
              }

              if (alpha > 0.28) {
                nxBuf[idx] = vnx;
                nyBuf[idx] = vny;
                nzBuf[idx] = vnz;
                idBuf[idx] = entityId;
                matBuf[idx] = matTag;
              }
            }
          }
        }
      }
      w0Row += dx12;
      w1Row += dx20;
      w2Row += dx01;
    }
  }
}

/**
 * Fast analytical 3D sphere/sprite splat for bubbles, marine snow, plankton, and glowing eyes.
 */
export function renderSphereSprite(
  fb,
  camera,
  biome,
  wx,
  wy,
  wz,
  radius,
  r,
  g,
  b,
  options = {},
) {
  const basis = camera.basis;
  const dx = wx - camera.x;
  const dy = wy - camera.y;
  const dz = wz - camera.z;

  const vz = dx * basis.fx + dy * basis.fy + dz * basis.fz;
  if (vz < NEAR_PLANE + radius || vz > FAR_PLANE) return;

  const vx = dx * basis.rx + dy * basis.ry + dz * basis.rz;
  const vy = dx * basis.ux + dy * basis.uy + dz * basis.uz;

  const cx = fb.halfW + (vx * fb.fx) / vz;
  const cy = fb.halfH - (vy * fb.fy) / vz;
  const rxPix = (radius * fb.fx) / vz;
  const ryPix = (radius * fb.fy) / vz;

  if (cx + rxPix < 0 || cx - rxPix >= fb.W || cy + ryPix < 0 || cy - ryPix >= fb.H) return;

  const minX = Math.max(0, Math.floor(cx - rxPix));
  const maxX = Math.min(fb.W - 1, Math.ceil(cx + rxPix));
  const minY = Math.max(0, Math.floor(cy - ryPix));
  const maxY = Math.min(fb.H - 1, Math.ceil(cy + ryPix));

  const invRx = rxPix > 1e-4 ? 1 / rxPix : 1;
  const invRy = ryPix > 1e-4 ? 1 / ryPix : 1;

  const entityId = options.entityId || 0;
  const matTag = options.material !== undefined ? options.material : MAT_BUBBLE;
  const additive = Boolean(options.additive);
  const bubble = Boolean(options.bubble);
  const glow = options.glow || 0;
  const alpha = options.alpha !== undefined ? options.alpha : 1;

  const { W, zBuf, rBuf, gBuf, bBuf, nxBuf, nyBuf, nzBuf, idBuf, matBuf } = fb;
  const sunX = biome.sunDir[0], sunY = biome.sunDir[1], sunZ = biome.sunDir[2];

  for (let py = minY; py <= maxY; py++) {
    const ny = (cy - (py + 0.5)) * invRy;
    const ny2 = ny * ny;
    if (ny2 > 1) continue;
    const rowOffset = py * W;

    for (let px = minX; px <= maxX; px++) {
      const nx = ((px + 0.5) - cx) * invRx;
      const r2 = nx * nx + ny2;
      if (r2 > 1) continue;

      const idx = rowOffset + px;
      const nz = -Math.sqrt(1 - r2);
      const pixZ = vz + nz * radius;
      if (pixZ >= zBuf[idx]) continue;

      let outR = r;
      let outG = g;
      let outB = b;

      if (bubble) {
        // Hollow refractive shell with bright rim & crisp top specular catchlight
        const rim = Math.pow(r2, 1.35);
        const spec = Math.pow(Math.max(0, -nx * 0.45 + ny * 0.72 - nz * 0.52), 18) * 1.4;
        const shell = rim * 0.65 + spec;
        outR = r * shell + spec;
        outG = g * shell + spec;
        outB = b * shell + spec;
      } else if (glow > 0) {
        const core = Math.pow(1 - r2, 1.4) * glow;
        outR = r * core;
        outG = g * core;
        outB = b * core;
      } else {
        // Transform view normal back to world approximately for diffuse lighting
        const wnx = nx * basis.rx + ny * basis.ux + nz * basis.fx;
        const wny = nx * basis.ry + ny * basis.uy + nz * basis.fy;
        const wnz = nx * basis.rz + ny * basis.uz + nz * basis.fz;
        const diff = 0.38 + 0.62 * Math.max(0, wnx * sunX + wny * sunY + wnz * sunZ);
        outR = r * diff;
        outG = g * diff;
        outB = b * diff;
      }

      applyBeerLambert(
        outR, outG, outB,
        pixZ,
        biome.absorb[0], biome.absorb[1], biome.absorb[2],
        biome.fogColor[0], biome.fogColor[1], biome.fogColor[2],
        _fogSprite,
      );

      if (additive) {
        const str = (1 - r2 * 0.7) * alpha;
        rBuf[idx] += _fogSprite.r * str;
        gBuf[idx] += _fogSprite.g * str;
        bBuf[idx] += _fogSprite.b * str;
        if (entityId && str > 0.25) {
          idBuf[idx] = entityId;
          matBuf[idx] = matTag;
        }
      } else if (alpha < 0.99) {
        const a = bubble ? clamp(0.18 + r2 * 0.62, 0.15, 0.85) * alpha : alpha;
        const invA = 1 - a;
        rBuf[idx] = rBuf[idx] * invA + _fogSprite.r * a;
        gBuf[idx] = gBuf[idx] * invA + _fogSprite.g * a;
        bBuf[idx] = bBuf[idx] * invA + _fogSprite.b * a;
        if (entityId && a > 0.28) {
          nxBuf[idx] = nx;
          nyBuf[idx] = ny;
          nzBuf[idx] = nz;
          idBuf[idx] = entityId;
          matBuf[idx] = matTag;
        }
      } else {
        zBuf[idx] = pixZ;
        rBuf[idx] = _fogSprite.r;
        gBuf[idx] = _fogSprite.g;
        bBuf[idx] = _fogSprite.b;
        nxBuf[idx] = nx;
        nyBuf[idx] = ny;
        nzBuf[idx] = nz;
        if (entityId) idBuf[idx] = entityId;
        matBuf[idx] = matTag;
      }
    }
  }
}
