let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

const PENTATONIC_HZ = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99];

/**
 * Tactile haptic signatures for mobile Android devices.
 */
export function triggerHaptic(
  pattern: "tick" | "seal" | "detent" | "undo"
): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    if (pattern === "tick") navigator.vibrate(8);
    else if (pattern === "detent") navigator.vibrate(6);
    else if (pattern === "seal") navigator.vibrate([12, 24, 18]);
    else navigator.vibrate(10);
  } catch {
    // Ignore restricted vibration contexts
  }
}

/**
 * Warm, muted ceramic/wooden seal tone that ascends gently along a calm
 * pentatonic scale as you seal habits throughout the day.
 */
export function playPentatonicSeal(
  enabled: boolean,
  completedIndex = 0
): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const baseFreq =
    PENTATONIC_HZ[Math.abs(completedIndex) % PENTATONIC_HZ.length];
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const gain = ctx.createGain();
  const harmonicGain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(baseFreq, now);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.065);

  harmonic.type = "triangle";
  harmonic.frequency.setValueAtTime(baseFreq * 1.5, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.075, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

  harmonicGain.gain.setValueAtTime(0.001, now);
  harmonicGain.gain.linearRampToValueAtTime(0.02, now + 0.012);
  harmonicGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

  osc.connect(gain);
  harmonic.connect(harmonicGain);
  gain.connect(ctx.destination);
  harmonicGain.connect(ctx.destination);

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + 0.15);
  harmonic.stop(now + 0.1);
}

/**
 * Warm, muted ~45ms ceramic/wooden tap for completing a habit or task.
 */
export function playCompleteTap(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(780, now + 0.042);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.075, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

/**
 * Barely-there neutral soft click for skip, move, or undo.
 */
export function playUndoClick(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(360, now);
  osc.frequency.exponentialRampToValueAtTime(260, now + 0.032);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.045);
}

/**
 * Quiet two-note warm harmonic chime when all habits for Today are cleared.
 */
export function playClearChime(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [440, 554.37]; // A4 -> C#5 soft major third

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.055, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
}
