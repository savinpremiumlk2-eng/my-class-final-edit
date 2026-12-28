let sharedAudioCtx: AudioContext | null = null;
let autoUnlockBound = false;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/** Unlocks Web Audio on mobile browsers inside a user gesture (tap / click / keydown). */
export function unlockScanAudio(): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    // Play a tiny silent buffer so iOS Safari / Android Chrome fully unlocks the audio route.
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function bindAutoUnlockOnce(): void {
  if (autoUnlockBound || typeof window === 'undefined') return;
  autoUnlockBound = true;
  const handler = () => {
    unlockScanAudio();
    if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
      window.removeEventListener('pointerdown', handler, true);
      window.removeEventListener('touchstart', handler, true);
      window.removeEventListener('keydown', handler, true);
    }
  };
  window.addEventListener('pointerdown', handler, true);
  window.addEventListener('touchstart', handler, true);
  window.addEventListener('keydown', handler, true);
}

bindAutoUnlockOnce();

function playTone(
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.28,
): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const startNow = () => {
    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch {
      // Ignore audio errors on restricted devices
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(startNow).catch(() => {});
  } else {
    startNow();
  }
}

export function playScanSound(kind: 'success' | 'warning' | 'error' | 'payment', muted = false): void {
  if (muted) return;
  try {
    if (kind === 'success') {
      // Crisp barcode-scanner style double beep that cuts through classroom noise
      playTone(1046.5, 0, 0.095, 'triangle', 0.3);
      playTone(1568, 0.095, 0.14, 'sine', 0.32);
    } else if (kind === 'payment') {
      // Bright ascending 3-note chime for confirmed fee payments
      playTone(880, 0, 0.09, 'triangle', 0.28);
      playTone(1174.66, 0.085, 0.09, 'triangle', 0.3);
      playTone(1568, 0.17, 0.2, 'sine', 0.32);
    } else if (kind === 'warning') {
      playTone(520, 0, 0.13, 'triangle', 0.28);
      playTone(440, 0.15, 0.16, 'triangle', 0.28);
    } else {
      playTone(210, 0, 0.18, 'sawtooth', 0.22);
      playTone(170, 0.19, 0.24, 'sawtooth', 0.22);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

/** Plays a loud red alert tone and speaks "Not paid!" aloud clearly. */
export function speakNotPaid(muted = false): void {
  if (muted || typeof window === 'undefined') return;
  try {
    // Sharp unmistakable double buzz so it cuts through noisy classrooms immediately
    playTone(230, 0, 0.16, 'sawtooth', 0.34);
    playTone(185, 0.17, 0.22, 'sawtooth', 0.36);

    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('Not paid!');
      utterance.lang = 'en-US';
      utterance.rate = 0.92;
      utterance.pitch = 1.0;
      utterance.volume = 1;
      window.setTimeout(() => {
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          // ignore speech playback errors on restricted devices
        }
      }, 220);
    } else {
      playTone(160, 0.42, 0.24, 'sawtooth', 0.34);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}
