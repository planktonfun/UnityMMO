export class GameAudio {
  constructor() {
    this.context = null;
    this.muted = false;
  }

  init() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) this.context = new AudioContext();
    }
    if (this.context?.state === 'suspended') this.context.resume();
  }

  tone(frequency, duration, type = 'sine', volume = 0.05, slide = 0) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, frequency + slide), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  noise(duration = 0.12, volume = 0.04) {
    if (!this.context || this.muted) return;
    const length = Math.floor(this.context.sampleRate * duration);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(this.context.destination);
    source.start();
  }

  select() { this.tone(520, 0.08, 'sine', 0.035, 120); }
  attack() { this.noise(0.1, 0.035); this.tone(180, 0.12, 'sawtooth', 0.025, -80); }
  hit() { this.noise(0.08, 0.05); this.tone(95, 0.1, 'square', 0.025, -35); }
  hurt() { this.tone(140, 0.18, 'sawtooth', 0.04, -70); }
  jump() { this.tone(240, 0.12, 'sine', 0.03, 160); }
  death() { this.tone(180, 0.7, 'sawtooth', 0.04, -130); }
  interact() { this.tone(440, 0.08, 'sine', 0.03, 80); this.tone(660, 0.12, 'sine', 0.025, 40); }
}
