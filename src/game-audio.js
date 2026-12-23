// Original action sound effects. Background music is a separately licensed recording.
const BASE = import.meta.env.BASE_URL;
export class GameAudio {
  constructor() {
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.effects = this.context.createGain();
    this.voiceGain = this.context.createGain();
    this.musicGain = this.context.createGain();
    this.master.connect(this.context.destination);
    this.effects.connect(this.master);
    this.voiceGain.connect(this.master);
    this.musicGain.connect(this.master);
    this.effects.gain.value = .65;
    this.voiceGain.gain.value = .95;
    this.musicGain.gain.value = .22;
    this.settings = { music: .22, effects: .65 };
    this.enabled = false;
    this.stepTime = 0;
    this.boosting = false;
    this.hits = {};
    this.voiceCache = new Map();
    this.voiceSource = null;
    this.speaking = false;
    this.noise = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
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

  burst(duration, frequency, volume, type = 'noise', endFrequency = frequency) {
    const time = this.context.currentTime;
    const source = type === 'noise' ? this.context.createBufferSource() : this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    if (type === 'noise') source.buffer = this.noise;
    else {
      source.type = type;
      source.frequency.setValueAtTime(frequency, time);
      source.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), time + duration);
    }
    filter.type = 'bandpass';
    filter.Q.value = type === 'noise' ? .7 : 1.5;
    filter.frequency.setValueAtTime(frequency, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), time + duration);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    source.connect(filter).connect(gain).connect(this.effects);
    source.start(time);
    source.stop(time + duration + .015);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  cue(name, strength = 1) {
    if (!this.enabled || document.hidden) return;
    const time = this.context.currentTime;
    const cooldown = name === 'collision' ? .18 : name === 'pass' ? .8 : .06;
    if (time - (this.hits[name] ?? -Infinity) < cooldown) return;
    this.hits[name] = time;
    if (name === 'step') {
      this.burst(.085, 850 + Math.random() * 220, .23 * strength);
      this.burst(.065, 230, .19 * strength, 'triangle', 110);
    } else if (name === 'collision') {
      this.burst(.23, 540, .5 * strength);
      this.burst(.17, 230, .45 * strength, 'triangle', 75);
    } else if (name === 'boost') {
      this.burst(.55, 400, .35, 'noise', 1800);
      this.burst(.23, 210, .18, 'triangle', 500);
    } else if (name === 'pass') this.burst(.28, 1600, .24, 'noise', 400);
    else if (name === 'countdown') this.burst(.16, 1600, .16, 'sine', 1550);
    else if (name === 'start') this.burst(.42, 2200, .21, 'sine', 1800);
    else if (name === 'lap') this.burst(.28, 1350, .16, 'triangle', 1200);
    else if (name === 'finish') {
      this.burst(.9, 2300, .19, 'sine', 1700);
      this.burst(.7, 650, .18);
    } else if (name === 'pickup') {
      this.burst(.12, 880, .18, 'triangle', 1320);
      this.burst(.18, 1320, .16, 'sine', 1760);
    } else if (name === 'throw') {
      this.burst(.22, 950, .24, 'noise', 320);
      this.burst(.15, 520, .18, 'triangle', 220);
    } else if (name === 'hit') {
      this.burst(.26, 420, .42, 'noise', 120);
      this.burst(.24, 340, .32, 'sawtooth', 90);
    } else if (name === 'shield') {
      this.burst(.35, 520, .2, 'sine', 1040);
      this.burst(.3, 780, .16, 'triangle', 1560);
    } else if (name === 'miniTurbo') {
      this.burst(.32, 520, .28, 'noise', 1950);
      this.burst(.2, 300, .18, 'triangle', 680);
    } else if (name === 'cane') {
      this.burst(.2, 580, .3, 'noise', 220);
      this.burst(.16, 260, .26, 'triangle', 120);
    } else if (name === 'bat') {
      this.burst(.18, 720, .32, 'noise', 280);
      this.burst(.24, 1180, .26, 'sine', 640);
    } else if (name === 'selfie') {
      this.burst(.1, 2400, .24, 'noise', 1200);
      this.burst(.22, 1850, .2, 'sine', 2600);
    }
  }

  update(dt, { racing, paused, speed, pedaling, boosting, speaking }) {
    if (!this.enabled) return;
    const musicLevel = this.settings.music * (paused ? .3 : speaking ? .4 : racing ? 1 : .65);
    this.musicGain.gain.setTargetAtTime(musicLevel, this.context.currentTime, .15);
    if (racing && !paused && pedaling && speed > .5) {
      this.stepTime += dt;
      const interval = Math.max(.11, .42 - speed * .021);
      if (this.stepTime >= interval) {
        this.stepTime %= interval;
        this.cue('step', .5 + Math.min(speed / 14, 1) * .5);
      }
    } else this.stepTime = 0;
    if (boosting && !this.boosting) this.cue('boost');
    this.boosting = boosting;
  }
}
