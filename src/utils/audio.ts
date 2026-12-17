let sharedAudioCtx: AudioContext | null = null;
let sharedMasterOut: AudioNode | null = null;
let pendingSpeechTimer: number | null = null;
let lastSpokenPhrase = '';
let lastSpokenAt = 0;

function getAudioChain(): { ctx: AudioContext; out: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
    const compressor = sharedAudioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, sharedAudioCtx.currentTime);
    compressor.knee.setValueAtTime(12, sharedAudioCtx.currentTime);
    compressor.ratio.setValueAtTime(8, sharedAudioCtx.currentTime);
    compressor.attack.setValueAtTime(0.002, sharedAudioCtx.currentTime);
    compressor.release.setValueAtTime(0.12, sharedAudioCtx.currentTime);

    const masterGain = sharedAudioCtx.createGain();
    masterGain.gain.setValueAtTime(1.45, sharedAudioCtx.currentTime);

    compressor.connect(masterGain);
    masterGain.connect(sharedAudioCtx.destination);
    sharedMasterOut = compressor;
  }

  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }

  return sharedMasterOut ? { ctx: sharedAudioCtx, out: sharedMasterOut } : null;
}

function playTone(
  frequency: number,
  durationSec: number,
  startOffsetSec = 0,
  type: OscillatorType = 'triangle',
  gainPeak = 0.72
): void {
  const chain = getAudioChain();
  if (!chain) return;

  const { ctx, out } = chain;
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.setValueAtTime(gainPeak, Math.max(now + 0.01, now + durationSec - 0.025));
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

  osc.connect(gain);
  gain.connect(out);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

function speakVoicePrompt(
  phrase: string,
  enabled: boolean,
  delayMs: number,
  minIntervalMs: number,
  rate = 1.04
): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const now = Date.now();
  if (lastSpokenPhrase === phrase && now - lastSpokenAt < minIntervalMs) return;
  lastSpokenPhrase = phrase;
  lastSpokenAt = now;

  try {
    const synth = window.speechSynthesis;
    if (pendingSpeechTimer !== null) {
      window.clearTimeout(pendingSpeechTimer);
      pendingSpeechTimer = null;
    }
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.lang = 'id-ID';
    utterance.volume = 1;
    utterance.rate = rate;
    utterance.pitch = 1.0;

    const voices = synth.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) {
      utterance.voice = idVoice;
    }

    pendingSpeechTimer = window.setTimeout(() => {
      pendingSpeechTimer = null;
      try {
        synth.speak(utterance);
      } catch {
        // Ignore if speech synthesis is blocked by browser autoplay policy
      }
    }, delayMs);
  } catch {
    // Ignore if browser rejects speech synthesis
  }
}

export function speakSuccessPrompt(enabled: boolean): void {
  speakVoicePrompt('Berhasil', enabled, 180, 350, 1.06);
}

export function speakRetryPrompt(enabled: boolean): void {
  speakVoicePrompt('Coba lagi', enabled, 220, 550, 1.02);
}

export function playSuccessBeep(enabled: boolean, withVoice = true): void {
  if (!enabled) return;
  playTone(1174.66, 0.09, 0, 'triangle', 0.75);
  playTone(1567.98, 0.13, 0.09, 'triangle', 0.8);
  playTone(2349.32, 0.07, 0.09, 'sine', 0.35);
  if (withVoice) {
    speakSuccessPrompt(true);
  }
}

export function playDuplicateBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(698.46, 0.1, 0, 'triangle', 0.8);
  playTone(698.46, 0.11, 0.13, 'triangle', 0.8);
}

export function playErrorBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(310, 0.13, 0, 'sawtooth', 0.82);
  playTone(205, 0.17, 0.13, 'sawtooth', 0.86);
  speakRetryPrompt(true);
}
