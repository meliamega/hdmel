let sharedAudioCtx: AudioContext | null = null;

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

function playTone(
  frequency: number,
  durationSec: number,
  startOffsetSec = 0,
  type: OscillatorType = 'sine',
  gainPeak = 0.14
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playSuccessBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(1046.5, 0.08, 0, 'sine', 0.14);
  playTone(1318.5, 0.11, 0.08, 'sine', 0.14);
}

export function playDuplicateBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(620, 0.09, 0, 'triangle', 0.15);
  playTone(620, 0.09, 0.12, 'triangle', 0.15);
}

export function playErrorBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(220, 0.14, 0, 'sawtooth', 0.12);
  playTone(175, 0.18, 0.14, 'sawtooth', 0.12);
}
