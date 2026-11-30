# CLI Ocean

![CLI Ocean Demo](assets/demo.gif)

A **real-time procedural 3D underwater terminal animation engine** built in pure **Node.js (ESM, zero dependencies)** with **24-bit TrueColor** rendering, physically inspired underwater lighting, and articulated 3D marine fauna swimming endlessly through shifting ocean biomes.

Every launch generates a new ocean from a deterministic seed — shuffling biome order, solar angle, water tint, coral palettes, seabed topography, and marine life spawns.

## Features

- **True 3D Software Rasterizer (`2×2` Supersampling):** Perspective camera, near-plane triangle clipping, Z-buffer, Fresnel rim lighting, Blinn-Phong speculars, animated water caustics, volumetric parallax god rays, and spectral Beer-Lambert light absorption.
- **Endless Procedural Journey across 4 Biomes:** Seamlessly blends terrain, water optics, flora, and wildlife weights continuously.
- **Articulated 3D Marine Fauna:** Sculpted parametric 3D bodies with real-time swimming kinematics, procedural markings, and 3D Boids schooling.
- **Zero Dependencies & Flicker-Free Output:** Pre-allocated TypedArrays (`Float32Array`, `Uint16Array`, `Uint8Array`) with cell-level ANSI diffing wrapped in terminal Synchronized Output (`\x1b[?2026h` / `\x1b[?2026l`).

## Requirements

- **Node.js ≥ 20** (tested on Node.js 24)
- A terminal emulator with **24-bit TrueColor** support (e.g., Kitty, Ghostty, WezTerm, Alacritty, iTerm2, Windows Terminal)

## Quick Start

```bash
git clone https://github.com/jonatanlins/cli-ocean.git
cd cli-ocean
npm start
```

Or run directly with Node:

```bash
node bin/cli-ocean.mjs
```

Optional local CLI link:

```bash
npm link
cli-ocean
```

## Render Modes

Press **`m`** at any time to cycle between render modes:

| Mode | Flag | Description |
| --- | --- | --- |
| **High-Res Half-Block** *(default)* | `--mode halfblock` | Doubles vertical resolution using upper half-blocks (`▀`) with TrueColor foreground + background |
| **Purist Dark-BG** | `--mode purist` | Directional ASCII silhouettes (`/\-_()\|`) and material ramps painted directly over your terminal's background |

## Biomes

| Biome | ID | Atmosphere & Wildlife |
| --- | --- | --- |
| **Coral Cathedral** | `reef` | Turquoise sunlit waters, strong caustics, branching/brain corals, sea turtles, manta rays, reef fish |
| **Emerald Kelp Canyon** | `kelp` | Emerald canyon walls, swaying 3D kelp blades with golden backlight, reef sharks, giant Pacific octopuses |
| **Pelagic Open Blue** | `pelagic` | Deep cobalt blue cathedral, dramatic vertical sunbeams, silver baitballs, hammerhead sharks, humpback whales & whale sharks |
| **Bioluminescent Abyss** | `abyss` | Deep indigo ocean lit from within by neon jellyfish swarms, hydrothermal vents, glowing corals, lanternfish & anglerfish |

## Marine Fauna

- **Giant Manta Ray** — Diamond cambered wings with sinusoidal flight wave and dorsal chevron markings
- **Sea Turtle** — Domed carapace with hexagonal scutes and figure-8 flipper strokes
- **Bioluminescent Jellyfish** — Translucent ribbed bell with Fresnel rim glow, pulsing core, and phase-lagged tentacles
- **Humpback Whale & Whale Shark** — Rare leviathan encounters emerging from the deep ocean haze
- **Blacktip Reef Shark & Hammerhead Shark** — Carangiform S-wave swimming with gill slits and heterocercal tails
- **Giant Pacific Octopus** — Bulbous mantle with 8 curling 3D spline arms and rippling chromatophore pulses
- **3D Boids Fish Schools** — Clownfish, Blue Tangs, Moorish Idols, Silver Baitballs, and Abyssal Lanternfish / Anglerfish

## Live Controls

| Key | Action |
| --- | --- |
| `m` | Cycle render mode (`High-Res Half-Block` → `Purist Dark-BG`) |
| `b` | Smoothly transition to the next ocean biome |
| `r` | Generate a brand-new procedural ocean seed |
| `Space` | Pause / resume animation |
| `Arrows` / `WASD` | Gently steer & look around (smoothly returns to autopilot) |
| `+` / `-` | Adjust cruise speed (`0.4×` to `2.5×`) |
| `h` / `?` | Toggle minimalist bottom HUD bar |
| `q` / `Esc` / `Ctrl+C` | Quit cleanly and restore terminal state |

## CLI Options

```text
cli-ocean [options]

Options:
  --seed <value>                     Seed for reproducible ocean generation
  --biome <reef|kelp|pelagic|abyss>  Starting biome
  --mode <halfblock|purist>          Render mode (default: halfblock)
  --fps <n>                          Target frames per second (1-60, default: 30)
  --hud                              Show minimalist bottom status bar
  --cols <n>                         Override terminal columns
  --rows <n>                         Override terminal rows
  --benchmark <frames>               Run headless benchmark and print timings
  --snapshot <path>                  Render a single frame to file and exit
  --time <seconds>                   Simulation time for --snapshot (default: 2.0)
  --help                             Show this help message
```

## Scripts

```bash
npm start            # Launch interactive ocean animation
npm test             # Run verification test suite
npm run bench        # Run 120-frame headless benchmark at 160x48
npm run preview      # Print plain-text creature & biome snapshots
npm run record:demo  # Regenerate assets/demo.mp4 and assets/demo.gif (requires agg + ffmpeg)
npm run record:social # Regenerate assets/social-preview.png (1280x640 via Charm VHS)
```

## Assets

All media in [`assets/`](assets/) is generated programmatically from [`scripts/record-demo.mjs`](scripts/record-demo.mjs), [`scripts/render-media.sh`](scripts/render-media.sh), and [`scripts/social-preview.tape`](scripts/social-preview.tape).

## License

[MIT](LICENSE) © 2026 Jonatan Lins
