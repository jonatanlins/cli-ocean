import { toByte } from '../core/color.mjs';
import {
  MAT_WATER,
  MAT_SAND,
  MAT_ROCK,
  MAT_CORAL,
  MAT_KELP,
  MAT_SKIN,
  MAT_SHELL,
  MAT_GLOW,
  MAT_EYE,
  MAT_BUBBLE,
} from './framebuffer.mjs';

export const MODES = ['halfblock', 'purist'];

const RAMP_WATER = "     ..':~";
const RAMP_SAND = '.,-~:=+*#';
const RAMP_ROCK = '.,:;+=xX#';
const RAMP_CORAL = '.,:;+*x%#@';
const RAMP_KELP = ',;!/|)(#%';
const RAMP_SKIN = '.,:;-=+*#%@';
const RAMP_SHELL = '.,:;=+x#%@';
const RAMP_GLOW = ".,':~+*#%@";
const RAMP_EYE = 'oO0@';
const RAMP_BUBBLE = '.oO0';

const MATERIAL_RAMPS = [
  RAMP_WATER,  // 0 MAT_WATER
  RAMP_SAND,   // 1 MAT_SAND
  RAMP_ROCK,   // 2 MAT_ROCK
  RAMP_CORAL,  // 3 MAT_CORAL
  RAMP_KELP,   // 4 MAT_KELP
  RAMP_SKIN,   // 5 MAT_SKIN
  RAMP_SHELL,  // 6 MAT_SHELL
  RAMP_GLOW,   // 7 MAT_GLOW
  RAMP_EYE,    // 8 MAT_EYE
  RAMP_BUBBLE, // 9 MAT_BUBBLE
];

function selectBoundaryGlyph(mask, nx, ny, mat) {
  switch (mask) {
    case 0b1100: // Top row covered
      return ny > 0.35 ? '^' : mat === MAT_WATER ? '~' : '"';
    case 0b0011: // Bottom row covered
      return ny < -0.35 ? '_' : ',';
    case 0b1010: // Left column covered
      if (nx < -0.28) return '(';
      if (nx > 0.28) return ')';
      return '|';
    case 0b0101: // Right column covered
      if (nx > 0.28) return ')';
      if (nx < -0.28) return '(';
      return '|';
    case 0b0110: // BL + TR diagonal
      return '/';
    case 0b1001: // TL + BR diagonal
      return '\\';
    case 0b1000: // TL corner
      return '`';
    case 0b0100: // TR corner
      return "'";
    case 0b0010: // BL corner
      return ',';
    case 0b0001: // BR corner
      return '.';
    case 0b1110: // Missing BR -> slanted edge
      return nx < -0.35 ? '(' : '/';
    case 0b1101: // Missing BL -> slanted edge
      return nx > 0.35 ? ')' : '\\';
    case 0b1011: // Missing TR
      return ny < -0.25 ? '_' : '\\';
    case 0b0111: // Missing TL
      return ny < -0.25 ? '_' : '/';
    default:
      return '*';
  }
}

function selectInteriorGlyph(mat, lumByte, nx, ny, nz) {
  if (mat === MAT_SKIN || mat === MAT_SHELL) {
    // Grazing contour lines emphasize 3D curvature on smooth bodies
    if (Math.abs(nx) > 0.80 && Math.abs(nz) < 0.48) {
      if (nx * ny < -0.22) return '/';
      if (nx * ny > 0.22) return '\\';
      return nx < 0 ? '(' : ')';
    }
    if (Math.abs(ny) > 0.84 && Math.abs(nz) < 0.44) {
      return ny > 0 ? '^' : '_';
    }
  }
  const ramp = MATERIAL_RAMPS[mat] || RAMP_SKIN;
  const idx = Math.min(ramp.length - 1, Math.floor((lumByte / 256) * ramp.length));
  return ramp[idx];
}

function quantPack(r, g, b) {
  return ((r & 0xFC) << 16) | ((g & 0xFC) << 8) | (b & 0xFC);
}

