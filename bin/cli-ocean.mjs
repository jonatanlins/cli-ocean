#!/usr/bin/env node
import fs from 'node:fs';
import { hashSeed } from '../src/core/prng.mjs';
import { createNoise } from '../src/core/noise.mjs';
import { Framebuffer } from '../src/engine/framebuffer.mjs';
import { renderWaterBackdrop } from '../src/engine/lighting.mjs';
import { MODES, Presenter } from '../src/engine/presenter.mjs';
import { BIOME_DEFS, BiomeDirector } from '../src/world/biomes.mjs';
import { UnderwaterCamera } from '../src/world/camera.mjs';
import { renderTerrain } from '../src/world/terrain.mjs';
import { FloraSystem } from '../src/world/flora.mjs';
import { ParticleSystem } from '../src/world/particles.mjs';
import { Ecosystem } from '../src/creatures/ecosystem.mjs';
import { attachInput } from '../src/app/input.mjs';
import { formatHud } from '../src/app/hud.mjs';

function printHelp() {
  console.log(`CLI Ocean — Procedural Underwater 3D Terminal Animation

Usage:
  cli-ocean [options]

Options:
  --seed <value>               Seed for reproducible ocean generation
  --biome <reef|kelp|pelagic|abyss>  Starting biome
  --mode <halfblock|purist>    Render mode (default: halfblock)
  --fps <n>                    Target frames per second (1-60, default: 30)
  --hud                        Show minimalist bottom status bar
  --cols <n>                   Override terminal columns
  --rows <n>                   Override terminal rows
  --benchmark <frames>         Run headless benchmark and print timings
  --snapshot <path>            Render a single frame to file and exit
  --time <seconds>             Simulation time for --snapshot (default: 2.0)
  --help                       Show this help message

Live Controls:
  m        Cycle render mode (Half-Block -> Purist Dark-BG)
  b        Transition smoothly to next ocean biome
  r        Generate a brand-new procedural ocean seed
  Space    Pause / resume animation
  Arrows / WASD   Steer & look around smoothly
  + / -    Adjust cruise speed
  h / ?    Toggle HUD bar
  q / Esc / Ctrl+C   Quit cleanly`);
}

function parseArgs(argv) {
  const opts = {
    seed: undefined,
    biome: null,
    mode: 'halfblock',
    fps: 30,
    hud: false,
    cols: 0,
    rows: 0,
    benchmark: 0,
    snapshot: null,
    snapshotTime: 2.0,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--seed':
        opts.seed = argv[++i];
        break;
      case '--biome':
        opts.biome = argv[++i];
        break;
      case '--mode':
        opts.mode = argv[++i];
        break;
      case '--fps':
        opts.fps = Math.max(1, Math.min(60, Number(argv[++i]) || 30));
        break;
      case '--hud':
        opts.hud = true;
        break;
      case '--cols':
        opts.cols = Math.max(40, Math.min(260, Number(argv[++i]) || 0));
        break;
      case '--rows':
        opts.rows = Math.max(16, Math.min(80, Number(argv[++i]) || 0));
        break;
      case '--benchmark':
        opts.benchmark = Math.max(1, Number(argv[++i]) || 120);
        break;
      case '--snapshot':
        opts.snapshot = argv[++i];
        break;
      case '--time':
        opts.snapshotTime = Math.max(0, Number(argv[++i]) || 2.0);
        break;
    }
  }

  if (!MODES.includes(opts.mode)) opts.mode = 'halfblock';
  if (opts.biome && !BIOME_DEFS[opts.biome]) opts.biome = null;
  return opts;
}

