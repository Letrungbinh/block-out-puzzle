/**
 * Bộ tổng hợp Âm thanh & Nhạc nền Web Audio API thuần (Chặng 6):
 *  - Không dùng bất kỳ file nhạc/âm thanh sao chép nào từ bên ngoài (0 KB asset).
 *  - Hiệu ứng (SFX): nhấc khối, trượt ô, chạm khối băng, thoát cổng, tách lớp, vỡ băng, thắng/thua.
 *  - Nhạc nền (BGM): giai điệu puzzle vui nhộn, sôi động 124 BPM gồm 8 ô nhịp (A + B),
 *    kết hợp bass nhảy quãng tám, hợp âm đệm phách nghịch (off-beat), giai điệu xylophone tươi sáng
 *    và bộ trống nhẹ (kick mềm + hi-hat shaker).
 */

const NOTE: Record<string, number> = {
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
};

interface BarPattern {
  // 8 bước móc đơn cho bass nhảy sôi động
  bass: Array<string | null>;
  // Hợp âm đánh nảy vào phách nghịch (step 2, 6) tạo nhịp vui tươi
  chord: string[];
  // Giai điệu chính xylophone/marimba tươi sáng (8 bước)
  melody: Array<string | null>;
}

// 8 ô nhịp vui nhộn (4 ô A + 4 ô B cao trào lên C6) kiểu game puzzle mobile sôi động
const BGM_BARS: BarPattern[] = [
  // Ô 1: C Major
  {
    bass: ['C3', null, 'G3', null, 'C3', null, 'G3', 'E3'],
    chord: ['C4', 'E4', 'G4'],
    melody: ['E5', 'G5', null, 'E5', 'C5', 'D5', 'E5', null],
  },
  // Ô 2: G Major
  {
    bass: ['G2', null, 'D3', null, 'G2', null, 'B2', 'D3'],
    chord: ['B3', 'D4', 'G4'],
    melody: ['D5', 'G5', null, 'F5', 'E5', 'D5', 'B4', null],
  },
  // Ô 3: A Minor
  {
    bass: ['A2', null, 'E3', null, 'A2', null, 'E3', 'G3'],
    chord: ['C4', 'E4', 'A4'],
    melody: ['C5', 'E5', null, 'A5', 'G5', 'E5', 'C5', 'D5'],
  },
  // Ô 4: F Major -> G
  {
    bass: ['F2', null, 'C3', null, 'G2', null, 'D3', null],
    chord: ['A3', 'C4', 'F4'],
    melody: ['E5', 'D5', 'C5', 'A4', 'D5', null, 'G4', null],
  },
  // Ô 5: C Major (đoạn B sôi động hơn, giai điệu vút cao!)
  {
    bass: ['C3', null, 'G3', null, 'E3', null, 'G3', 'C3'],
    chord: ['E4', 'G4', 'C5'],
    melody: ['G5', 'E5', 'G5', 'A5', 'G5', null, 'E5', 'C5'],
  },
  // Ô 6: F Major
  {
    bass: ['F2', null, 'C3', null, 'F3', null, 'C3', 'A2'],
    chord: ['C4', 'F4', 'A4'],
    melody: ['A5', 'G5', 'F5', 'A5', 'G5', 'F5', 'E5', null],
  },
  // Ô 7: D Minor 7 -> G7
  {
    bass: ['D3', null, 'A3', null, 'G2', null, 'D3', 'B2'],
    chord: ['D4', 'F4', 'A4'],
    melody: ['F5', 'E5', 'D5', 'F5', 'G5', 'A5', 'B5', null],
  },
  // Ô 8: C Major kết câu nảy vui tai rồi vòng mượt lại Ô 1
  {
    bass: ['C3', null, 'G3', 'E3', 'C3', null, 'G2', null],
    chord: ['E4', 'G4', 'C5'],
    melody: ['C6', null, 'G5', 'E5', 'C5', null, 'D5', 'E5'],
  },
];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sfxMuted: boolean;
  private bgmMuted: boolean;

  // Bộ lập lịch nhạc nền (Lookahead Scheduler) ở tốc độ 124 BPM sôi động
  private bgmTimer: number | null = null;
  private bgmNextStepTime = 0;
  private bgmStepIndex = 0;
  private readonly stepDurationSec = 60 / 124 / 2; // 124 BPM -> mỗi móc đơn ~0.242s

  constructor() {
    this.sfxMuted = this.readFlag('blockout_sfx_muted', false);
    this.bgmMuted = this.readFlag('blockout_bgm_muted', false);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.bgmBus || !this.ctx) return;
        const targetGain = document.hidden || this.bgmMuted ? 0.0001 : 0.28;
        this.bgmBus.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.08);
      });
    }
  }

  private readFlag(key: string, fallback: boolean): boolean {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === '1';
    } catch {
      return fallback;
    }
  }

  private writeFlag(key: string, value: boolean): void {
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      // bỏ qua lỗi storage
    }
  }

  public isMuted(): boolean {
    return this.sfxMuted;
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  public toggleMute(): boolean {
    this.sfxMuted = !this.sfxMuted;
    this.writeFlag('blockout_sfx_muted', this.sfxMuted);
    return this.sfxMuted;
  }

  public toggleBgm(): boolean {
    this.bgmMuted = !this.bgmMuted;
    this.writeFlag('blockout_bgm_muted', this.bgmMuted);

    if (this.bgmMuted) {
      this.stopBgmLoop();
    } else {
      this.startBgmIfEnabled();
    }
    return this.bgmMuted;
  }

  /**
   * Cố gắng phát nhạc nền ngay khi mới vào trang.
   * Trả về `true` nếu trình duyệt cho phép phát ngay (`running`),
   * hoặc `false` nếu trình duyệt đang tạm chặn autoplay (`suspended`) chờ cú chạm đầu tiên.
   */
  public tryStartBgmNow(): boolean {
    if (this.bgmMuted) return true;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.startBgmIfEnabled();
    return ctx.state === 'running';
  }

  public isAudioRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public unlockAndStartBgm(): void {
    if (!this.bgmMuted) {
      this.startBgmIfEnabled();
    }
  }

  public destroy(): void {
    this.stopBgmLoop();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Mở rộng tần số lọc lên 3400Hz để tiếng xylophone & shaker sáng, vui nhộn nhưng vẫn sạch
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 3400;
      filter.Q.value = 0.6;

      const masterBgm = this.ctx.createGain();
      masterBgm.gain.value = this.bgmMuted ? 0.0001 : 0.28;

      masterBgm.connect(filter);
      filter.connect(this.ctx.destination);
      this.bgmBus = masterBgm;

      // Ngay khi trình duyệt chuyển AudioContext sang 'running', chạy lập lịch nhạc nền ngay lập tức
      this.ctx.addEventListener('statechange', () => {
        if (this.ctx?.state === 'running' && !this.bgmMuted && this.bgmTimer !== null) {
          this.scheduleBgmSteps();
        }
      });

      // Tạo sẵn mẫu nhiễu trắng ngắn (0.08s) dùng làm tiếng hi-hat / shaker nhẹ
      const sampleCount = Math.floor(this.ctx.sampleRate * 0.08);
      const buf = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.25));
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  // ======================== NHẠC NỀN SÔI ĐỘNG (124 BPM ARCADE PUZZLE) ========================

  private startBgmIfEnabled(): void {
    if (this.bgmMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;

    this.bgmBus.gain.setTargetAtTime(0.28, ctx.currentTime, 0.14);
    if (this.bgmTimer !== null) {
      if (ctx.state === 'running') this.scheduleBgmSteps();
      return;
    }

    this.bgmNextStepTime = ctx.currentTime + 0.04;
    this.bgmTimer = window.setInterval(() => this.scheduleBgmSteps(), 90);
    if (ctx.state === 'running') {
      this.scheduleBgmSteps();
    }
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.bgmBus && this.ctx) {
      this.bgmBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  private scheduleBgmSteps(): void {
    if (this.bgmMuted || !this.ctx || !this.bgmBus) return;
    // Nếu trình duyệt đang tạm khóa AudioContext (chưa có thao tác chuột/phím) hoặc đang ẩn tab
    // thì không đặt lịch dồn nốt; vừa mở khóa là nhạc chạy chuẩn nhịp 1 ngay lập tức!
    if (this.ctx.state !== 'running' || (typeof document !== 'undefined' && document.hidden)) {
      this.bgmNextStepTime = this.ctx.currentTime + 0.05;
      return;
    }

    while (this.bgmNextStepTime < this.ctx.currentTime + 0.24) {
      const barIdx = Math.floor(this.bgmStepIndex / 8) % BGM_BARS.length;
      const step = this.bgmStepIndex % 8;
      const bar = BGM_BARS[barIdx];
      const t = this.bgmNextStepTime;

      // 1. Trống kick mềm nảy đều ở phách 1 & 3 (step 0, 4)
      if (step === 0 || step === 4) {
        this.scheduleKick(t, step === 0 ? 0.22 : 0.16);
      }

      // 2. Hi-hat / shaker vui tai ở phách nghịch (step 2, 6) và tiếng gõ nhẹ trên các bước lẻ
      if (step === 2 || step === 6) {
        this.scheduleShaker(t, 0.09);
      } else if (step % 2 === 1) {
        this.scheduleShaker(t, 0.035);
      }

      // 3. Bass nhảy quãng tám tạo độ nảy sôi động
      const bassNote = bar.bass[step];
      if (bassNote && NOTE[bassNote]) {
        this.scheduleBgmNote(NOTE[bassNote], t, 0.22, 'triangle', 0.22, 0.008);
      }

      // 4. Hợp âm nảy ngắn (staccato chord stab) ở phách 2 & 4 (step 2, 6) kiểu pop vui nhộn
      if (step === 2 || step === 6) {
        for (const cn of bar.chord) {
          this.scheduleBgmNote(NOTE[cn], t, 0.16, 'triangle', 0.068, 0.006);
        }
      }

      // 5. Giai điệu chính xylophone/chuông gỗ sáng & nảy
      const mel = bar.melody[step];
      if (mel && NOTE[mel]) {
        this.scheduleBgmNote(NOTE[mel], t, 0.23, 'sine', 0.16, 0.005);
        // Họa âm bậc 2 tạo tiếng gõ xylophone trong trẻo, bắt tai
        this.scheduleBgmNote(NOTE[mel] * 2, t, 0.09, 'triangle', 0.042, 0.004);
      }

      this.bgmNextStepTime += this.stepDurationSec;
      this.bgmStepIndex = (this.bgmStepIndex + 1) % (BGM_BARS.length * 8);
    }
  }

  private scheduleKick(startTime: number, peakGain: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, startTime);
    osc.frequency.exponentialRampToValueAtTime(46, startTime + 0.085);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);

    osc.connect(gain);
    gain.connect(this.bgmBus);
    osc.start(startTime);
    osc.stop(startTime + 0.13);
  }

  private scheduleShaker(startTime: number, peakGain: number): void {
    if (!this.ctx || !this.bgmBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.bgmBus);
    src.start(startTime);
  }

  private scheduleBgmNote(
    freq: number,
    startTime: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number,
    attackSec: number
  ): void {
    if (!this.ctx || !this.bgmBus || !freq) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(this.bgmBus);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.03);
  }

  // ======================== HIỆU ỨNG ÂM THANH (SFX) ========================

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /**
   * Thử đánh thức AudioContext ngay khi mở trang để phát âm thanh Splash Intro (chỉ chạy nếu
   * trình duyệt cho phép autoplay; nếu đang bị suspended thì bỏ qua để không bị dồn tiếng về sau).
   */
  public tryPlaySplashIntro(): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const triggerIfRunning = () => {
      if (ctx.state === 'running') {
        this.playSplashIntroSequence(ctx);
      }
    };

    if (ctx.state === 'running') {
      triggerIfRunning();
    } else {
      const startMs = performance.now();
      void ctx.resume().then(() => {
        // Chỉ phát nếu trình duyệt tự mở khóa kịp trong 180ms đầu (không phát trễ ở cú click sau)
        if (performance.now() - startMs < 180) {
          triggerIfRunning();
        }
      });
    }
  }

  /**
   * Chuỗi âm thanh nhận diện logo Splash Block Out! (tổng ~1.45s):
   *  - 4 tiếng "tách-pop" pha lê tăng cao khớp nhịp 4 khối kim cương bay từ 4 góc nhập lại
   *  - 1 tiếng xung bass mềm + lướt sáng lăng kính ngay khoảnh khắc 4 khối ghép khít (0.40s)
   *  - 1 hợp âm chuông Disco lung linh (C major 9) ngân sáng khi chữ BLOCK OUT! bật lên
   */
  private playSplashIntroSequence(ctx: AudioContext): void {
    const t0 = ctx.currentTime + 0.02;

    // 1. 4 nhịp ghép khối kim cương bay vào tâm (0.06s, 0.14s, 0.22s, 0.30s)
    const blockNotes = [523.25, 587.33, 659.25, 783.99]; // C5 -> D5 -> E5 -> G5
    blockNotes.forEach((freq, i) => {
      const t = t0 + 0.04 + i * 0.08;
      this.playToneAt(ctx, freq * 0.85, freq, 0.11, 'triangle', 0.085, t);
      this.playToneAt(ctx, freq * 2, freq * 2.02, 0.065, 'sine', 0.036, t + 0.005);
    });

    // 2. Xung kích ghép khít + ánh sáng lăng kính bùng tỏa (0.40s)
    const impactT = t0 + 0.38;
    // Tiếng bass sâu mềm tạo lực "chốt" logo
    this.playToneAt(ctx, 165, 58, 0.22, 'sine', 0.14, impactT);
    // Vệt nhiễu lướt sáng lăng kính (bandpass sweep lên cao)
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.4;
      bp.frequency.setValueAtTime(1400, impactT);
      bp.frequency.exponentialRampToValueAtTime(5200, impactT + 0.08);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, impactT);
      ng.gain.linearRampToValueAtTime(0.08, impactT + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.0001, impactT + 0.08);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(impactT);
    }

    // 3. Hợp âm chuông Disco rải nhanh (C5 -> E5 -> G5 -> B5 -> C6 -> E6) khớp lúc chữ BLOCK OUT! bật lên
    const sparkleChord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    sparkleChord.forEach((freq, i) => {
      const nt = impactT + 0.06 + i * 0.055;
      const dur = 0.42 + i * 0.07;
      this.playToneAt(ctx, freq, freq, dur, 'triangle', 0.072, nt);
      this.playToneAt(ctx, freq * 2, freq * 2, dur * 0.55, 'sine', 0.024, nt + 0.01);
    });
  }

  /** Hiệu ứng chuông lăng kính chuyển mượt từ Splash sang Menu chính */
  public playSplashExit(onlyIfRunning = false): void {
    if (this.sfxMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (onlyIfRunning && ctx.state !== 'running') return;
    if (ctx.state !== 'running') {
      void ctx.resume();
    }
    const t0 = ctx.currentTime + 0.01;
    const notes = [659.25, 783.99, 1046.5]; // E5 -> G5 -> C6
    notes.forEach((freq, i) => {
      this.playToneAt(ctx, freq, freq * 1.01, 0.22, 'sine', 0.07, t0 + i * 0.045);
    });
  }

  private playToneAt(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    startTime: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.03);
  }

  public playClick(): void {
    // Tiếng bấm nút gọn nhẹ, êm tai kiểu game puzzle (pop-click 2 lớp ngắn)
    this.playTone(620, 860, 0.038, 'sine', 0.065);
    this.playTone(1240, 980, 0.022, 'triangle', 0.028, 0.005);
  }

  public playStart(): void {
    // Tiếng bắt đầu / sang màn tươi vui (hòa âm đi lên C5 -> E5 -> G5)
    this.playTone(523.25, 587.33, 0.09, 'triangle', 0.085, 0);
    this.playTone(659.25, 783.99, 0.14, 'sine', 0.09, 0.055);
  }

  public playPickup(): void {
    this.playTone(300, 440, 0.055, 'sine', 0.075);
  }

  public playStep(): void {
    this.playTone(540, 470, 0.026, 'triangle', 0.038);
  }

  public playBlocked(): void {
    this.playTone(150, 88, 0.09, 'sawtooth', 0.055);
  }

  public playExit(comboIndex = 0): void {
    const shift = Math.min(comboIndex, 5) * 35;
    this.playTone(523 + shift, 523 + shift, 0.13, 'triangle', 0.095, 0);
    this.playTone(659 + shift, 659 + shift, 0.15, 'triangle', 0.085, 0.055);
    this.playTone(784 + shift, 880 + shift, 0.21, 'sine', 0.085, 0.11);
  }

  public playPeel(): void {
    this.playTone(440, 740, 0.11, 'triangle', 0.095, 0);
    this.playTone(740, 987, 0.15, 'sine', 0.075, 0.07);
  }

  public playIceCrack(thawed: boolean): void {
    if (thawed) {
      this.playTone(880, 1320, 0.14, 'sine', 0.085, 0.03);
      this.playTone(1174, 1760, 0.2, 'triangle', 0.068, 0.09);
    } else {
      this.playTone(1050, 680, 0.08, 'triangle', 0.048, 0.03);
    }
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, n, 0.26, 'triangle', 0.1, i * 0.09);
    });
  }

  public playLose(): void {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      this.playTone(n, n * 0.96, 0.22, 'sawtooth', 0.055, i * 0.11);
    });
  }
}
