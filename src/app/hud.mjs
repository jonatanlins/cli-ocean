/**
 * Formats the optional minimalist bottom status bar padded exactly to terminal width.
 */
export function formatHud(cols, state) {
  const modeLabel = state.mode === 'halfblock' ? 'High-Res Half-Block' : 'Purist Dark-BG';

  const pauseTag = state.paused ? ' [PAUSED]' : '';
  const nearby = state.nearby.length > 0 ? ` | Near: ${state.nearby.join(', ')}` : '';
  const left = ` CLI OCEAN  ${state.biomeName} | Seed #${state.seed} | ${modeLabel} | ${state.fps} FPS | ${state.speedMultiplier.toFixed(1)}x${pauseTag}${nearby}`;
  const right = '[m]Mode [b]Biome [r]Seed [Space]Pause [WASD]Look [h]HUD [q]Quit ';

  if (left.length + right.length + 1 <= cols) {
    const gap = ' '.repeat(cols - left.length - right.length);
    return left + gap + right;
  }
  if (left.length <= cols) {
    return left.padEnd(cols, ' ');
  }
  return left.slice(0, Math.max(0, cols));
}
