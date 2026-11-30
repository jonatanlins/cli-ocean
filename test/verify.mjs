import assert from 'node:assert/strict';
import { createPRNG, hashSeed } from '../src/core/prng.mjs';
import { createNoise } from '../src/core/noise.mjs';
import { buildBasis } from '../src/core/math3d.mjs';
import { Framebuffer, NEAR_PLANE } from '../src/engine/framebuffer.mjs';
import { renderWaterBackdrop } from '../src/engine/lighting.mjs';
import { renderMesh, renderSphereSprite } from '../src/engine/rasterizer.mjs';
import { MODES, Presenter } from '../src/engine/presenter.mjs';
import { BIOME_DEFS, BiomeDirector } from '../src/world/biomes.mjs';
import { UnderwaterCamera } from '../src/world/camera.mjs';
import { renderTerrain } from '../src/world/terrain.mjs';
import { FloraSystem } from '../src/world/flora.mjs';
import { ParticleSystem } from '../src/world/particles.mjs';
import { createManta, animateManta, renderManta } from '../src/creatures/manta.mjs';
import { createTurtle, animateTurtle, renderTurtle } from '../src/creatures/turtle.mjs';
import { createJellyfish, animateJellyfish, renderJellyfish } from '../src/creatures/jellyfish.mjs';
import { createWhale, animateWhale, renderWhale } from '../src/creatures/whale.mjs';
import { createShark, animateShark, renderShark } from '../src/creatures/shark.mjs';
import { createOctopus, animateOctopus, renderOctopus } from '../src/creatures/octopus.mjs';
import { createFishSchool, renderFishSchool } from '../src/creatures/fish.mjs';
import { Ecosystem } from '../src/creatures/ecosystem.mjs';
import { buildLoftedBody } from '../src/creatures/mesh-builder.mjs';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running CLI Ocean verification suite...');

check('PRNG and noise determinism', () => {
  const s1 = hashSeed('ocean-alpha');
  const s2 = hashSeed('ocean-alpha');
  const s3 = hashSeed('ocean-beta');
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const rA = createPRNG(12345);
  const rB = createPRNG(12345);
  const rC = createPRNG(54321);
  for (let i = 0; i < 20; i++) {
    assert.equal(rA.next(), rB.next());
  }
  assert.notEqual(rA.next(), rC.next());

  const nA = createNoise(777);
  const nB = createNoise(777);
  assert.equal(nA.fbm2D(3.14, 2.71, 4), nB.fbm2D(3.14, 2.71, 4));
  assert.equal(nA.caustic2D(1.5, 4.2, 2.0), nB.caustic2D(1.5, 4.2, 2.0));
});

