// Web Audio synthesizer tuned for iOS Safari audio unlock on first user interaction.
let sharedCtx: AudioContext | null = null;

function ensureContext(): AudioContext | null {
  try {
    const AudioCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!sharedCtx) sharedCtx = new AudioCtor();
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  ensureContext();
}

export function playShutterSound(enabled: boolean) {
  if (!enabled) return;
  try {
    const ctx = ensureContext();
    if (!ctx) return;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.16);
    const buffer = ctx.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      data[i] =
        (Math.random() * 2 - 1) *
        (0.8 * Math.exp(-t * 95) + (t > 0.065 ? 0.5 * Math.exp(-(t - 0.065) * 120) : 0));
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 1700;
    filter.Q.value = 0.7;
    gain.gain.value = 0.35;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  } catch {
    // Ignore audio errors on muted/locked browsers
  }
}

export function playCountdownTick(enabled: boolean, finalTick = false) {
  if (!enabled) return;
  try {
    const ctx = ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = finalTick ? 880 : 540;
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(finalTick ? 0.14 : 0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (finalTick ? 0.14 : 0.09));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch {
    // Ignore audio errors
  }
}

export function triggerHaptic(pattern: number | number[] = 12) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // iOS Safari ignores navigator.vibrate gracefully
  }
}
