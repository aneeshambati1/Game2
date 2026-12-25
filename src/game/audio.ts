/**
 * Psychoacoustic procedural Web Audio engine for SUNBREAK.
 *
 * Design principles:
 * - C Major Pentatonic harmonic lock across coins, gates, kills, heals & fanfares
 *   so overlapping reward cues always harmonize cleanly (flow-state safety).
 * - 3-layer transient + body + sub-bass synthesis with gentle master glue compression
 *   and canyon convolution reverb for physical weight without clipping or ear fatigue.
 * - Stereo panning mapped to world X positions for spatial awareness and immersion.
 */

const PENTATONIC_COIN_HZ = [
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.0, // A6
  2093.0, // C7
  2349.32, // D7
  2637.02, // E7
  3135.96, // G7
  3520.0, // A7
];

const PENTATONIC_GATE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0, // G4
  440.0, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
];

function clampPan(pan: number): number {
  if (!Number.isFinite(pan)) return 0;
  return Math.max(-0.92, Math.min(0.92, pan));
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private worldBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private padVoices: OscillatorNode[] = [];
  private padChordIndex = -1;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;

  // Continuous flight soundscape nodes
  private engineOsc: OscillatorNode | null = null;
  private engineHarm: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Gentle 118 BPM flow-state sub pulse
  private pulseTimer: number | null = null;
  private pulseStep = 0;
  private isPlaying = false;
  private isFever = false;
  private isOverdrive = false;
  private speedNorm = 0;

  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Separate buses prevent engine, score music and effects from masking one another.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 12;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.008;
    comp.release.value = 0.24;

    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 18;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    this.masterFilter = this.ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 16500;
    this.masterFilter.Q.value = 0.45;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.82;
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.36;
    this.worldBus = this.ctx.createGain();
    this.worldBus.gain.value = 0.42;
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.38;

    this.sfxBus.connect(this.masterGain);
    this.worldBus.connect(this.masterGain);
    this.musicBus.connect(this.masterGain);
    this.masterGain.connect(this.masterFilter);
    this.masterFilter.connect(comp);
    comp.connect(limiter);
    limiter.connect(this.ctx.destination);

    // A shorter, darker reflection keeps the canyon present without smearing every cue.
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.buildCanyonImpulse(1.05, 3.6);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = 0.12;
    this.reverbNode.connect(this.reverbGain);
    this.reverbGain.connect(this.sfxBus);

    // Four sine voices create a soft evolving harmonic bed behind the flight.
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 1050;
    this.padFilter.Q.value = 0.45;
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.musicBus);
    for (const frequency of [130.81, 196, 246.94, 329.63]) {
      const osc = this.ctx.createOscillator();
      const voice = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      voice.gain.value = 0.16;
      osc.connect(voice);
      voice.connect(this.padFilter);
      osc.start();
      this.padVoices.push(osc);
    }

    // White noise buffer for crisp transients & explosions
    const wLen = Math.floor(this.ctx.sampleRate * 1.4);
    this.noiseBuffer = this.ctx.createBuffer(1, wLen, this.ctx.sampleRate);
    const wData = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < wLen; i++) {
      wData[i] = Math.random() * 2 - 1;
    }

    // Pink-ish noise buffer (Paul Kellet approximation) for silky aerodynamic wind & debris roar
    const pLen = Math.floor(this.ctx.sampleRate * 2.2);
    this.pinkNoiseBuffer = this.ctx.createBuffer(1, pLen, this.ctx.sampleRate);
    const pData = this.pinkNoiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < pLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }

    // Layered turbine engine bed (fundamental triangle + octave sub + soft fifth harmonic)
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 66;

    this.engineHarm = this.ctx.createOscillator();
    this.engineHarm.type = 'triangle';
    this.engineHarm.frequency.value = 99; // perfect fifth shimmer

    const harmGain = this.ctx.createGain();
    harmGain.gain.value = 0.105;

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'sine';
    this.engineSub.frequency.value = 33;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 240;
    this.engineFilter.Q.value = 0.72;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(this.engineFilter);
    this.engineHarm.connect(harmGain);
    harmGain.connect(this.engineFilter);
    this.engineSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.worldBus ?? this.masterGain);

    this.engineOsc.start();
    this.engineHarm.start();
    this.engineSub.start();

    // Continuous aerodynamic slipstream wind bed
    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = this.pinkNoiseBuffer;
    this.windSource.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.7;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.worldBus ?? this.masterGain);
    this.windSource.start();

    // Start subtle 118 BPM kinetic flow pulse scheduler (~254ms eighth-note tick)
    if (this.pulseTimer === null) {
      this.pulseTimer = window.setInterval(() => this.tickFlowPulse(), 254);
    }
  }

  private buildCanyonImpulse(durationSec: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    // Early canyon slapback reflection taps (ms -> gain)
    const taps = [0.022, 0.049, 0.088, 0.142];
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        // Gentle low-pass smoothing for warm stone acoustics instead of harsh hiss
        lp = lp * 0.62 + (Math.random() * 2 - 1) * 0.38;
        data[i] = lp * env * 0.36;
      }
      taps.forEach((tapSec, idx) => {
        const offset = Math.floor((tapSec + ch * 0.009) * ctx.sampleRate);
        if (offset < length) {
          // Keep early reflections in phase so mono phone speakers retain their body.
          data[offset] += (0.22 / (idx + 1)) * (ch === 0 ? 1 : 0.92);
        }
      });
    }
    return impulse;
  }

  private routeOut(source: AudioNode, pan = 0, reverbAmount = 0.18): void {
    if (!this.ctx || !this.masterGain) return;
    let tail: AudioNode = source;
    if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clampPan(pan);
      source.connect(panner);
      tail = panner;
    }
    tail.connect(this.sfxBus ?? this.masterGain);
    if (this.reverbNode && reverbAmount > 0.005) {
      const send = this.ctx.createGain();
      send.gain.value = reverbAmount;
      tail.connect(send);
      send.connect(this.reverbNode);
    }
  }

  /** Soft subconscious kinetic pulse locked to C major / A minor pentatonic at 118 BPM */
  private tickFlowPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.isPlaying || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const absoluteStep = this.pulseStep++;
    const step = absoluteStep % 8;
    const progression = [
      [130.81, 196, 246.94, 329.63], // Cmaj7
      [110, 164.81, 196, 261.63], // Am7
      [87.31, 130.81, 164.81, 220], // Fmaj7
      [98, 146.83, 196, 246.94], // G6
    ] as const;
    if (absoluteStep % 16 === 0) {
      const chordIndex = Math.floor(absoluteStep / 16) % progression.length;
      if (chordIndex !== this.padChordIndex) {
        this.padChordIndex = chordIndex;
        progression[chordIndex].forEach((frequency, index) => {
          this.padVoices[index]?.frequency.setTargetAtTime(frequency, now, 0.7);
        });
      }
    }

    // Gentle heartbeat sub-kick on beats 0 & 4 (triggers grounded rhythmic momentum)
    if (step === 0 || step === 4) {
      const kick = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kick.type = 'sine';
      const baseVol = this.isOverdrive || this.isFever ? 0.038 : 0.024;
      kick.frequency.setValueAtTime(step === 0 ? 78 : 72, now);
      kick.frequency.exponentialRampToValueAtTime(34, now + 0.14);
      kGain.gain.setValueAtTime(baseVol, now);
      kGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
      kick.connect(kGain);
      kGain.connect(this.musicBus ?? this.masterGain);
      kick.start(now);
      kick.stop(now + 0.21);
    }

    // Airy hypnotic pentatonic arp shimmer when cruising fast, in Fever, or Overdrive
    if ((this.speedNorm > 0.25 || this.isFever || this.isOverdrive) && step % 2 === 1) {
      const arpNotes = this.isFever
        ? [261.63, 329.63, 392.0, 523.25] // bright C major
        : [130.81, 196.0, 220.0, 261.63]; // warm C/G/A grounding bed
      const freq = arpNotes[(step >> 1) % arpNotes.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const vol = this.isOverdrive ? 0.019 : this.isFever ? 0.016 : 0.008;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.24);
      osc.connect(g);
      if (this.musicBus) g.connect(this.musicBus);
      else this.routeOut(g, step % 4 === 1 ? -0.25 : 0.25, 0.12);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.82, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateEngine(active: boolean, speedNorm: number, overdrive: boolean, fever = false): void {
    this.isPlaying = active;
    this.speedNorm = speedNorm;
    this.isOverdrive = overdrive;
    this.isFever = fever;

    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineHarm || !this.engineSub) return;
    const now = this.ctx.currentTime;

    const targetGain = active && !this.muted ? (overdrive ? 0.092 : 0.052 + speedNorm * 0.018) : 0.0;
    const baseFreq = 56 + speedNorm * 58 + (overdrive ? 44 : 0) + (fever ? 8 : 0);

    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.14);
    this.padGain?.gain.setTargetAtTime(active && !this.muted ? (overdrive ? 0.15 : 0.105) : 0, now, 0.8);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.09);
    this.engineHarm.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.09); // smooth fifth jet hum
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.09);

    if (this.engineFilter) {
      const cutoff = overdrive ? 680 : 210 + speedNorm * 280;
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.12);
    }

    if (this.windGain && this.windFilter) {
      const windTarget = active && !this.muted ? (overdrive ? 0.062 : 0.016 + speedNorm * 0.028) : 0.0;
      const windFreq = overdrive ? 1480 : 320 + speedNorm * 720;
      this.windGain.gain.setTargetAtTime(windTarget, now, 0.12);
      this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.12);
    }
  }

  /** 3-layer psychoacoustic plasma bolt: transient snap + resonant sweep + chest sub-thump */
  public playLaser(boltCount = 2, panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;
    const heavy = boltCount >= 3;

    // 1. High-mid metallic click transient (instant trigger satisfaction)
    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2800;
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.022, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      snap.connect(hp);
      hp.connect(sGain);
      this.routeOut(sGain, panX, 0.08);
      snap.start(now);
      snap.stop(now + 0.026);
    }

    // 2. Harmonically rich dual-detuned plasma sweep
    const detunes = heavy ? [-0.014, 0, 0.014] : [-0.008, 0.008];
    detunes.forEach((d) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((heavy ? 690 : 560) * jitter * (1 + d), now);
      osc.frequency.exponentialRampToValueAtTime((heavy ? 170 : 185) * jitter, now + 0.14);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.13);
      filter.Q.value = 0.72;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(heavy ? 0.041 : 0.035, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(filter);
      filter.connect(g);
      this.routeOut(g, panX + d * 18, 0.12);
      osc.start(now);
      osc.stop(now + 0.125);
    });

    // 3. Visceral low-end sub punch
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 112 : 96, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.095);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(heavy ? 0.085 : 0.065, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    sub.connect(subG);
    this.routeOut(subG, panX * 0.4, 0);
    sub.start(now);
    sub.stop(now + 0.09);
  }

  /** Gate pass: rising pentatonic triad + canyon Doppler air whoosh + warm pressure thump */
  public playGateClear(combo: number, panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.min(PENTATONIC_GATE_HZ.length - 1, Math.max(0, combo - 1));
    const root = PENTATONIC_GATE_HZ[idx];

    // Sub pressure pass
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    sg.gain.setValueAtTime(0.105, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    sub.connect(sg);
    this.routeOut(sg, 0, 0.08);
    sub.start(now);
    sub.stop(now + 0.25);

    // Slipstream whoosh through ring
    if (this.pinkNoiseBuffer) {
      const air = this.ctx.createBufferSource();
      air.buffer = this.pinkNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(520, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.1);
      bp.frequency.exponentialRampToValueAtTime(480, now + 0.28);
      const ag = this.ctx.createGain();
      ag.gain.setValueAtTime(0.001, now);
      ag.gain.linearRampToValueAtTime(0.095, now + 0.05);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      air.connect(bp);
      bp.connect(ag);
      this.routeOut(ag, panX, 0.3);
      air.start(now);
      air.stop(now + 0.32);
    }

    // Consonant pentatonic chord shimmer
    [root, root * 1.5, root * 2].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      const t0 = now + i * 0.036;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.105 / (i + 1), t0 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.5);
      osc.connect(gain);
      this.routeOut(gain, panX * 0.5 + (i - 1) * 0.22, 0.34);
      osc.start(t0);
      osc.stop(t0 + 0.54);
    });
  }

  /** Near-miss graze: thrilling electric harmonic zip panned to hazard side */
  public playGraze(panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(1567.98, now + 0.14); // G6
    osc2.frequency.setValueAtTime(880, now);
    osc2.frequency.exponentialRampToValueAtTime(2093, now + 0.14);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    osc2.connect(gain);
    this.routeOut(gain, panX, 0.28);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.24);
    osc2.stop(now + 0.24);
  }

  /** Multi-layered explosion + subtle AAA kill-confirm pentatonic sparkle */
  public playExplosion(heavy = false, panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = heavy ? 0.56 : 0.34;

    // 1. Crisp crack transient
    if (this.noiseBuffer) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(heavy ? 1800 : 2200, now);
      bp.Q.value = 0.8;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(heavy ? 0.12 : 0.085, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      crack.connect(bp);
      bp.connect(cg);
      this.routeOut(cg, panX, 0.24);
      crack.start(now);
      crack.stop(now + 0.075);
    }

    // 2. Silky rolling pink-noise debris roar
    if (this.pinkNoiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(heavy ? 1300 : 1800, now);
      filter.frequency.exponentialRampToValueAtTime(95, now + dur);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.19 : 0.13, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(nGain);
      this.routeOut(nGain, panX, 0.38);
      src.start(now);
      src.stop(now + dur + 0.03);
    }

    // 3. Chest-rattling sub drop
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 152 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + dur * 0.85);
    oGain.gain.setValueAtTime(heavy ? 0.2 : 0.12, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    osc.connect(oGain);
    this.routeOut(oGain, panX * 0.35, 0.14);
    osc.start(now);
    osc.stop(now + dur);

    // 4. Subtle AAA kill-confirm sparkle (operant reward cue)
    const ping = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(heavy ? 1318.51 : 1567.98, now + 0.02); // E6 / G6
    pg.gain.setValueAtTime(0.0001, now + 0.02);
    pg.gain.linearRampToValueAtTime(heavy ? 0.038 : 0.03, now + 0.03);
    pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
    ping.connect(pg);
    this.routeOut(pg, panX, 0.25);
    ping.start(now + 0.02);
    ping.stop(now + 0.21);
  }

  /** Distinct 2-note evolutionary alertness cue for incoming hunter fire */
  public playTelegraph(panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [520, 780].forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.075;
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, t0 + 0.08);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.048, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      osc.connect(g);
      this.routeOut(g, panX, 0.2);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    });
  }

  /** Soaring overdrive ignition: sub-boom + harmonic fifth riser + afterburner air wash */
  public playOverdrive(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    [110, 165, 220].forEach((startFreq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 4.0, now + 0.44);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(3200, now + 0.42);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075 / (i + 1), now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc.connect(filter);
      filter.connect(gain);
      this.routeOut(gain, (i - 1) * 0.4, 0.36);
      osc.start(now);
      osc.stop(now + 0.68);
    });

    if (this.pinkNoiseBuffer) {
      const air = this.ctx.createBufferSource();
      air.buffer = this.pinkNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(300, now);
      bp.frequency.exponentialRampToValueAtTime(2800, now + 0.38);
      const ag = this.ctx.createGain();
      ag.gain.setValueAtTime(0.001, now);
      ag.gain.linearRampToValueAtTime(0.105, now + 0.08);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      air.connect(bp);
      bp.connect(ag);
      this.routeOut(ag, 0, 0.35);
      air.start(now);
      air.stop(now + 0.65);
    }
  }

  /** Heavy hull impact with brief psychoacoustic low-pass concussion ducking */
  public playPlayerHit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playExplosion(true, 0);
    const now = this.ctx.currentTime;

    // Low-passed impact cue: weight without globally muffling the music and ambience.
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.24);
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    osc.connect(filter);
    filter.connect(gain);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    this.routeOut(gain, 0, 0.12);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Vast warm horizon chord for entering a new canyon sector */
  public playSectorShift(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [196.0, 293.66, 392.0, 493.88].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.075, t0 + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.25);
      osc.connect(gain);
      this.routeOut(gain, (i - 1.5) * 0.32, 0.48);
      osc.start(t0);
      osc.stop(t0 + 1.3);
    });
  }

  /** Stereo-panned Doppler barrel-roll air whip */
  public playBarrelRoll(dir = 1): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.9;
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(2350, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.36);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(gain);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      const s = dir >= 0 ? 1 : -1;
      panner.pan.setValueAtTime(-0.75 * s, now);
      panner.pan.linearRampToValueAtTime(0.75 * s, now + 0.32);
      gain.connect(panner);
      panner.connect(this.masterGain);
      if (this.reverbNode) {
        const send = this.ctx.createGain();
        send.gain.value = 0.22;
        panner.connect(send);
        send.connect(this.reverbNode);
      }
    } else {
      this.routeOut(gain, 0, 0.22);
    }

    src.start(now);
    src.stop(now + 0.4);
  }

  /** Perfect center gate: lush celestial major-9th bell shimmer floating in canyon reverb */
  public playPerfectGate(combo: number, panX = 0): void {
    this.playGateClear(combo, panX);
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + 0.04 + i * 0.035;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.07, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.72);
      osc.connect(gain);
      this.routeOut(gain, (i - 2) * 0.22, 0.44);
      osc.start(t0);
      osc.stop(t0 + 0.76);
    });
  }

  /** Warm restorative harp arpeggio */
  public playHeal(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [392.0, 493.88, 587.33, 739.99, 987.77].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.07, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.48);
      osc.connect(gain);
      this.routeOut(gain, (i - 2) * 0.18, 0.4);
      osc.start(t0);
      osc.stop(t0 + 0.52);
    });
  }

  /**
   * Signature dopamine coin chime:
   * - Escalating C Major Pentatonic pitch climb (always consonant, never harsh).
   * - Bell fundamental + shimmering upper harmonic + stereo pan + canyon tail.
   * - Extra sparkling octave diamond ping on every 5th streak coin.
   */
  public playCoin(pitchStep = 0, panX = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.min(PENTATONIC_COIN_HZ.length - 1, Math.max(0, pitchStep));
    const freq = PENTATONIC_COIN_HZ[idx];

    // Primary crisp bell tone
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    osc.connect(g);
    this.routeOut(g, panX, 0.28);
    osc.start(now);
    osc.stop(now + 0.26);

    // Metallic harmonic glint (gives golden coin "shine")
    const overtone = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 1.5, now + 0.022);
    og.gain.setValueAtTime(0.0008, now + 0.022);
    og.gain.linearRampToValueAtTime(0.036, now + 0.03);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);
    overtone.connect(og);
    this.routeOut(og, panX, 0.34);
    overtone.start(now + 0.022);
    overtone.stop(now + 0.23);

    // Variable reward bonus sparkle every 5th streak coin
    if (pitchStep > 0 && pitchStep % 4 === 0) {
      const spark = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      spark.type = 'sine';
      spark.frequency.setValueAtTime(freq * 2, now + 0.04);
      sg.gain.setValueAtTime(0.0008, now + 0.04);
      sg.gain.linearRampToValueAtTime(0.036, now + 0.05);
      sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
      spark.connect(sg);
      this.routeOut(sg, panX, 0.42);
      spark.start(now + 0.04);
      spark.stop(now + 0.38);
    }
  }

  /** Triumphant level-up brass-bell fanfare */
  public playLevelUp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.085, t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.68);
      osc.connect(gain);
      this.routeOut(gain, (i - 2.5) * 0.18, 0.42);
      osc.start(t0);
      osc.stop(t0 + 0.72);
    });
  }

  /** Satisfying Hangar purchase confirmation (lock-click + treasure chord) */
  public playBuy(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 3 ? 'triangle' : 'sine';
      const t0 = now + i * 0.042;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.075, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
      osc.connect(gain);
      this.routeOut(gain, (i - 1.5) * 0.2, 0.34);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  /** Subtle premium glass/wood micro-tick for Hangar equip & UI navigation */
  public playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
    g.gain.setValueAtTime(0.042, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    this.routeOut(g, 0, 0.14);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Airy rising tone when opening the Hangar deck */
  public playUiOpen(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [392.0, 523.25].forEach((f, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + i * 0.055;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.052, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
      osc.connect(g);
      this.routeOut(g, i === 0 ? -0.25 : 0.25, 0.3);
      osc.start(t0);
      osc.stop(t0 + 0.28);
    });
  }

  public dispose(): void {
    if (this.pulseTimer !== null) {
      window.clearInterval(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
