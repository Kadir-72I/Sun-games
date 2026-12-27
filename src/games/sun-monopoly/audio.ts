import { coreAudio } from '../../engine/audio';

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  gainVal = 0.08,
  endFreq?: number,
  delaySec = 0,
): void {
  const ctx = coreAudio.ensureContext();
  const out = coreAudio.getSfxNode();
  if (!ctx || !out || !coreAudio.tryAcquireVoice(durationSec + delaySec, 18)) return;
  if (gainVal <= 0.001) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const startAt = ctx.currentTime + Math.max(0, delaySec);
  osc.frequency.setValueAtTime(freq, startAt);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startAt + durationSec);
  gain.gain.setValueAtTime(gainVal, startAt);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);
  osc.connect(gain);
  gain.connect(out);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);
}

export const monopolyAudio = {
  playDiceRoll() {
    for (let i = 0; i < 4; i++) {
      tone(240 + Math.random() * 190, 0.05, 'square', 0.04, 140, i * 0.055);
    }
  },
  playCashIn() {
    tone(587, 0.09, 'sine', 0.09);
    tone(880, 0.16, 'sine', 0.09, undefined, 0.07);
  },
  playCashOut() {
    tone(330, 0.12, 'triangle', 0.07, 190);
  },
  playBuild() {
    tone(220, 0.07, 'square', 0.07);
    tone(330, 0.09, 'triangle', 0.08, undefined, 0.065);
    tone(440, 0.14, 'triangle', 0.08, undefined, 0.13);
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
      tone(f, 0.22, 'triangle', 0.1, undefined, i * 0.11);
    });
  },
};