function createSimulation(seedInput, startBiome = null) {
  const seed = hashSeed(seedInput);
  const noise = createNoise(seed);
  const biomeDirector = new BiomeDirector(seed, startBiome);
  const camera = new UnderwaterCamera(seed);
  const flora = new FloraSystem(seed, noise);
  const particles = new ParticleSystem(seed);
  const ecosystem = new Ecosystem(seed, biomeDirector, noise);

  // Prime first step so hero creatures & flora populate immediately
  const biome = biomeDirector.update(0.016);
  camera.update(0.016, biome, noise, null);
  flora.ensurePopulated(camera, biome);
  particles.update(0.016, camera, flora.props);
  ecosystem.update(0.016, camera, biome, 0.016);

  return {
    seed,
    noise,
    biomeDirector,
    camera,
    flora,
    particles,
    ecosystem,
    simTime: 0.016,
  };
}

function stepSimulation(sim, dt) {
  sim.simTime += dt;
  const biome = sim.biomeDirector.update(dt);
  const heroTarget = sim.ecosystem.getHeroGazeTarget(sim.camera);
  sim.camera.update(dt, biome, sim.noise, heroTarget);
  sim.ecosystem.update(dt, sim.camera, biome, sim.simTime);
  sim.particles.update(dt, sim.camera, sim.flora.props);
  return biome;
}

function renderFrame(sim, fb, biome) {
  renderWaterBackdrop(fb, sim.camera, biome, sim.noise, sim.simTime);
  renderTerrain(fb, sim.camera, biome, sim.noise, sim.simTime);
  sim.flora.render(fb, sim.camera, biome, sim.simTime);
  sim.ecosystem.render(fb, sim.camera, biome, sim.simTime);
  sim.particles.render(fb, sim.camera, biome, sim.simTime);
}

