export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this.muted = false;
    this.driving = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);

    // electric-ish engine hum
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.5;
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 52;
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 104;
    const sub = this.ctx.createGain();
    sub.gain.value = 0.45;
    osc1.connect(filter);
    osc2.connect(sub);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc1.start();
    osc2.start();

    this.engine = { gain, filter, osc1, osc2 };
  }

  setDriving(active) {
    this.driving = active;
  }

  update(speed, throttle) {
    if (!this.engine) return;
    const now = this.ctx.currentTime;
    const abs = Math.abs(speed);
    const targetGain = this.driving ? 0.035 + Math.min(abs / 30, 1) * 0.05 + Math.abs(throttle) * 0.012 : 0;
    this.engine.gain.gain.setTargetAtTime(targetGain, now, 0.12);
    const freq = 42 + abs * 8.2 + (throttle > 0 ? 8 : 0);
    this.engine.osc1.frequency.setTargetAtTime(freq, now, 0.09);
    this.engine.osc2.frequency.setTargetAtTime(freq * 2.02, now, 0.09);
    this.engine.filter.frequency.setTargetAtTime(260 + abs * 38 + (throttle > 0 ? 160 : 0), now, 0.1);
  }

  startHorn() {
    if (!this.ctx || this.hornNodes) return;
    const now = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.085, now + 0.025);
    out.connect(this.master);

    const a = this.ctx.createOscillator();
    a.type = 'square';
    a.frequency.value = 370;
    const b = this.ctx.createOscillator();
    b.type = 'square';
    b.frequency.value = 466;
    a.connect(out);
    b.connect(out);
    a.start(now);
    b.start(now);
    this.hornNodes = { out, a, b };
  }

  stopHorn() {
    if (!this.ctx || !this.hornNodes) return;
    const now = this.ctx.currentTime;
    const { out, a, b } = this.hornNodes;
    out.gain.cancelScheduledValues(now);
    out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), now);
    out.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    a.stop(now + 0.12);
    b.stop(now + 0.12);
    this.hornNodes = null;
  }

  /** Short tap of the horn (used by scripts/tests). */
  horn() {
    this.startHorn();
  }

  propBreak(intensity = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const power = Math.min(1, 0.35 + intensity / 30);
    const dur = 0.2 + power * 0.12;

    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * (1 - t) * (1 - t);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1600, now);
    band.frequency.exponentialRampToValueAtTime(520, now + dur);
    band.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.12 * power, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(band);
    band.connect(g);
    g.connect(this.master);
    src.start(now);

    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.06 * power, now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    thump.connect(tg);
    tg.connect(this.master);
    thump.start(now);
    thump.stop(now + 0.22);
  }

  crash(intensity = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const power = Math.min(1, 0.25 + intensity / 26);
    const dur = 0.18 + power * 0.16;

    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const burst = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = burst.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * (1 - t) * (1 - t);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = burst;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640 + intensity * 26, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16 * power, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(74, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.2);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.06 * power, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(og);
    og.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  scream(intensity = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastScream ?? -1) < 0.14) return;
    this.lastScream = now;

    const power = Math.min(1, 0.35 + intensity / 28);
    const dur = 0.55 + Math.random() * 0.18;
    const base = 560 + Math.random() * 160;

    // voiced part: a falling, wobbly shriek
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 0.82, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(base * 0.62, now + dur);

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(10 + Math.random() * 5, now);
    lfo.frequency.linearRampToValueAtTime(16, now + dur);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 38;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.Q.value = 3.2;
    formant.frequency.setValueAtTime(1050, now);
    formant.frequency.linearRampToValueAtTime(1700, now + 0.18);
    formant.frequency.exponentialRampToValueAtTime(780, now + dur);

    const voice = this.ctx.createGain();
    voice.gain.setValueAtTime(0.0001, now);
    voice.gain.exponentialRampToValueAtTime(0.09 * power, now + 0.035);
    voice.gain.setValueAtTime(0.09 * power, now + dur * 0.55);
    voice.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(formant);
    formant.connect(voice);
    voice.connect(this.master);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);

    // breathy rasp on top
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * (1 - t);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const air = this.ctx.createBiquadFilter();
    air.type = 'bandpass';
    air.frequency.setValueAtTime(1800, now);
    air.frequency.exponentialRampToValueAtTime(900, now + dur);
    air.Q.value = 1.1;
    const airGain = this.ctx.createGain();
    airGain.gain.setValueAtTime(0.0001, now);
    airGain.gain.exponentialRampToValueAtTime(0.025 * power, now + 0.05);
    airGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(air);
    air.connect(airGain);
    airGain.connect(this.master);
    src.start(now);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }
}
