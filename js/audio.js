/**
 * Dark Suspense Ambient Drone (Web Audio API)
 * -------------------------------------------
 * Procedurally generates a seamless, brooding, low-rumble thriller ambience
 * ("petit vrombissement sombre qui laisse du suspense") with slow filter sweeps,
 * subtle sub-bass beating, dark room-tone air, and smooth fade-in/out controls.
 */

export class SuspenseAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isStarted = false;
    this.isMuted = false;
    this.targetVolume = 0.24;
    this.onStateChange = null;
  }

  initContext() {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master gain with soft fade-in
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Warm dark master lowpass to keep everything cinematic and non-fatiguing
    const masterLP = ctx.createBiquadFilter();
    masterLP.type = "lowpass";
    masterLP.frequency.setValueAtTime(420, ctx.currentTime);
    masterLP.Q.setValueAtTime(1.1, ctx.currentTime);
    masterLP.connect(master);

    // ------------------------------------------------------------------
    // 1. Sub-bass dark hum ("vrombissement" with 0.55 Hz slow beating)
    // ------------------------------------------------------------------
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.46, ctx.currentTime);
    subGain.connect(masterLP);

    const oscSubA = ctx.createOscillator();
    oscSubA.type = "sine";
    oscSubA.frequency.setValueAtTime(46.25, ctx.currentTime); // F#1 deep hum

    const oscSubB = ctx.createOscillator();
    oscSubB.type = "triangle";
    oscSubB.frequency.setValueAtTime(46.8, ctx.currentTime); // subtle beating

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = "lowpass";
    subFilter.frequency.setValueAtTime(130, ctx.currentTime);

    oscSubA.connect(subFilter);
    oscSubB.connect(subFilter);
    subFilter.connect(subGain);

    // ------------------------------------------------------------------
    // 2. Brooding suspense harmonic layer (dark fifth + eerie minor 2nd)
    // ------------------------------------------------------------------
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(210, ctx.currentTime);
    padFilter.Q.setValueAtTime(3.2, ctx.currentTime);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.16, ctx.currentTime);
    padFilter.connect(padGain);
    padGain.connect(masterLP);

    // Slow breathing filter sweep (1 cycle every ~18 seconds)
    const filterLfo = ctx.createOscillator();
    filterLfo.type = "sine";
    filterLfo.frequency.setValueAtTime(0.055, ctx.currentTime);
    const filterLfoDepth = ctx.createGain();
    filterLfoDepth.gain.setValueAtTime(115, ctx.currentTime);
    filterLfo.connect(filterLfoDepth);
    filterLfoDepth.connect(padFilter.frequency);

    // Dark low sawtooth drones
    const oscFifth = ctx.createOscillator();
    oscFifth.type = "sawtooth";
    oscFifth.frequency.setValueAtTime(69.3, ctx.currentTime); // C#2

    const oscTension = ctx.createOscillator();
    oscTension.type = "sawtooth";
    oscTension.frequency.setValueAtTime(98.0, ctx.currentTime); // G2 (eerie minor 2nd above F#2)

    const tensionGain = ctx.createGain();
    tensionGain.gain.setValueAtTime(0.28, ctx.currentTime);

    // Slow eerie swell on the tension note (1 cycle every ~23 seconds)
    const tensionLfo = ctx.createOscillator();
    tensionLfo.type = "sine";
    tensionLfo.frequency.setValueAtTime(0.043, ctx.currentTime);
    const tensionLfoDepth = ctx.createGain();
    tensionLfoDepth.gain.setValueAtTime(0.22, ctx.currentTime);
    tensionLfo.connect(tensionLfoDepth);
    tensionLfoDepth.connect(tensionGain.gain);

    oscFifth.connect(padFilter);
    oscTension.connect(tensionGain);
    tensionGain.connect(padFilter);

    // ------------------------------------------------------------------
    // 3. Subtle dark room-tone air rumble (looping filtered brown noise)
    // ------------------------------------------------------------------
    const noiseLen = ctx.sampleRate * 6;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = out[i];
      out[i] *= 2.4;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const noiseBand = ctx.createBiquadFilter();
    noiseBand.type = "bandpass";
    noiseBand.frequency.setValueAtTime(115, ctx.currentTime);
    noiseBand.Q.setValueAtTime(0.9, ctx.currentTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, ctx.currentTime);

    noiseSrc.connect(noiseBand);
    noiseBand.connect(noiseGain);
    noiseGain.connect(masterLP);

    // ------------------------------------------------------------------
    // 4. Slow suspense amplitude swell (gentle pulsing breath)
    // ------------------------------------------------------------------
    const breathLfo = ctx.createOscillator();
    breathLfo.type = "sine";
    breathLfo.frequency.setValueAtTime(0.11, ctx.currentTime);
    const breathDepth = ctx.createGain();
    breathDepth.gain.setValueAtTime(0.06, ctx.currentTime);
    breathLfo.connect(breathDepth);
    breathDepth.connect(subGain.gain);

    // Start all nodes
    const now = ctx.currentTime;
    oscSubA.start(now);
    oscSubB.start(now);
    oscFifth.start(now);
    oscTension.start(now);
    filterLfo.start(now);
    tensionLfo.start(now);
    breathLfo.start(now);
    noiseSrc.start(now);

    this.isStarted = true;
    return true;
  }

  /**
   * Starts or resumes the dark ambient loop with a smooth fade-in.
   */
  async start() {
    if (this.isMuted) return;
    if (!this.initContext()) return;

    try {
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      if (this.ctx.state === "running") {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          Math.max(0.0001, this.masterGain.gain.value),
          now
        );
        this.masterGain.gain.linearRampToValueAtTime(this.targetVolume, now + 2.0);
        this.notify();
      }
    } catch {
      // Waiting for first user gesture
    }
  }

  toggleMute() {
    this.isMuted = !this.isMuted;

    if (!this.isMuted) {
      this.start();
    } else if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
    }

    this.notify();
    return this.isMuted;
  }

  isAudible() {
    return (
      !this.isMuted &&
      Boolean(this.ctx) &&
      this.ctx.state === "running"
    );
  }

  notify() {
    this.onStateChange?.({
      muted: this.isMuted,
      audible: this.isAudible(),
    });
  }
}
