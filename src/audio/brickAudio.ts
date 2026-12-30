/**
 * 纯 Web Audio API 硬质 ABS 乐高积木清脆音效引擎
 * - 单步精拼：完整「咔(0ms) — 哒(22ms)」清脆硬质塑料双拍，高脆度、零低频发闷；
 * - 连续快拼 /「拼完本节」：自动触发连发柔化（86ms 听觉节流 + 总线 DynamicsCompressor 防刺耳）；
 * - 专属交互音：3D 礼盒拆封、圆形金牌轻叩共鸣、物理推倒/拨动/时光倒流、完工木琴和弦。
 */
class BrickAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private rawNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastSnapTime = 0;
  private rapidStreak = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** 在用户首次点击或按键时唤醒被浏览器自动播放策略挂起的 AudioContext */
  public unlockOnUserGesture(): void {
    if (this.muted) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /** 开场拆开 3D 礼盒：丝带解开轻脆啵声 + 纸盒翻盖轻响 + 两音迎宾木琴 */
  public playGiftUnbox(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;

    const now = ctx.currentTime;
    this.triggerCrispPlasticClick(ctx, out, now, 3200, 0.22, 0.012, 4.5);
    this.triggerPlasticModalPing(ctx, out, now, 1650, 0.14, 0.016);
    this.triggerCrispPlasticClick(ctx, out, now + 0.11, 1900, 0.14, 0.018, 2.5);
    this.playMarimbaNote(ctx, out, 523.25, now + 0.05, 0.075, 0.22);
    this.playMarimbaNote(ctx, out, 783.99, now + 0.14, 0.085, 0.28);
  }

  /** 开场 2.75 秒波浪拼装演示节奏音效 */
  public playIntroWaveTick(progress: number): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    const pitchScale = (0.86 + p * 0.24) * (1 + (Math.random() - 0.5) * 0.08);
    const vol = 0.42 + p * 0.12;
    this.triggerCrispPlasticClick(ctx, out, now, 2750 * pitchScale, 0.24 * vol, 0.008, 3.2);
    this.triggerPlasticModalPing(ctx, out, now, 2400 * pitchScale, 0.15 * vol, 0.0095);
    this.triggerPlasticModalPing(ctx, out, now, 1250 * pitchScale, 0.1 * vol, 0.0085);
  }

  /** 开场拼装演示收尾：温润轻亮的木琴落定三音 */
  public playIntroFinish(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, out, 523.25, now, 0.065, 0.2);
    this.playMarimbaNote(ctx, out, 659.25, now + 0.075, 0.075, 0.22);
    this.playMarimbaNote(ctx, out, 783.99, now + 0.15, 0.085, 0.28);
  }

  private ensureContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      const gentleRollOff = this.ctx.createBiquadFilter();
      gentleRollOff.type = 'lowpass';
      gentleRollOff.frequency.setValueAtTime(7200, this.ctx.currentTime);
      gentleRollOff.Q.setValueAtTime(0.6, this.ctx.currentTime);

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.06, this.ctx.currentTime);

      gentleRollOff.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.masterBus = gentleRollOff;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.rawNoiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.04);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.rawNoiseBuffer = buffer;
    }

    return this.masterBus ? { ctx: this.ctx, out: this.masterBus } : null;
  }

  /**
   * 乐高 ABS 硬质塑料清脆“咔哒”拼合声
   * @param studCount 砖块占据颗粒数（1~12）
   */
  public playSnap(studCount = 2): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;

    const now = ctx.currentTime;
    const delta = now - this.lastSnapTime;

    const isRapid = delta < 0.2;
    const minInterval = isRapid ? 0.086 : 0.036;
    if (delta < minInterval) return;

    this.rapidStreak = isRapid ? Math.min(this.rapidStreak + 1, 10) : 0;
    this.lastSnapTime = now;

    const clampedStuds = Math.max(1, Math.min(12, studCount));
    const sizeScale = 1.09 - Math.log2(clampedStuds) * 0.045;
    const scale = sizeScale * (1 + (Math.random() - 0.5) * 0.08);

    if (this.rapidStreak >= 2) {
      const volScale = 0.52;
      const softScale = scale * 0.88;
      this.triggerCrispPlasticClick(ctx, out, now, 2800 * softScale, 0.28 * volScale, 0.0085, 3.5);
      this.triggerPlasticModalPing(ctx, out, now, 2550 * softScale, 0.18 * volScale, 0.01);
      this.triggerPlasticModalPing(ctx, out, now, 1300 * softScale, 0.12 * volScale, 0.009);
      return;
    }

    this.triggerCrispPlasticClick(ctx, out, now, 5400 * scale, 0.14, 0.0065, 6);
    this.triggerPlasticModalPing(ctx, out, now, 3600 * scale, 0.08, 0.008);

    const snapTime = now + 0.022 + Math.random() * 0.004;
    this.triggerCrispPlasticClick(ctx, out, snapTime, 3200 * scale, 0.34, 0.01, 6.5);
    this.triggerPlasticModalPing(ctx, out, snapTime, 2850 * scale, 0.22, 0.012);
    this.triggerPlasticModalPing(ctx, out, snapTime, 5750 * scale, 0.11, 0.0085);
    this.triggerPlasticModalPing(ctx, out, snapTime, 1350 * scale, 0.11, 0.01);
  }

  private triggerCrispPlasticClick(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    highpassFreq: number,
    volume: number,
    duration: number,
    peakGainDb: number,
  ): void {
    if (!this.rawNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.rawNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(highpassFreq, startTime);

    const peak = ctx.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.setValueAtTime(Math.min(7200, highpassFreq * 1.4), startTime);
    peak.Q.setValueAtTime(1.5, startTime);
    peak.gain.setValueAtTime(peakGainDb, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + duration);

    src.connect(hp);
    hp.connect(peak);
    peak.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.004);
  }

  private triggerPlasticModalPing(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    freq: number,
    volume: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.004);
  }

  /** 点击圆形金牌时的轻快叮当共鸣 */
  public playMedalChime(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    this.triggerCrispPlasticClick(ctx, out, now, 4200, 0.14, 0.007, 4.5);
    this.playMarimbaNote(ctx, out, 880, now, 0.075, 0.24);
    this.playMarimbaNote(ctx, out, 1174.66, now + 0.07, 0.08, 0.3);
  }

  /** 物理推倒散落一地：多波次乐高塑料清脆瀑布哗啦声 */
  public playCollapseClatter(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    this.triggerCrispPlasticClick(ctx, out, now, 1800, 0.28, 0.016, 4.0);
    this.triggerPlasticModalPing(ctx, out, now, 980, 0.16, 0.02);

    for (let i = 0; i < 24; i++) {
      const progress = i / 23;
      const offset = 0.06 + progress * progress * 0.82 + Math.random() * 0.035;
      const baseFreq = 2100 + Math.random() * 2600;
      const vol = (0.14 - progress * 0.08) * (0.75 + Math.random() * 0.45);
      this.triggerCrispPlasticClick(ctx, out, now + offset, baseFreq, vol, 0.008, 3.2);
      this.triggerPlasticModalPing(ctx, out, now + offset, baseFreq * 0.88, vol * 0.5, 0.009);
    }
  }

  /** 点击拨动散落积木堆时的轻脆拨散声 */
  public playPokeClatter(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    for (let i = 0; i < 5; i++) {
      const offset = i * 0.026 + Math.random() * 0.012;
      const baseFreq = 2600 + Math.random() * 1900;
      const vol = 0.09 + Math.random() * 0.06;
      this.triggerCrispPlasticClick(ctx, out, now + offset, baseFreq, vol, 0.0075, 3.5);
      this.triggerPlasticModalPing(ctx, out, now + offset, baseFreq * 0.9, vol * 0.45, 0.0085);
    }
  }

  /** 时光倒流复原：渐强上扬的清脆积木回吸音律 */
  public playRewind(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const p = i / (steps - 1);
      const offset = p * 0.85;
      const freq = 1800 + p * 2400;
      const vol = 0.05 + p * 0.1;
      this.triggerCrispPlasticClick(ctx, out, now + offset, freq, vol, 0.007, 3.5);
      this.triggerPlasticModalPing(ctx, out, now + offset, freq * 0.85, vol * 0.45, 0.008);
    }
    this.playMarimbaNote(ctx, out, 523.25, now + 0.92, 0.07);
    this.playMarimbaNote(ctx, out, 659.25, now + 1.02, 0.08);
    this.playMarimbaNote(ctx, out, 783.99, now + 1.12, 0.095);
  }

  /** 拆盒/零件盘点散开哗啦声 */
  public playDisassemble(): void {
    const audio = this.ensureContext();
    if (!audio || !this.rawNoiseBuffer) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    for (let i = 0; i < 10; i++) {
      const offset = i * 0.032 + Math.random() * 0.014;
      const baseFreq = 2400 + Math.random() * 2000;
      const vol = 0.08 + Math.random() * 0.08;
      this.triggerCrispPlasticClick(ctx, out, now + offset, baseFreq, vol, 0.008, 3.5);
      this.triggerPlasticModalPing(ctx, out, now + offset, baseFreq * 0.92, vol * 0.48, 0.0085);
    }
  }

  /** 单个小节完成：温润克制的原声木琴双敲 */
  public playSubStepDone(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, out, 523.25, now, 0.075);
    this.playMarimbaNote(ctx, out, 659.25, now + 0.08, 0.085);
  }

  /** 单个大步骤完成：温暖原声木琴三音轻敲 */
  public playStepDone(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      this.playMarimbaNote(ctx, out, freq, now + i * 0.075, 0.09);
    });
  }

  /** 全部 4,107 块完工：清亮温暖的原声木琴庆祝和弦 */
  public playVictory(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      this.playMarimbaNote(ctx, out, freq, now + i * 0.09, 0.1, 0.42);
    });
  }

  private playMarimbaNote(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    startTime: number,
    volume: number,
    decay = 0.22,
  ): void {
    const fund = ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, startTime);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 4, startTime);

    const fundGain = ctx.createGain();
    fundGain.gain.setValueAtTime(0.0008, startTime);
    fundGain.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    fundGain.gain.exponentialRampToValueAtTime(0.0008, startTime + decay);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.0008, startTime);
    overGain.gain.linearRampToValueAtTime(volume * 0.22, startTime + 0.003);
    overGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.032);

    fund.connect(fundGain);
    fundGain.connect(out);
    overtone.connect(overGain);
    overGain.connect(out);

    fund.start(startTime);
    fund.stop(startTime + decay + 0.02);
    overtone.start(startTime);
    overtone.stop(startTime + 0.04);
  }
}

export const brickAudio = new BrickAudioEngine();
