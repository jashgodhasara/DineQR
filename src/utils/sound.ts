/**
 * Synthesizes a loud, realistic metallic Restaurant Order Bell ("ding-ding-ding!")
 * using harmonic partials via the Web Audio API, with automatic browser autoplay unlock.
 */
let sharedAudioCtx: AudioContext | null = null;
let unlockRegistered = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unlocks browser AudioContext on the first user interaction so incoming
 * remote WebSocket orders from customer phones can ring the bell immediately.
 */
export function registerAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockRegistered) return;
  unlockRegistered = true;

  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

function strikeMetallicBell(ctx: AudioContext, startTime: number, volume = 0.36): void {
  // Bright brass/steel counter bell harmonic series
  const partials: { freq: number; amp: number; decay: number }[] = [
    { freq: 1174.66, amp: 1.0, decay: 1.05 }, // D6 fundamental
    { freq: 2349.32, amp: 0.55, decay: 0.72 }, // 2nd harmonic
    { freq: 3520.0, amp: 0.32, decay: 0.48 }, // Bright shimmer
    { freq: 4698.64, amp: 0.2, decay: 0.32 }, // Metallic ping attack
  ];

  const master = ctx.createGain();
  master.gain.setValueAtTime(volume, startTime);
  master.connect(ctx.destination);

  for (const p of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(p.amp, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + p.decay);

    osc.connect(gain);
    gain.connect(master);
    osc.start(startTime);
    osc.stop(startTime + p.decay + 0.04);
  }
}

/**
 * Plays an unmistakable restaurant POS order bell ("Ding! Ding! Ding!")
 * plus gentle vibration on mobile/tablet devices.
 */
export function playOrderBell(): void {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      const now = ctx.currentTime + 0.01;
      strikeMetallicBell(ctx, now, 0.38);
      strikeMetallicBell(ctx, now + 0.24, 0.42);
      strikeMetallicBell(ctx, now + 0.48, 0.45);
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([220, 100, 220, 100, 260]);
    }
  } catch {
    // Silent fallback
  }
}

export const playOrderChime = playOrderBell;

export function playSettlementTick(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.01;
    strikeMetallicBell(ctx, now, 0.24);
  } catch {
    // Silent fallback
  }
}