check('Mesh integrity, unit normals, outward winding, and animated bounds across all creatures', () => {
  const rng = createPRNG(99);
  const manta = createManta(rng, 1001, 0, 0, 10);
  const turtle = createTurtle(rng, 1002, 0, 0, 10);
  const jelly = createJellyfish(rng, 1003, 0, 0, 10);

  // Force both whale and shark variants deterministically
  const whale1 = createWhale(createPRNG(1), 1004, 0, 0, 12);
  const whale2 = createWhale(createPRNG(2), 1005, 0, 0, 12);
  whale1.variant = 'humpback';
  const humpback = createWhale({ chance: () => true, range: (a, b) => (a + b) * 0.5 }, 1004, 0, 0, 12);
  const whaleShark = createWhale({ chance: () => false, range: (a, b) => (a + b) * 0.5 }, 1005, 0, 0, 12);
  const reefShark = createShark({ chance: () => false, range: (a, b) => (a + b) * 0.5 }, 1006, 0, 0, 12);
  const hammerhead = createShark({ chance: () => true, range: (a, b) => (a + b) * 0.5 }, 1007, 0, 0, 12);
  const octopus = createOctopus(rng, 1008, 0, 0, 10);

  const creatures = [
    [manta, animateManta],
    [turtle, animateTurtle],
    [jelly, animateJellyfish],
    [humpback, animateWhale],
    [whaleShark, animateWhale],
    [reefShark, animateShark],
    [hammerhead, animateShark],
    [octopus, animateOctopus],
  ];

  for (const [inst, anim] of creatures) {
    for (const t of [0, 1.35, 4.7]) {
      anim(inst, t);
      const { pos, norm, indices, vertCount, triCount } = inst.mesh;
      assert.ok(vertCount > 20, `${inst.label} vertCount > 20`);
      assert.ok(triCount > 20, `${inst.label} triCount > 20`);

      for (let i = 0; i < indices.length; i++) {
        assert.ok(indices[i] < vertCount, `${inst.label} index out of range`);
      }

      for (let v = 0; v < vertCount; v++) {
        const i3 = v * 3;
        assert.ok(Number.isFinite(pos[i3]) && Number.isFinite(pos[i3 + 1]) && Number.isFinite(pos[i3 + 2]));
        const nLen = Math.hypot(norm[i3], norm[i3 + 1], norm[i3 + 2]);
        assert.ok(Math.abs(nLen - 1.0) < 0.01, `${inst.label} unit normal failed (${nLen})`);
      }

      // Check outward winding on main fuselage (partId === 0): radial pos dot normal > 0
      if (inst.kind !== 'jellyfish') {
        let outwardAgree = 0;
        let checked = 0;
        for (let v = 0; v < vertCount; v++) {
          if (inst.mesh.partIds[v] !== 0) continue;
          const i3 = v * 3;
          const radial = pos[i3] * norm[i3] + pos[i3 + 1] * norm[i3 + 1];
          if (Math.hypot(pos[i3], pos[i3 + 1]) > 0.08) {
            checked++;
            if (radial > -0.05) outwardAgree++;
          }
        }
        assert.ok(outwardAgree / Math.max(1, checked) > 0.85, `${inst.label} body normals must point outward`);
      }
    }
  }
  assert.ok(whale1 && whale2);
});

check('2:1 terminal aspect ratio circularity on 3D sphere projection', () => {
  const fb = new Framebuffer(120, 40);
  const cam = { x: 0, y: 0, z: 0, basis: {} };
  buildBasis(0, 0, 1, 0, cam.basis);
  const biome = BIOME_DEFS.reef;
  fb.zBuf.fill(92);
  fb.idBuf.fill(0);

  renderSphereSprite(fb, cam, biome, 0, 0, 12, 2.0, 1, 0.5, 0.2, { entityId: 99 });

  let minCol = 999, maxCol = -1, minRow = 999, maxRow = -1;
  for (let py = 0; py < fb.H; py++) {
    for (let px = 0; px < fb.W; px++) {
      if (fb.idBuf[py * fb.W + px] === 99) {
        const cx = Math.floor(px / 2);
        const cy = Math.floor(py / 2);
        if (cx < minCol) minCol = cx;
        if (cx > maxCol) maxCol = cx;
        if (cy < minRow) minRow = cy;
        if (cy > maxRow) maxRow = cy;
      }
    }
  }
  const widthCols = maxCol - minCol + 1;
  const heightRows = maxRow - minRow + 1;
  const ratio = widthCols / heightRows;
  assert.ok(ratio > 1.75 && ratio < 2.25, `Expected ~2.0 col/row ratio for circularity, got ${ratio.toFixed(2)}`);
});