/**
 * Converts a 2x2 supersampled Framebuffer into flicker-free Synchronized Output
 * ANSI strings using differential cell emission and shape-aware ASCII solving.
 */
export class Presenter {
  constructor(cols = 120, rows = 40) {
    this.cols = 0;
    this.rows = 0;
    this.cellCount = 0;
    this.prevChar = null;
    this.prevFg = null;
    this.prevBg = null;
    this.forceFullRedraw = true;
    this.mode = 'halfblock';

    this.resize(cols, rows);
  }

  setMode(mode) {
    if (MODES.includes(mode) && mode !== this.mode) {
      this.mode = mode;
      this.invalidate();
    }
  }

  cycleMode() {
    const nextIdx = (MODES.indexOf(this.mode) + 1) % MODES.length;
    this.mode = MODES[nextIdx];
    this.invalidate();
    return this.mode;
  }

  invalidate() {
    this.forceFullRedraw = true;
  }

  resize(cols, rows) {
    if (cols === this.cols && rows === this.rows) return;
    this.cols = cols;
    this.rows = rows;
    this.cellCount = cols * rows;
    this.prevChar = new Uint16Array(this.cellCount);
    this.prevFg = new Int32Array(this.cellCount);
    this.prevBg = new Int32Array(this.cellCount);
    this.invalidate();
  }

