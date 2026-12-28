/**
 * All sound is generated from filtered noise, so there are no audio files.
 * Nothing starts until the player turns sound on.
 */
export class Sound {
  constructor() {
    this.on = false;
    this.context = null;
  }

  async toggle() {
    this.on = !this.on;
    if (this.on && !this.context) this.build();
    if (this.on) await this.context.resume();
    this.master.gain.setTargetAtTime(this.on ? 0.7 : 0, this.context.currentTime, 0.4);
    return this.on;
  }

  build() {
    const ac = (this.context = new AudioContext());
    this.master = new GainNode(ac, { gain: 0 });
    this.master.connect(ac.destination);

    const length = ac.sampleRate * 4;
    this.noise = new AudioBuffer({ length, sampleRate: ac.sampleRate });
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    this.background = this.loop({ type: 'lowpass', frequency: 320, Q: 0.6 }, 0);
    const wander = new OscillatorNode(ac, { frequency: 0.08 });
    this.wander = new GainNode(ac, { gain: 0 });
    wander.connect(this.wander).connect(this.background.gain.gain);
    wander.start();
    this.friction = this.loop({ type: 'bandpass', frequency: 900, Q: 0.8 }, 0);
    this.setAmbience(this.ambience);
  }

  /** The steady background of a place: wind, rain, surf or a quiet room. */
  setAmbience(ambience = {}) {
    this.ambience = ambience;
    if (!this.context) return;
    const { frequency = 320, volume = 0.1, wander = 0.05 } = ambience;
    const now = this.context.currentTime;
    this.background.filter.frequency.setTargetAtTime(frequency, now, 0.5);
    this.background.gain.gain.setTargetAtTime(volume, now, 0.5);
    this.wander.gain.setTargetAtTime(wander, now, 0.5);
    this.friction.gain.gain.setTargetAtTime(0, now, 0.05);
  }

  loop(filterOptions, volume) {
    const ac = this.context;
    const source = new AudioBufferSourceNode(ac, { buffer: this.noise, loop: true });
    const filter = new BiquadFilterNode(ac, filterOptions);
    const gain = new GainNode(ac, { gain: volume });
    source.connect(filter).connect(gain).connect(this.master);
    source.start(0, Math.random() * 3);
    return { filter, gain };
  }

  /** Something being rubbed. speed is 0 to 1; heavier things sound lower. */
  rub(speed, weight = 0.3) {
    if (!this.on) return;
    const now = this.context.currentTime;
    const texture = 0.6 + Math.random() * 0.8;
    this.friction.gain.gain.setTargetAtTime(speed * 0.16 * texture, now, 0.04);
    this.friction.filter.frequency.setTargetAtTime(1300 - 900 * weight, now, 0.1);
  }

  /** One soft knock. weight 0 is a pat, 1 is a distant avalanche. */
  thump(weight) {
    if (!this.on) return;
    const ac = this.context;
    const now = ac.currentTime;
    const fade = 0.12 + weight * 1.6;
    const source = new AudioBufferSourceNode(ac, { buffer: this.noise });
    const filter = new BiquadFilterNode(ac, { type: 'lowpass', frequency: 700 - 540 * weight });
    const gain = new GainNode(ac, { gain: 0 });
    gain.gain.linearRampToValueAtTime(0.25 + weight * 0.4, now + 0.01 + weight * 0.06);
    gain.gain.setTargetAtTime(0, now + 0.03 + weight * 0.1, fade / 3);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random() * 2, fade * 3);
  }

  /** A quiet bell-like note. */
  chime(frequency, volume = 0.08) {
    if (!this.on) return;
    const ac = this.context;
    const now = ac.currentTime;
    const tone = new OscillatorNode(ac, { frequency });
    const gain = new GainNode(ac, { gain: 0 });
    gain.gain.linearRampToValueAtTime(volume, now + 0.02);
    gain.gain.setTargetAtTime(0, now + 0.03, 0.6);
    tone.connect(gain).connect(this.master);
    tone.start(now);
    tone.stop(now + 4);
  }
}