check('Near-plane clipping handles triangles straddling z <= NEAR_PLANE without NaNs', () => {
  const fb = new Framebuffer(100, 32);
  const cam = { x: 0, y: 0, z: 0, basis: {} };
  buildBasis(0, 0, 1, 0, cam.basis);
  const noise = createNoise(12);
  const biome = BIOME_DEFS.reef;
  renderWaterBackdrop(fb, cam, biome, noise, 0);

  const mesh = buildLoftedBody([
    { z: -2.0, rx: 0.2, ry: 0.2 },
    { z: 0.4, rx: 1.2, ry: 1.2 },
    { z: 2.5, rx: 0.2, ry: 0.2 },
  ], 12, 0);

  renderMesh(
    fb, cam, biome, noise, 1.0, mesh,
    { x: 0, y: 0, z: 0.2, yaw: 0, pitch: 0, roll: 0, scale: 1 },
    (u, v, lx, ly, lz, wnx, wny, wnz, t, inst, partId, out) => {
      out.r = 0.8; out.g = 0.4; out.b = 0.2;
    },
    { entityId: 777, skipFrustumXY: true },
  );

  for (let i = 0; i < fb.N; i++) {
    assert.ok(Number.isFinite(fb.zBuf[i]) && fb.zBuf[i] >= NEAR_PLANE);
    assert.ok(Number.isFinite(fb.rBuf[i]) && Number.isFinite(fb.gBuf[i]) && Number.isFinite(fb.bBuf[i]));
  }
});

check('Multi-resolution, resize, and all render modes produce valid output', () => {
  const sizes = [[80, 24], [160, 48], [240, 65], [100, 30]];
  const fb = new Framebuffer(80, 24);
  const presenter = new Presenter(80, 24);
  const noise = createNoise(42);
  const biomeDir = new BiomeDirector(42, 'reef');
  const cam = new UnderwaterCamera(42);
  const flora = new FloraSystem(42, noise);
  const particles = new ParticleSystem(42);
  const eco = new Ecosystem(42, biomeDir, noise);

  const biome = biomeDir.update(0.1);
  cam.update(0.1, biome, noise);
  eco.update(0.1, cam, biome, 0.1);
  particles.update(0.1, cam, flora.props);

  for (const [cols, rows] of sizes) {
    fb.resize(cols, rows);
    presenter.resize(cols, rows);
    renderWaterBackdrop(fb, cam, biome, noise, 1.0);
    renderTerrain(fb, cam, biome, noise, 1.0);
    flora.render(fb, cam, biome, 1.0);
    eco.render(fb, cam, biome, 1.0);
    particles.render(fb, cam, biome, 1.0);

    for (const mode of MODES) {
      presenter.setMode(mode);
      const ansi = presenter.present(fb);
      assert.ok(ansi.startsWith('\x1b[?2026h'));
      assert.ok(ansi.endsWith('\x1b[?2026l'));
      assert.ok(ansi.includes('\x1b[38;2;'));

      const plain = presenter.renderPlainSnapshot(fb, mode);
      const lines = plain.split('\n');
      assert.equal(lines.length, rows);
      assert.equal(lines[0].length, cols);
    }
  }
});

check('Long 240s biome-cycling simulation and distinctness across seeds', () => {
  function runSim(seed) {
    const noise = createNoise(seed);
    const biomeDir = new BiomeDirector(seed);
    const cam = new UnderwaterCamera(seed);
    const flora = new FloraSystem(seed, noise);
    const particles = new ParticleSystem(seed);
    const eco = new Ecosystem(seed, biomeDir, noise);
    const fb = new Framebuffer(100, 30);
    const presenter = new Presenter(100, 30);

    const visitedBiomes = new Set();
    let t = 0;
    const dt = 0.5;
    for (let step = 0; step < 480; step++) {
      t += dt;
      const biome = biomeDir.update(dt);
      visitedBiomes.add(biome.id);
      const gaze = eco.getHeroGazeTarget(cam);
      cam.update(dt, biome, noise, gaze);
      eco.update(dt, cam, biome, t);
      particles.update(dt, cam, flora.props);

      if (step % 40 === 0) {
        renderWaterBackdrop(fb, cam, biome, noise, t);
        renderTerrain(fb, cam, biome, noise, t);
        flora.render(fb, cam, biome, t);
        eco.render(fb, cam, biome, t);
        particles.render(fb, cam, biome, t);
      }
    }

    assert.equal(visitedBiomes.size, 4, 'All 4 biomes must be visited over 240s');
    assert.ok(eco.heroes.length <= 10 && eco.schools.length <= 5, 'Entity counts must remain bounded');
    return {
      biomeOrder: biomeDir.sequence.join(','),
      snap: presenter.renderPlainSnapshot(fb, 'purist'),
    };
  }

  const run1 = runSim(101);
  const run2 = runSim(202);
  const run1Repeat = runSim(101);

  assert.equal(run1.snap, run1Repeat.snap, 'Same seed must produce identical output');
  assert.notEqual(run1.snap, run2.snap, 'Different seeds must produce distinct oceans');

  // Also ensure fish schools render cleanly
  const fb = new Framebuffer(80, 24);
  const cam = { x: 0, y: 0, z: 0, basis: {} };
  buildBasis(0, 0, 1, 0, cam.basis);
  const noise = createNoise(1);
  renderWaterBackdrop(fb, cam, BIOME_DEFS.reef, noise, 0);
  const school = createFishSchool(createPRNG(1), 5000, 'moorish', 0, 0, 8, 8);
  renderFishSchool(fb, cam, BIOME_DEFS.reef, noise, 1.0, school);
  assert.ok(fb.idBuf.some((id) => id >= 5000));
});