  /**
   * Solves one terminal cell (cx, cy) into { ch, fgR, fgG, fgB, bgR, bgG, bgB, hasBg }.
   */
  solveCell(fb, cx, cy, mode, out) {
    const W = fb.W;
    const x0 = cx * 2;
    const y0 = cy * 2;
    const iTL = y0 * W + x0;
    const iTR = iTL + 1;
    const iBL = iTL + W;
    const iBR = iBL + 1;

    const rBuf = fb.rBuf;
    const gBuf = fb.gBuf;
    const bBuf = fb.bBuf;

    if (mode === 'halfblock') {
      const fgR = toByte((rBuf[iTL] + rBuf[iTR]) * 0.5);
      const fgG = toByte((gBuf[iTL] + gBuf[iTR]) * 0.5);
      const fgB = toByte((bBuf[iTL] + bBuf[iTR]) * 0.5);
      const bgR = toByte((rBuf[iBL] + rBuf[iBR]) * 0.5);
      const bgG = toByte((gBuf[iBL] + gBuf[iBR]) * 0.5);
      const bgB = toByte((bBuf[iBL] + bBuf[iBR]) * 0.5);
      out.ch = '▀';
      out.fgR = fgR; out.fgG = fgG; out.fgB = fgB;
      out.bgR = bgR; out.bgG = bgG; out.bgB = bgB;
      out.hasBg = true;
      return;
    }

    const idBuf = fb.idBuf;
    const zBuf = fb.zBuf;
    const matBuf = fb.matBuf;
    const nxBuf = fb.nxBuf;
    const nyBuf = fb.nyBuf;
    const nzBuf = fb.nzBuf;

    const id0 = idBuf[iTL], id1 = idBuf[iTR], id2 = idBuf[iBL], id3 = idBuf[iBR];
    const z0 = zBuf[iTL], z1 = zBuf[iTR], z2 = zBuf[iBL], z3 = zBuf[iBR];

    let minZ = z0;
    if (z1 < minZ) minZ = z1;
    if (z2 < minZ) minZ = z2;
    if (z3 < minZ) minZ = z3;

    let maxZ = z0;
    if (z1 > maxZ) maxZ = z1;
    if (z2 > maxZ) maxZ = z2;
    if (z3 > maxZ) maxZ = z3;

    const allSameId = id0 === id1 && id1 === id2 && id2 === id3;
    const isBoundary = (!allSameId || (maxZ - minZ > 1.85)) && (minZ < 90);

    if (isBoundary) {
      const zThresh = minZ + 1.5;
      let fgCount = 0;
      let bgCount = 0;
      let fR = 0, fG = 0, fB = 0;
      let bR = 0, bG = 0, bB = 0;
      let fnx = 0, fny = 0;
      let fgMat = MAT_SKIN;
      let mask = 0;

      // TL
      if (z0 <= zThresh && id0 !== 0) {
        mask |= 8; fgCount++; fR += rBuf[iTL]; fG += gBuf[iTL]; fB += bBuf[iTL];
        fnx += nxBuf[iTL]; fny += nyBuf[iTL]; fgMat = matBuf[iTL];
      } else {
        bgCount++; bR += rBuf[iTL]; bG += gBuf[iTL]; bB += bBuf[iTL];
      }
      // TR
      if (z1 <= zThresh && id1 !== 0) {
        mask |= 4; fgCount++; fR += rBuf[iTR]; fG += gBuf[iTR]; fB += bBuf[iTR];
        fnx += nxBuf[iTR]; fny += nyBuf[iTR]; fgMat = matBuf[iTR];
      } else {
        bgCount++; bR += rBuf[iTR]; bG += gBuf[iTR]; bB += bBuf[iTR];
      }
      // BL
      if (z2 <= zThresh && id2 !== 0) {
        mask |= 2; fgCount++; fR += rBuf[iBL]; fG += gBuf[iBL]; fB += bBuf[iBL];
        fnx += nxBuf[iBL]; fny += nyBuf[iBL]; fgMat = matBuf[iBL];
      } else {
        bgCount++; bR += rBuf[iBL]; bG += gBuf[iBL]; bB += bBuf[iBL];
      }
      // BR
      if (z3 <= zThresh && id3 !== 0) {
        mask |= 1; fgCount++; fR += rBuf[iBR]; fG += gBuf[iBR]; fB += bBuf[iBR];
        fnx += nxBuf[iBR]; fny += nyBuf[iBR]; fgMat = matBuf[iBR];
      } else {
        bgCount++; bR += rBuf[iBR]; bG += gBuf[iBR]; bB += bBuf[iBR];
      }

      if (fgCount > 0 && bgCount > 0) {
        const invF = 1 / fgCount;

        out.ch = selectBoundaryGlyph(mask, fnx * invF, fny * invF, fgMat);
        out.hasBg = false;
        out.bgR = 0; out.bgG = 0; out.bgB = 0;
        out.fgR = toByte(fR * invF * 1.12);
        out.fgG = toByte(fG * invF * 1.12);
        out.fgB = toByte(fB * invF * 1.12);
        return;
      }
    }

    // Interior cell: average 4 subpixels
    const avgR = (rBuf[iTL] + rBuf[iTR] + rBuf[iBL] + rBuf[iBR]) * 0.25;
    const avgG = (gBuf[iTL] + gBuf[iTR] + gBuf[iBL] + gBuf[iBR]) * 0.25;
    const avgB = (bBuf[iTL] + bBuf[iTR] + bBuf[iBL] + bBuf[iBR]) * 0.25;

    const rByte = toByte(avgR);
    const gByte = toByte(avgG);
    const bByte = toByte(avgB);
    const lum = Math.round(0.299 * rByte + 0.587 * gByte + 0.114 * bByte);

    const mat = matBuf[iTL];
    const nx = (nxBuf[iTL] + nxBuf[iTR] + nxBuf[iBL] + nxBuf[iBR]) * 0.25;
    const ny = (nyBuf[iTL] + nyBuf[iTR] + nyBuf[iBL] + nyBuf[iBR]) * 0.25;
    const nz = (nzBuf[iTL] + nzBuf[iTR] + nzBuf[iBL] + nzBuf[iBR]) * 0.25;

    const ch = selectInteriorGlyph(mat, lum, nx, ny, nz);

    // Purist Dark-BG mode (minimalist water over terminal background, vivid 3D marine life)
    out.hasBg = false;
    out.bgR = 0; out.bgG = 0; out.bgB = 0;
    if (mat === MAT_WATER) {
      out.ch = lum > 115 ? ':' : lum > 72 ? '.' : ' ';
      out.fgR = Math.min(255, Math.round(rByte * 0.85));
      out.fgG = Math.min(255, Math.round(gByte * 0.90));
      out.fgB = Math.min(255, Math.round(bByte * 1.05));
    } else {
      out.ch = ch;
      out.fgR = Math.min(255, Math.round(rByte * 1.20));
      out.fgG = Math.min(255, Math.round(gByte * 1.20));
      out.fgB = Math.min(255, Math.round(bByte * 1.20));
    }
  }

