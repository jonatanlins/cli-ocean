import { createPRNG } from '../src/core/prng.mjs';
import { createNoise } from '../src/core/noise.mjs';
import { buildBasis } from '../src/core/math3d.mjs';
import { Framebuffer } from '../src/engine/framebuffer.mjs';
import { renderWaterBackdrop } from '../src/engine/lighting.mjs';
import { Presenter } from '../src/engine/presenter.mjs';
import { BIOME_DEFS, BiomeDirector } from '../src/world/biomes.mjs';
import { UnderwaterCamera } from '../src/world/camera.mjs';
import { renderTerrain } from '../src/world/terrain.mjs';
import { FloraSystem } from '../src/world/flora.mjs';
import { ParticleSystem } from '../src/world/particles.mjs';
import { createManta, renderManta } from '../src/creatures/manta.mjs';
import { createTurtle, renderTurtle } from '../src/creatures/turtle.mjs';
import { createJellyfish, renderJellyfish } from '../src/creatures/jellyfish.mjs';
import { createWhale, renderWhale } from '../src/creatures/whale.mjs';
import { createShark, renderShark } from '../src/creatures/shark.mjs';
import { createOctopus, renderOctopus } from '../src/creatures/octopus.mjs';
import { createFishSchool, renderFishSchool } from '../src/creatures/fish.mjs';
import { Ecosystem } from '../src/creatures/ecosystem.mjs';

function makeStudioCamera(dist = 7.5, height = 1.6) {
  const cam = {
    x: 0,
    y: height,
    z: -dist,
    basis: {},
    computePathX: () => 0,
  };
  buildBasis(0, -height * 0.9, dist, 0, cam.basis);
  return cam;
}

function previewCreature(title, biomeId, dist, height, renderFn) {
  const cols = 92;
  const rows = 26;
  const fb = new Framebuffer(cols, rows);
  const presenter = new Presenter(cols, rows);
  const noise = createNoise(42);
  const biome = BIOME_DEFS[biomeId];
  const cam = makeStudioCamera(dist, height);

  renderWaterBackdrop(fb, cam, biome, noise, 1.5);
  renderFn(fb, cam, biome, noise, 1.5);

  console.log(`\n==================== ${title} ====================`);
  console.log(presenter.renderPlainSnapshot(fb, 'purist'));
}

// 1. Studio close-ups of each marine creature (front/side 3/4 hero angles)
previewCreature('GIANT MANTA RAY (3/4 front view)', 'pelagic', 7.0, 2.0, (fb, cam, biome, noise, t) => {
  const m = createManta(createPRNG(7), 2001, 0, 0, 0);
  m.yaw = 2.28;
  m.pitch = -0.08;
  m.roll = -0.18;
  renderManta(fb, cam, biome, noise, t, m);
});

previewCreature('SEA TURTLE (3/4 front view)', 'reef', 4.8, 1.8, (fb, cam, biome, noise, t) => {
  const tr = createTurtle(createPRNG(11), 2002, 0, 0, 0);
  tr.yaw = 2.22;
  tr.pitch = -0.05;
  renderTurtle(fb, cam, biome, noise, 0.3, tr);
});

previewCreature('BIOLUMINESCENT JELLYFISH', 'abyss', 5.8, 0.2, (fb, cam, biome, noise, t) => {
  const j = createJellyfish(createPRNG(15), 2003, 0, 0.3, 0);
  j.yaw = 0.3;
  j.pitch = 0.10;
  j.scale = 1.15;
  renderJellyfish(fb, cam, biome, noise, t, j);
});

previewCreature('HUMPBACK WHALE (side/3/4 view)', 'pelagic', 11.5, 1.8, (fb, cam, biome, noise, t) => {
  const w = createWhale({ chance: () => true, range: (a, b) => (a + b) * 0.5 }, 2004, 0, 0, 0);
  w.yaw = 1.85;
  w.roll = -0.10;
  renderWhale(fb, cam, biome, noise, t, w);
});

previewCreature('HAMMERHEAD SHARK (side/3/4 view)', 'kelp', 6.2, 1.2, (fb, cam, biome, noise, t) => {
  const s = createShark({ chance: () => true, range: (a, b) => (a + b) * 0.5 }, 2005, 0, 0, 0);
  s.yaw = 1.92;
  renderShark(fb, cam, biome, noise, t, s);
});

previewCreature('GIANT PACIFIC OCTOPUS (side/3/4 view)', 'kelp', 5.6, 1.4, (fb, cam, biome, noise, t) => {
  const o = createOctopus(createPRNG(21), 2006, 0, 0, 0);
  o.yaw = 1.72;
  renderOctopus(fb, cam, biome, noise, t, o);
});

previewCreature('MOORISH IDOL & REEF FISH SCHOOL', 'reef', 6.5, 0.8, (fb, cam, biome, noise, t) => {
  const sc = createFishSchool(createPRNG(33), 5000, 'moorish', 0, 0, 0, 12);
  for (const b of sc.boids) {
    b.x *= 0.65;
    b.y *= 0.65;
    b.z *= 0.65;
    b.yaw = 1.25;
  }
  renderFishSchool(fb, cam, biome, noise, t, sc);
});

// 2. Full biome vista snapshots
for (const biomeId of ['reef', 'kelp', 'pelagic', 'abyss']) {
  const cols = 110;
  const rows = 30;
  const fb = new Framebuffer(cols, rows);
  const presenter = new Presenter(cols, rows);
  const seed = 42;
  const noise = createNoise(seed);
  const biomeDir = new BiomeDirector(seed, biomeId);
  const cam = new UnderwaterCamera(seed);
  const flora = new FloraSystem(seed, noise);
  const particles = new ParticleSystem(seed);
  const eco = new Ecosystem(seed, biomeDir, noise);

  let biome = biomeDir.update(0.016);
  let t = 0;
  for (let i = 0; i < 45; i++) {
    t += 0.05;
    biome = biomeDir.update(0.05);
    cam.update(0.05, biome, noise, eco.getHeroGazeTarget(cam));
    eco.update(0.05, cam, biome, t);
    particles.update(0.05, cam, flora.props);
  }

  renderWaterBackdrop(fb, cam, biome, noise, t);
  renderTerrain(fb, cam, biome, noise, t);
  flora.render(fb, cam, biome, t);
  eco.render(fb, cam, biome, t);
  particles.render(fb, cam, biome, t);

  console.log(`\n==================== BIOME SCENE: ${biome.name.toUpperCase()} ====================`);
  console.log(presenter.renderPlainSnapshot(fb, 'purist'));
}
