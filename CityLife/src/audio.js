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

  horn() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    out.gain.setValueAtTime(0.09, now + 0.24);
    out.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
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
    a.stop(now + 0.45);
    b.stop(now + 0.45);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }
}