function runBenchmark(opts) {
  const cols = opts.cols || 160;
  const rows = opts.rows || 48;
  const sim = createSimulation(opts.seed ?? 42, opts.biome);
  const fb = new Framebuffer(cols, rows);
  const presenter = new Presenter(cols, rows);
  presenter.setMode(opts.mode);

  // Warmup JIT
  for (let w = 0; w < 12; w++) {
    const b = stepSimulation(sim, 1 / 30);
    renderFrame(sim, fb, b);
    presenter.present(fb);
  }

  const times = [];
  let totalBytes = 0;
  const dt = 1 / 30;
  for (let f = 0; f < opts.benchmark; f++) {
    const t0 = performance.now();
    const b = stepSimulation(sim, dt);
    renderFrame(sim, fb, b);
    const out = presenter.present(fb);
    const t1 = performance.now();
    times.push(t1 - t0);
    totalBytes += out.length;
  }

  times.sort((a, b) => a - b);
  const sum = times.reduce((a, b) => a + b, 0);
  const avg = sum / times.length;
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  const max = times[times.length - 1];
  const heapMb = (process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(1);

  console.log(`CLI Ocean Benchmark (${opts.benchmark} frames @ ${cols}x${rows}, mode=${opts.mode}, seed=${sim.seed})`);
  console.log(`  avg: ${avg.toFixed(2)} ms/frame (${(1000 / avg).toFixed(1)} theoretical FPS)`);
  console.log(`  p95: ${p95.toFixed(2)} ms/frame | max: ${max.toFixed(2)} ms/frame`);
  console.log(`  avg ANSI payload: ${(totalBytes / opts.benchmark / 1024).toFixed(1)} KB/frame | heap: ${heapMb} MB`);
}

function runSnapshot(opts) {
  const cols = opts.cols || 140;
  const rows = opts.rows || 42;
  const sim = createSimulation(opts.seed ?? 42, opts.biome);
  const fb = new Framebuffer(cols, rows);
  const presenter = new Presenter(cols, rows);
  presenter.setMode(opts.mode);

  const steps = Math.max(1, Math.round(opts.snapshotTime * 30));
  let biome = sim.biomeDirector.current;
  for (let s = 0; s < steps; s++) {
    biome = stepSimulation(sim, 1 / 30);
  }
  renderFrame(sim, fb, biome);

  const isPlain = opts.snapshot.endsWith('.txt');
  const output = isPlain
    ? presenter.renderPlainSnapshot(fb, opts.mode) + '\n'
    : presenter.present(fb);
  fs.writeFileSync(opts.snapshot, output, 'utf8');
  console.log(`Snapshot written to ${opts.snapshot} (${cols}x${rows}, biome=${biome.id}, seed=${sim.seed})`);
}

function runInteractive(opts) {
  const getTermSize = () => ({
    cols: opts.cols || process.stdout.columns || 120,
    rows: opts.rows || process.stdout.rows || 40,
  });

  let { cols, rows } = getTermSize();
  let sim = createSimulation(opts.seed, opts.biome);
  const fb = new Framebuffer(cols, rows);
  const presenter = new Presenter(cols, rows);
  presenter.setMode(opts.mode);

  let showHud = opts.hud;
  let paused = false;
  let running = true;
  let cleanedUp = false;
  let detachInput = () => {};
  let timer = null;

  let fpsCounter = 0;
  let fpsDisplay = opts.fps;
  let fpsTimer = performance.now();
  let lastTime = performance.now();

  function cleanupTerminal() {
    if (cleanedUp) return;
    cleanedUp = true;
    running = false;
    if (timer) clearTimeout(timer);
    detachInput();
    try {
      process.stdout.write('\x1b[?2026l\x1b[0m\x1b[?25h\x1b[?1049l');
    } catch {
      // Ignore write failures during shutdown
    }
  }

  function handleSignal() {
    cleanupTerminal();
    process.exit(0);
  }

  process.on('exit', cleanupTerminal);
  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
  process.on('uncaughtException', (err) => {
    cleanupTerminal();
    console.error(err);
    process.exit(1);
  });

  const onResize = () => {
    const sz = getTermSize();
    cols = sz.cols;
    rows = sz.rows;
    fb.resize(cols, rows);
    presenter.resize(cols, rows);
  };
  process.stdout.on('resize', onResize);

  // Enter alternate screen, hide cursor, clear
  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[2J\x1b[H');

  detachInput = attachInput({
    onQuit: () => {
      cleanupTerminal();
      process.exit(0);
    },
    onCycleMode: () => {
      presenter.cycleMode();
    },
    onReseed: () => {
      sim = createSimulation(undefined, null);
      presenter.invalidate();
    },
    onNextBiome: () => {
      sim.biomeDirector.nextBiome();
    },
    onTogglePause: () => {
      paused = !paused;
    },
    onToggleHud: () => {
      showHud = !showHud;
      presenter.invalidate();
    },
    onSpeedDelta: (delta) => {
      sim.camera.adjustSpeed(delta);
    },
    onLook: (dYaw, dPitch, dStrafe) => {
      sim.camera.nudge(dYaw, dPitch, dStrafe);
    },
  });

  const frameBudgetMs = 1000 / opts.fps;

  function tick() {
    if (!running) return;
    const now = performance.now();
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = paused ? 0 : Math.min(0.05, Math.max(0.001, rawDt));

    const biome = dt > 0 ? stepSimulation(sim, dt) : sim.biomeDirector.current;
    renderFrame(sim, fb, biome);

    fpsCounter++;
    if (now - fpsTimer >= 1000) {
      fpsDisplay = Math.round((fpsCounter * 1000) / (now - fpsTimer));
      fpsCounter = 0;
      fpsTimer = now;
    }

    const hudLine = showHud
      ? formatHud(fb.cols, {
          biomeName: biome.name,
          seed: sim.seed,
          mode: presenter.mode,
          fps: fpsDisplay,
          speedMultiplier: sim.camera.speedMultiplier,
          paused,
          nearby: sim.ecosystem.getNearbyCreatureNames(sim.camera),
        })
      : null;

    const frameStr = presenter.present(fb, hudLine);
    process.stdout.write(frameStr);

    const elapsed = performance.now() - now;
    const waitMs = Math.max(1, Math.round(frameBudgetMs - elapsed));
    timer = setTimeout(tick, waitMs);
  }

  tick();
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  printHelp();
} else if (opts.benchmark > 0) {
  runBenchmark(opts);
} else if (opts.snapshot) {
  runSnapshot(opts);
} else {
  runInteractive(opts);
}
