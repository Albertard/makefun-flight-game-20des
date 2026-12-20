// Kawah Post — procedural sound, no audio files.
// A puttering radial engine tied to throttle, wind rush tied to airspeed,
// brass hoop chimes that climb with the combo, a stall warble and the
// splashdown bells. Everything is synthesised with WebAudio on first input.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, amplitude-chopped by an LFO
    // so it putters like a radial at idle and smooths out at full throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const chop = ctx.createOscillator();
    chop.frequency.value = 11;
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0.35;
    chop.connect(chopGain);
    chopGain.connect(this.engineGain.gain);
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    chop.start();
    this.engineSub = sub;
    this.chop = chop;

    // Wind: looped filtered noise.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  update(state) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const flying = state.phase === 'flying' && !this.muted;
    const rpm = 46 + state.throttle * 88;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.chop.frequency.setTargetAtTime(9 + state.throttle * 22, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + state.throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      flying ? Math.min(0.16, state.speed / 620) : 0, t, 0.15,
    );
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  ring(combo) {
    const base = 523 * Math.pow(2, Math.min(combo, 8) / 12);
    this.tone(base, 0.5, 'triangle', 0.2);
    this.tone(base * 1.5, 0.65, 'sine', 0.14, 0.07);
    this.tone(base * 2, 0.8, 'sine', 0.08, 0.14);
  }

  stall() {
    this.tone(196, 0.16, 'square', 0.05);
    this.tone(185, 0.16, 'square', 0.05, 0.18);
  }

  scrape() {
    this.tone(90, 0.35, 'sawtooth', 0.16);
    this.tone(64, 0.45, 'triangle', 0.18, 0.05);
  }

  splash(won) {
    if (won) {
      [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.16, i * 0.13));
    } else {
      this.tone(147, 1.1, 'triangle', 0.18);
      this.tone(110, 1.4, 'sine', 0.16, 0.22);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
