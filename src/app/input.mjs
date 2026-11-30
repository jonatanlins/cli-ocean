/**
 * Raw TTY keyboard listener handling single-byte shortcuts and CSI arrow escape sequences.
 */
export function attachInput(handlers) {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    return () => {};
  }

  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');

  let escTimer = null;

  function onData(chunk) {
    if (escTimer) {
      clearTimeout(escTimer);
      escTimer = null;
    }

    // Handle standalone Escape vs escape sequences (arrows)
    if (chunk === '\x1b') {
      escTimer = setTimeout(() => {
        handlers.onQuit?.();
      }, 40);
      return;
    }

    if (chunk.startsWith('\x1b[')) {
      if (chunk.includes('\x1b[A')) handlers.onLook?.(0, 0.08, 0);
      if (chunk.includes('\x1b[B')) handlers.onLook?.(0, -0.08, 0);
      if (chunk.includes('\x1b[C')) handlers.onLook?.(0.09, 0, 0);
      if (chunk.includes('\x1b[D')) handlers.onLook?.(-0.09, 0, 0);
      return;
    }

    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      switch (ch) {
        case 'q':
        case 'Q':
        case '\x03': // Ctrl+C
          handlers.onQuit?.();
          return;
        case 'm':
        case 'M':
          handlers.onCycleMode?.();
          break;
        case 'r':
        case 'R':
          handlers.onReseed?.();
          break;
        case 'b':
        case 'B':
          handlers.onNextBiome?.();
          break;
        case ' ':
          handlers.onTogglePause?.();
          break;
        case 'h':
        case 'H':
        case '?':
          handlers.onToggleHud?.();
          break;
        case '+':
        case '=':
          handlers.onSpeedDelta?.(0.2);
          break;
        case '-':
        case '_':
          handlers.onSpeedDelta?.(-0.2);
          break;
        case 'w':
        case 'W':
          handlers.onLook?.(0, 0.07, 0);
          break;
        case 's':
        case 'S':
          handlers.onLook?.(0, -0.07, 0);
          break;
        case 'a':
        case 'A':
          handlers.onLook?.(-0.08, 0, -0.45);
          break;
        case 'd':
        case 'D':
          handlers.onLook?.(0.08, 0, 0.45);
          break;
      }
    }
  }

  stdin.on('data', onData);

  return () => {
    if (escTimer) clearTimeout(escTimer);
    stdin.off('data', onData);
    try {
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
    } catch {
      // Ignore cleanup errors on already-closed stdin
    }
  };
}
