export const NEAR_PLANE = 0.6;
export const FAR_PLANE = 92.0;
export const FOV_Y_RAD = (56 * Math.PI) / 180;

// Material tags controlling tonal ramps, shading contrast, and ASCII character selection
export const MAT_WATER = 0;
export const MAT_SAND = 1;
export const MAT_ROCK = 2;
export const MAT_CORAL = 3;
export const MAT_KELP = 4;
export const MAT_SKIN = 5;
export const MAT_SHELL = 6;
export const MAT_GLOW = 7;
export const MAT_EYE = 8;
export const MAT_BUBBLE = 9;

/**
 * 2x2 supersampled 3D framebuffer storing depth, HDR linear RGB,
 * view-space surface normals, entity IDs, and material tags.
 * Pre-allocates all TypedArrays to eliminate per-frame GC pressure.
 */
export class Framebuffer {
  constructor(cols = 120, rows = 40) {
    this.cols = 0;
    this.rows = 0;
    this.W = 0;
    this.H = 0;
    this.N = 0;
    this.fy = 1;
    this.fx = 2;
    this.halfW = 0;
    this.halfH = 0;

    this.zBuf = null;
    this.rBuf = null;
    this.gBuf = null;
    this.bBuf = null;
    this.nxBuf = null;
    this.nyBuf = null;
    this.nzBuf = null;
    this.idBuf = null;
    this.matBuf = null;

    this.resize(cols, rows);
  }

  resize(cols, rows) {
    const c = Math.max(40, Math.min(260, Math.floor(cols)));
    const r = Math.max(16, Math.min(80, Math.floor(rows)));
    if (c === this.cols && r === this.rows) return false;

    this.cols = c;
    this.rows = r;
    this.W = c * 2;
    this.H = r * 2;
    this.N = this.W * this.H;

    this.halfW = this.W * 0.5;
    this.halfH = this.H * 0.5;
    // Compensate for ~1:2 monospace cell aspect ratio so 3D spheres stay circular
    this.fy = this.halfH / Math.tan(FOV_Y_RAD * 0.5);
    this.fx = this.fy * 2.0;

    this.zBuf = new Float32Array(this.N);
    this.rBuf = new Float32Array(this.N);
    this.gBuf = new Float32Array(this.N);
    this.bBuf = new Float32Array(this.N);
    this.nxBuf = new Float32Array(this.N);
    this.nyBuf = new Float32Array(this.N);
    this.nzBuf = new Float32Array(this.N);
    this.idBuf = new Uint16Array(this.N);
    this.matBuf = new Uint8Array(this.N);

    return true;
  }
}
