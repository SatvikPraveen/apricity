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

    // Wind: low noise whose volume and brightness wander slowly.
    const wind = this.loop({ type: 'lowpass', frequency: 320, Q: 0.6 }, 0.1);
    for (const [target, rate, amount] of [[wind.gain.gain, 0.07, 0.05], [wind.filter.frequency, 0.11, 140]]) {
      const wander = new OscillatorNode(ac, { frequency: rate });
      wander.connect(new GainNode(ac, { gain: amount })).connect(target);
      wander.start();
    }
    this.crunch = this.loop({ type: 'bandpass', frequency: 900, Q: 0.8 }, 0);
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

  /** Snow under a rolling ball. speed is 0 to 1; larger balls sound lower. */
  roll(speed, size) {
    if (!this.on) return;
    const now = this.context.currentTime;
    const texture = 0.6 + Math.random() * 0.8;
    this.crunch.gain.gain.setTargetAtTime(speed * 0.16 * texture, now, 0.04);
    this.crunch.filter.frequency.setTargetAtTime(1300 - 900 * size, now, 0.1);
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
}