  /**
   * Emits a complete or differential Synchronized Output ANSI frame string.
   * Optional hudRow appends an overlay bar at the bottom row.
   */
  present(fb, hudData = null) {
    if (fb.cols !== this.cols || fb.rows !== this.rows) {
      this.resize(fb.cols, fb.rows);
    }

    const { cols, rows, prevChar, prevFg, prevBg, mode } = this;
    const full = this.forceFullRedraw;
    this.forceFullRedraw = false;

    const parts = ['\x1b[?2026h'];
    if (full) {
      parts.push('\x1b[H');
    }

    let curX = full ? 0 : -1;
    let curY = full ? 0 : -1;
    let activeFg = -2;
    let activeBg = -2;

    const cell = { ch: ' ', fgR: 0, fgG: 0, fgB: 0, bgR: 0, bgG: 0, bgB: 0, hasBg: true };
    const hudRowIdx = hudData ? rows - 1 : -1;

    for (let cy = 0; cy < rows; cy++) {
      if (cy === hudRowIdx) {
        // Always paint HUD cleanly on bottom row
        parts.push(`\x1b[${rows};1H\x1b[48;2;7;14;24m\x1b[38;2;165;225;240m${hudData}`);
        const base = cy * cols;
        for (let cx = 0; cx < cols; cx++) {
          prevChar[base + cx] = 0xffff;
          prevFg[base + cx] = -3;
          prevBg[base + cx] = -3;
        }
        curX = -1;
        curY = -1;
        activeFg = -2;
        activeBg = -2;
        continue;
      }

      const rowBase = cy * cols;
      for (let cx = 0; cx < cols; cx++) {
        this.solveCell(fb, cx, cy, mode, cell);

        const cCode = cell.ch.charCodeAt(0);
        const qFg = quantPack(cell.fgR, cell.fgG, cell.fgB);
        const qBg = cell.hasBg ? quantPack(cell.bgR, cell.bgG, cell.bgB) : -1;
        const idx = rowBase + cx;

        if (!full && prevChar[idx] === cCode && prevFg[idx] === qFg && prevBg[idx] === qBg) {
          continue;
        }

        prevChar[idx] = cCode;
        prevFg[idx] = qFg;
        prevBg[idx] = qBg;

        if (curY !== cy || curX !== cx) {
          parts.push(`\x1b[${cy + 1};${cx + 1}H`);
          curY = cy;
          curX = cx;
        }

        if (activeBg !== qBg) {
          if (qBg === -1) {
            parts.push('\x1b[49m');
          } else {
            parts.push(`\x1b[48;2;${cell.bgR};${cell.bgG};${cell.bgB}m`);
          }
          activeBg = qBg;
        }

        if (activeFg !== qFg) {
          parts.push(`\x1b[38;2;${cell.fgR};${cell.fgG};${cell.fgB}m`);
          activeFg = qFg;
        }

        parts.push(cell.ch);
        curX++;
      }
    }

    parts.push('\x1b[0m\x1b[?2026l');
    return parts.join('');
  }

  /**
   * Renders a pure plain-text ASCII character grid (no ANSI escapes) for automated tests
   * and visual inspection of silhouettes.
   */
  renderPlainSnapshot(fb, mode = this.mode) {
    const { cols, rows } = fb;
    const cell = { ch: ' ', fgR: 0, fgG: 0, fgB: 0, bgR: 0, bgG: 0, bgB: 0, hasBg: true };
    const lines = [];
    for (let cy = 0; cy < rows; cy++) {
      let line = '';
      for (let cx = 0; cx < cols; cx++) {
        this.solveCell(fb, cx, cy, mode, cell);
        line += cell.ch;
      }
      lines.push(line);
    }
    return lines.join('\n');
  }
}
