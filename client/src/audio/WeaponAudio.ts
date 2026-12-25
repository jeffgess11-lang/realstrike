import type { WeaponCategory } from '@realstrike/shared';

export class WeaponAudio {
  private ctx: AudioContext | null = null;
  public volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (this.volume <= 0.001) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playFire(category: WeaponCategory, suppressed = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration =
      category === 'sniper' || category === 'shotgun'
        ? 0.22
        : category === 'smg'
          ? 0.08
          : 0.12;

    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = suppressed ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      suppressed
        ? 850
        : category === 'sniper'
          ? 1200
          : category === 'smg'
            ? 2100
            : category === 'shotgun'
              ? 900
              : 1500,
      now
    );

    const gain = ctx.createGain();
    const peak = this.volume * (suppressed ? 0.45 : category === 'sniper' ? 1.1 : 0.8);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq =
      category === 'sniper' ? 140 : category === 'shotgun' ? 115 : category === 'smg' ? 210 : 165;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);

    oscGain.gain.setValueAtTime(peak * 0.7, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 520, 0.04, 0.35);
    this.playTone(ctx, now + 0.28, 760, 0.045, 0.4);
  }

  public playHitmarker(isHeadshot = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, ctx.currentTime, isHeadshot ? 1480 : 980, 0.035, 0.42);
  }

  public playElimination(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 880, 0.06, 0.35);
    this.playTone(ctx, now + 0.06, 1320, 0.09, 0.4);
  }

  public playObjectiveCue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 523, 0.08, 0.35);
    this.playTone(ctx, now + 0.09, 659, 0.08, 0.35);
    this.playTone(ctx, now + 0.18, 784, 0.14, 0.4);
  }

  public playFootstep(sprinting = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(sprinting ? 115 : 92, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);
    gain.gain.setValueAtTime(this.volume * (sprinting ? 0.22 : 0.14), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playJump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    gain.gain.setValueAtTime(this.volume * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playLand(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.09);
    gain.gain.setValueAtTime(this.volume * 0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, ctx.currentTime, 740, 0.025, 0.22);
  }

  public playEmpty(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, ctx.currentTime, 340, 0.025, 0.35);
  }

  private playTone(
    ctx: AudioContext,
    when: number,
    freq: number,
    dur: number,
    volScale: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(this.volume * volScale, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.01);
  }
}