check('Halfblock is default and cycles cleanly with Purist mode', () => {
  assert.deepEqual(MODES, ['halfblock', 'purist']);

  const fb = new Framebuffer(100, 32);
  const presenter = new Presenter(100, 32);
  assert.equal(presenter.mode, 'halfblock', 'Default Presenter mode must be halfblock');
  assert.equal(presenter.cycleMode(), 'purist');
  assert.equal(presenter.cycleMode(), 'halfblock');

  const cam = { x: 0, y: 0.4, z: 0, basis: {}, computePathX: () => 0 };
  buildBasis(0, 0, 1, 0, cam.basis);
  const noise = createNoise(42);
  const biome = BIOME_DEFS.reef;

  renderWaterBackdrop(fb, cam, biome, noise, 1.0);
  const school = createFishSchool(createPRNG(7), 5000, 'clownfish', 0, 0.2, 6.5, 14);
  for (const b of school.boids) {
    b.x *= 0.6;
    b.y *= 0.6;
    b.z = 5.5 + (b.z - 6.5) * 0.4;
    b.yaw = 1.4;
  }
  renderFishSchool(fb, cam, biome, noise, 1.0, school);
  const turtle = createTurtle(createPRNG(9), 2001, -1.6, 0.3, 6.0);
  turtle.yaw = 1.9;
  renderTurtle(fb, cam, biome, noise, 1.0, turtle);

  // Verify default halfblock output
  const halfAnsi = presenter.present(fb);
  assert.ok(halfAnsi.includes('\x1b[38;2;'), 'Half-Block must emit 24-bit foreground colors');
  assert.ok(halfAnsi.includes('\x1b[48;2;'), 'Half-Block must emit 24-bit background colors');
  assert.ok(halfAnsi.includes('▀'), 'Half-Block must render using upper half block character');

  // Verify purist output has no scene cell background colors
  presenter.setMode('purist');
  const puristAnsi = presenter.present(fb);
  assert.ok(puristAnsi.includes('\x1b[38;2;'), 'Purist must emit 24-bit foreground colors');
  assert.ok(!puristAnsi.includes('\x1b[48;2;'), 'Purist must not emit cell background colors');

  const cell = { ch: ' ', fgR: 0, fgG: 0, fgB: 0, bgR: 0, bgG: 0, bgB: 0, hasBg: true };
  for (let cy = 0; cy < fb.rows; cy++) {
    for (let cx = 0; cx < fb.cols; cx++) {
      presenter.solveCell(fb, cx, cy, 'purist', cell);
      assert.equal(cell.hasBg, false, 'Every Purist cell must have hasBg === false');
    }
  }
});

console.log(`All ${passed} verification checks passed.`);
