import { coreAudio } from '../../engine/audio';

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  gainVal = 0.08,
  endFreq?: number,
): void {
  const ctx = coreAudio.ensureContext();
  if (!ctx || coreAudio.getSettings().muted) return;
  const vol = gainVal * coreAudio.getSettings().sfxVolume;
  if (vol <= 0.001) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export const monopolyAudio = {
  playDiceRoll() {
    for (let i = 0; i < 4; i++) {
      setTimeout(() => tone(240 + Math.random() * 190, 0.05, 'square', 0.04, 140), i * 55);
    }
  },
  playCashIn() {
    tone(587, 0.09, 'sine', 0.09);
    setTimeout(() => tone(880, 0.16, 'sine', 0.09), 70);
  },
  playCashOut() {
    tone(330, 0.12, 'triangle', 0.07, 190);
  },
  playBuild() {
    tone(220, 0.07, 'square', 0.07);
    setTimeout(() => tone(330, 0.09, 'triangle', 0.08), 65);
    setTimeout(() => tone(440, 0.14, 'triangle', 0.08), 130);
  },
  playCard() {
    tone(520, 0.08, 'sine', 0.07, 740);
  },
  playAuctionGavel() {
    tone(160, 0.12, 'sawtooth', 0.09, 75);
  },
  playJail() {
    tone(180, 0.22, 'sawtooth', 0.08, 95);
  },
  playVictory() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => tone(f, 0.22, 'triangle', 0.1), i * 110);
    });
  },
};
