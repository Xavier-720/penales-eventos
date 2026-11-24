/** Sonidos sintetizados con Web Audio: sin archivos externos ni licencias. */

export type SoundName = 'kick' | 'goal' | 'save' | 'wide' | 'win' | 'lose';

interface ToneOptions {
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  slideTo?: number;
}

export class GameAudio {
  private context: AudioContext | null = null;
  private enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.unlock();
    }
  }

  /** Debe llamarse dentro de un gesto del usuario para habilitar el audio. */
  unlock(): void {
    if (!this.enabled) {
      return;
    }
    const context = this.ensureContext();
    if (context?.state === 'suspended') {
      void context.resume();
    }
  }

  play(name: SoundName): void {
    if (!this.enabled) {
      return;
    }

    const context = this.ensureContext();
    if (!context) {
      return;
    }
    if (context.state === 'suspended') {
      void context.resume();
    }

    switch (name) {
      case 'kick':
        this.noise(0.13, 0.07);
        this.tone(150, 0.18, { gain: 0.07, slideTo: 60 });
        break;
      case 'goal':
        [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
          this.tone(frequency, 0.14, { type: 'triangle', gain: 0.05, delay: index * 0.075 });
        });
        break;
      case 'save':
        this.tone(330, 0.13, { type: 'square', gain: 0.03, slideTo: 250 });
        this.tone(220, 0.2, { type: 'square', gain: 0.03, delay: 0.09, slideTo: 160 });
        break;
      case 'wide':
        this.tone(240, 0.22, { type: 'sawtooth', gain: 0.025, slideTo: 90 });
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, index) => {
          this.tone(frequency, index === 4 ? 0.5 : 0.16, {
            type: 'triangle',
            gain: 0.055,
            delay: index * 0.12,
          });
        });
        break;
      case 'lose':
        [392, 329.63, 261.63].forEach((frequency, index) => {
          this.tone(frequency, 0.22, {
            type: 'triangle',
            gain: 0.035,
            delay: index * 0.13,
            slideTo: frequency * 0.95,
          });
        });
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) {
      return this.context;
    }

    const AudioContextConstructor =
      globalThis.AudioContext ??
      (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioContextConstructor) {
      return null;
    }

    try {
      this.context = new AudioContextConstructor();
    } catch {
      this.context = null;
    }

    return this.context;
  }

  private tone(frequency: number, duration: number, options: ToneOptions = {}): void {
    const context = this.context;
    if (!context) {
      return;
    }

    const { type = 'sine', gain = 0.05, delay = 0, slideTo } = options;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const amplifier = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), start + duration);
    }

    amplifier.gain.setValueAtTime(0.0001, start);
    amplifier.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), start + 0.012);
    amplifier.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(amplifier).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  private noise(duration: number, gain: number): void {
    const context = this.context;
    if (!context) {
      return;
    }

    const frames = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);

    for (let index = 0; index < frames; index += 1) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / frames);
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const amplifier = context.createGain();

    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    amplifier.gain.value = gain;

    source.connect(filter).connect(amplifier).connect(context.destination);
    source.start();
  }
}
