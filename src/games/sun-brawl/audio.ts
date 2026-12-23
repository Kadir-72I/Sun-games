class SunBrawlAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq: number, endFreq: number, dur: number, type: OscillatorType = 'triangle', vol = 0.18, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playAttack(kind: string) {
    if (kind === 'shotgun') {
      this.playTone(170, 48, 0.16, 'sawtooth', 0.24);
      this.playTone(320, 90, 0.1, 'square', 0.12);
    } else if (kind === 'sniper') {
      this.playTone(960, 180, 0.22, 'sawtooth', 0.22);
    } else if (kind === 'wave') {
      this.playTone(440, 660, 0.18, 'sine', 0.2);
      this.playTone(554, 880, 0.16, 'triangle', 0.14, 0.03);
    } else if (kind === 'lob') {
      this.playTone(280, 560, 0.16, 'sine', 0.16);
    } else if (kind === 'melee') {
      this.playTone(210, 75, 0.1, 'triangle', 0.22);
    } else if (kind === 'poison_fan') {
      this.playTone(840, 380, 0.09, 'triangle', 0.16);
    } else {
      this.playTone(520, 180, 0.09, 'square', 0.14);
    }
  }

  playSuper() {
    this.playTone(330, 660, 0.22, 'sawtooth', 0.22);
    this.playTone(494, 988, 0.26, 'triangle', 0.2, 0.05);
  }

  playGadget() {
    this.playTone(620, 1240, 0.15, 'sine', 0.2);
  }

  playHit() {
    this.playTone(380, 150, 0.06, 'triangle', 0.13);
  }

  playExplosion() {
    this.playTone(130, 32, 0.34, 'sawtooth', 0.28);
    this.playTone(240, 55, 0.24, 'square', 0.15);
  }

  playPickup(isGem = false) {
    this.playTone(isGem ? 660 : 520, isGem ? 1180 : 880, 0.14, 'sine', 0.2);
    this.playTone(isGem ? 880 : 740, isGem ? 1560 : 1120, 0.14, 'triangle', 0.16, 0.05);
  }

  playElimination() {
    this.playTone(523, 659, 0.12, 'triangle', 0.22);
    this.playTone(659, 1046, 0.22, 'sawtooth', 0.18, 0.08);
  }

  playGoal() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playTone(f, f * 1.02, 0.28, 'sawtooth', 0.18, i * 0.09);
    });
  }

  playStarrTap(step: number, upgraded: boolean) {
    const base = 360 + step * 95;
    this.playTone(base, base * (upgraded ? 1.65 : 1.18), 0.16, 'triangle', 0.24);
    if (upgraded) {
      this.playTone(base * 1.4, base * 2.1, 0.28, 'sine', 0.24, 0.05);
      this.playTone(base * 2.0, base * 2.4, 0.22, 'triangle', 0.16, 0.1);
    }
  }

  playStarrReveal(rarity: string) {
    const fanfare =
      rarity === 'legendary' || rarity === 'mythic'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [440, 554.37, 659.25, 880];
    fanfare.forEach((f, i) => {
      this.playTone(f, f * 1.015, 0.34, 'triangle', 0.22, i * 0.075);
      this.playTone(f * 0.5, f * 0.5, 0.28, 'sine', 0.14, i * 0.075);
    });
  }

  playVictory(won: boolean) {
    const notes = won ? [392, 523.25, 659.25, 783.99] : [330, 293.66, 246.94];
    notes.forEach((f, i) => {
      this.playTone(f, f, 0.26, 'triangle', 0.2, i * 0.1);
    });
  }

  playSuperReady() {
    this.playTone(587.33, 880, 0.16, 'triangle', 0.2);
    this.playTone(880, 1174.66, 0.22, 'sine', 0.22, 0.06);
  }

  playPin(kind: string) {
    if (kind === 'angry') {
      this.playTone(240, 140, 0.14, 'sawtooth', 0.14);
    } else if (kind === 'fire') {
      this.playTone(460, 920, 0.15, 'triangle', 0.16);
    } else {
      this.playTone(580, 880, 0.12, 'sine', 0.16);
      this.playTone(880, 1080, 0.12, 'triangle', 0.13, 0.05);
    }
  }

  playMultiKill(count: number) {
    const base = count >= 3 ? 660 : 523.25;
    this.playTone(base, base * 1.25, 0.16, 'sawtooth', 0.2);
    this.playTone(base * 1.25, base * 1.5, 0.22, 'triangle', 0.22, 0.07);
    if (count >= 3) {
      this.playTone(base * 1.5, base * 2.0, 0.28, 'sine', 0.22, 0.14);
    }
  }

  playKudos() {
    this.playTone(620, 980, 0.11, 'sine', 0.18);
    this.playTone(980, 1320, 0.16, 'triangle', 0.18, 0.05);
  }

  playMatchStart() {
    this.playTone(330, 440, 0.15, 'triangle', 0.2);
    this.playTone(440, 660, 0.22, 'sawtooth', 0.2, 0.12);
  }
}

export const brawlAudio = new SunBrawlAudio();
