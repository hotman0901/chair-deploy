// Original action sound effects. Background music is a separately licensed recording.
const BASE = import.meta.env.BASE_URL;
export class GameAudio {
  constructor() {
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.effects = this.context.createGain();
    this.voiceGain = this.context.createGain();
    this.musicGain = this.context.createGain();
    // Everything passes a limiter, so stacked hits, voice and music never clip.
    this.limiter = this.context.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = .003;
    this.limiter.release.value = .16;
    this.master.connect(this.limiter).connect(this.context.destination);
    this.effects.connect(this.master);
    this.voiceGain.connect(this.master);
    this.musicTone = this.context.createBiquadFilter();
    this.musicTone.type = 'lowpass';
    this.musicTone.frequency.value = 20000;
    this.musicGain.connect(this.musicTone).connect(this.master);
    this.effects.gain.value = .65;
    this.voiceGain.gain.value = .95;
    this.musicGain.gain.value = .22;
    this.settings = { music: .22, effects: .65 };
    this.enabled = false;
    this.stepTime = 0;
    this.stepSide = 1;
    this.boosting = false;
    this.charged = false;
    this.hits = {};
    this.voiceCache = new Map();
    this.voiceSource = null;
    this.speaking = false;
    this.noise = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.createStreetEcho();
    this.createRideLoops();
    this.music = new Audio(`${BASE}audio/funkorama.mp3`);
    this.music.loop = true;
    this.music.preload = 'none';
    this.context.createMediaElementSource(this.music).connect(this.musicGain);
    this.music.addEventListener('error', () => {
      document.getElementById('audio-status').textContent = '背景音樂載入失敗，音效仍可使用。';
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.music.pause();
        this.context.suspend();
      } else if (this.enabled) this.activate();
    });
  }

  activate() {
    this.enabled = true;
    this.master.gain.setValueAtTime(1, this.context.currentTime);
    this.context.resume().catch(() => {});
    if (this.settings.music > 0) this.music.play().then(() => {
      const status = document.getElementById('audio-status');
      if (status) status.textContent = '';
    }).catch(() => {
      document.getElementById('audio-status').textContent = '按一下聲音開關即可播放背景音樂。';
    });
  }

  setEnabled(enabled) {
    if (enabled) this.activate();
    else {
      this.enabled = false;
      this.stopVoice();
      this.master.gain.setValueAtTime(0, this.context.currentTime);
      this.music.pause();
    }
  }

  setPlaybackRate(rate) {
    if (this.music) this.music.playbackRate = rate;
  }

  volume(kind, value) {
    this.settings[kind] = value;
    if (kind === 'effects') this.effects.gain.setTargetAtTime(value, this.context.currentTime, .03);
    if (kind === 'music') {
      this.musicGain.gain.setTargetAtTime(value, this.context.currentTime, .03);
      if (this.enabled) {
        if (value === 0) this.music.pause();
        else this.activate();
      }
    }
  }

  stopVoice() {
    if (this.voiceSource) {
      try { this.voiceSource.stop(); } catch {}
      this.voiceSource.disconnect();
      this.voiceSource = null;
    }
    this.speaking = false;
  }

  async playVoice(driver, cue) {
    if (!this.enabled || document.hidden) return false;
    const key = `${driver}-${cue}`;
    try {
      let buffer = this.voiceCache.get(key);
      if (!buffer) {
        const res = await fetch(`${BASE}audio/voices/${key}.mp3`);
        if (!res.ok) return false;
        const arr = await res.arrayBuffer();
        buffer = await this.context.decodeAudioData(arr);
        this.voiceCache.set(key, buffer);
      }
      if (!this.enabled || document.hidden) return false;
      this.stopVoice();
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.voiceGain);
      this.voiceSource = source;
      this.speaking = true;
      source.onended = () => {
        if (this.voiceSource === source) {
          source.disconnect();
          this.voiceSource = null;
          this.speaking = false;
        }
      };
      source.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Short slapback between shopfronts, so effects sit in the street instead of on top of it. */
  createStreetEcho() {
    const { sampleRate } = this.context;
    const length = Math.floor(sampleRate * .7);
    const impulse = this.context.createBuffer(2, length, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
      for (const delay of [.023, .041, .067]) data[Math.floor((delay + channel * .006) * sampleRate)] += .8;
    }
    this.echo = this.context.createConvolver();
    this.echo.buffer = impulse;
    const level = this.context.createGain();
    level.gain.value = .3;
    this.echo.connect(level).connect(this.effects);
  }

  /** Continuous layers: wind, wheels on asphalt, and the rising drift charge. */
  createRideLoops() {
    const loop = (type, frequency, q) => {
      const source = this.context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = this.context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.effects);
      source.start();
      return { source, filter, gain };
    };
    this.wind = loop('bandpass', 500, .6);
    this.wheels = loop('lowpass', 180, 1.2);
    const tone = this.context.createOscillator();
    tone.type = 'triangle';
    const wobble = this.context.createOscillator();
    wobble.frequency.value = 9;
    const wobbleDepth = this.context.createGain();
    wobbleDepth.gain.value = 9;
    wobble.connect(wobbleDepth).connect(tone.frequency);
    const gain = this.context.createGain();
    gain.gain.value = 0;
    tone.connect(gain).connect(this.effects);
    tone.start();
    wobble.start();
    this.charge = { tone, gain };
  }

  /** Volume envelope plus stereo position and echo, shared by every one-shot sound. */
  voice(source, { at = 0, length, volume, pan = 0, attack = .004, echo = .5 }) {
    const time = this.context.currentTime + at;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, time + length);
    const panner = this.context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    const send = this.context.createGain();
    send.gain.value = echo;
    source.connect(gain).connect(panner).connect(this.effects);
    panner.connect(send).connect(this.echo);
    const nodes = [source, gain, panner, send];
    return { time, nodes };
  }

  play(source, time, length, nodes, offset) {
    if (offset === undefined) source.start(time);
    else source.start(time, offset);
    source.stop(time + length + .02);
    source.onended = () => nodes.forEach(node => node.disconnect());
  }

  tone(from, to, length, volume, { type = 'sine', ...options } = {}) {
    const source = this.context.createOscillator();
    source.type = type;
    const { time, nodes } = this.voice(source, { length, volume, ...options });
    source.frequency.setValueAtTime(from, time);
    source.frequency.exponentialRampToValueAtTime(Math.max(30, to), time + length);
    this.play(source, time, length, nodes);
  }

  hiss(from, to, length, volume, { filter: type = 'bandpass', q = .8, ...options } = {}) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    source.connect(filter);
    const { time, nodes } = this.voice(filter, { length, volume, ...options });
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), time + length);
    // A random start keeps repeated steps and hits from sounding machine-stamped.
    this.play(source, time, length, [source, ...nodes], Math.random() * .9);
  }

  notes(frequencies, gap, length, volume, options = {}) {
    frequencies.forEach((frequency, i) => this.tone(frequency, frequency, length, volume, { at: i * gap, ...options }));
  }

  cue(name, strength = 1) {
    if (!this.enabled || document.hidden) return;
    const time = this.context.currentTime;
    const cooldown = name === 'collision' ? .18 : name === 'pass' ? .8 : .06;
    if (time - (this.hits[name] ?? -Infinity) < cooldown) return;
    this.hits[name] = time;
    this.effectsFor(name, Math.max(.05, Math.min(strength, 1.5)));
  }

  effectsFor(name, power) {
    const side = Math.random() * .8 - .4;
    switch (name) {
      case 'step': { // 拖鞋拍地：左右腳交替
        this.stepSide *= -1;
        const pan = this.stepSide * .3;
        this.hiss(1500 + Math.random() * 500, 600, .05, .2 * power, { pan, echo: .2 });
        this.tone(190 + Math.random() * 30, 70, .08, .18 * power, { pan, echo: .1 });
        break;
      }
      case 'collision': // 空心塑膠
        this.hiss(2600, 500, .09, .55 * power, { pan: side });
        this.tone(330, 190, .16, .3 * power, { type: 'triangle', pan: side });
        this.tone(515, 340, .1, .16 * power, { type: 'square', pan: side });
        this.tone(130, 45, .24, .6 * power);
        break;
      case 'boost':
        this.hiss(300, 3800, .75, .5, { attack: .05 });
        this.tone(70, 210, .5, .5, { attack: .02 });
        this.tone(220, 880, .4, .12, { type: 'sawtooth', attack: .03 });
        break;
      case 'miniTurbo':
        this.hiss(700, 5200, .38, .4, { attack: .02 });
        this.tone(95, 240, .28, .4);
        this.notes([659, 988], .06, .16, .14, { type: 'triangle' });
        break;
      case 'charged': // 集滿氣
        this.notes([1319, 1976], .07, .3, .16);
        break;
      case 'pass':
        this.hiss(2400, 350, .42, .42, { pan: side * 2, attack: .09 });
        break;
      case 'countdown':
        this.tone(523, 523, .28, .3, { type: 'triangle' });
        this.tone(1046, 1046, .16, .1);
        break;
      case 'start': // 大聲公喇叭
        for (const f of [523, 659, 784, 1046]) this.tone(f, f, .7, .12, { type: 'triangle', attack: .01 });
        this.hiss(3000, 6000, .3, .14);
        break;
      case 'lap':
        this.notes([784, 1046, 1319], .09, .32, .2, { type: 'triangle' });
        break;
      case 'finish':
        this.notes([523, 659, 784], .13, .3, .22, { type: 'triangle' });
        for (const f of [523, 784, 1046, 1319]) this.tone(f, f, 1.3, .12, { at: .4, type: 'triangle' });
        // 鞭炮
        for (let i = 0; i < 14; i++) this.hiss(3800, 900, .07, .16 + Math.random() * .16, { at: .4 + i * .075 + Math.random() * .04, pan: Math.random() * 1.6 - .8 });
        break;
      case 'pickup':
        this.notes([784, 988, 1319, 1568], .05, .16, .28, { type: 'triangle' });
        break;
      case 'throw':
        this.hiss(500, 2800, .24, .7, { attack: .06, pan: side });
        this.tone(320, 760, .18, .24, { type: 'triangle' });
        break;
      case 'hit': // 拖鞋打臉
        this.hiss(3200, 700, .08, .8, { pan: side });
        this.tone(160, 48, .28, .6);
        this.tone(620, 130, .42, .13, { at: .05, type: 'triangle' });
        break;
      case 'shield':
        this.notes([523, 784, 1175], .05, .7, .13);
        this.hiss(4500, 7500, .5, .07, { attack: .1 });
        break;
      case 'click':
        this.tone(880, 620, .05, .14, { type: 'triangle', echo: 0 });
        this.hiss(3500, 2000, .025, .12, { echo: 0 });
        break;
    }
  }

  update(dt, { racing, paused, speed, pedaling, boosting, speaking, drifting, charge }) {
    if (!this.enabled) return;
    const time = this.context.currentTime;
    const musicLevel = this.settings.music * (paused ? .5 : speaking ? .4 : racing ? 1 : .65);
    this.musicGain.gain.setTargetAtTime(musicLevel, time, .15);
    // Paused music sounds like it moved next door; boosting opens it back up.
    this.musicTone.frequency.setTargetAtTime(paused ? 600 : 20000, time, .12);

    const riding = racing && !paused;
    const pace = riding ? Math.min(speed / 15, 1.4) : 0;
    this.wind.gain.gain.setTargetAtTime(pace ** 2 * (boosting ? .2 : .11), time, .12);
    this.wind.filter.frequency.setTargetAtTime(350 + pace * 1100, time, .12);
    this.wheels.gain.gain.setTargetAtTime(Math.min(pace, 1) * .34, time, .08);
    this.wheels.filter.frequency.setTargetAtTime(110 + pace * 190, time, .08);
    this.charge.gain.gain.setTargetAtTime(riding && drifting && charge > 4 ? .05 : 0, time, .05);
    this.charge.tone.frequency.setTargetAtTime(220 + charge * 4.4, time, .05);
    const charged = riding && charge >= 100;
    if (charged && !this.charged) this.cue('charged');
    this.charged = charged;

    if (riding && pedaling && speed > .5) {
      this.stepTime += dt;
      const interval = Math.max(.13, .42 - speed * .021);
      if (this.stepTime >= interval) {
        this.stepTime %= interval;
        this.cue('step', .5 + Math.min(speed / 14, 1) * .4);
      }
    } else this.stepTime = 0;
    if (boosting && !this.boosting) this.cue('boost');
    this.boosting = boosting;
  }
}
