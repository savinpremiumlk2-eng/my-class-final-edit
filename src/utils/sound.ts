let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', gainPeak = 0.18): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playScanSound(kind: 'success' | 'warning' | 'error', muted = false): void {
  if (muted) return;
  try {
    if (kind === 'success') {
      playTone(880, 0, 0.11, 'sine', 0.2);
      playTone(1320, 0.1, 0.16, 'sine', 0.22);
    } else if (kind === 'warning') {
      playTone(540, 0, 0.12, 'triangle', 0.2);
      playTone(540, 0.15, 0.14, 'triangle', 0.2);
    } else {
      playTone(220, 0, 0.28, 'sawtooth', 0.16);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

/** Speaks "Not paid" aloud (with a short alert-tone fallback if speech synthesis is unavailable). */
export function speakNotPaid(muted = false): void {
  if (muted || typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('Not paid');
      utterance.lang = 'en-US';
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.volume = 1;
      window.setTimeout(() => {
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          // ignore speech playback errors on restricted devices
        }
      }, 180);
    } else {
      playTone(440, 0.18, 0.14, 'triangle', 0.22);
      playTone(330, 0.34, 0.2, 'triangle', 0.22);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

