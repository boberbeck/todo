// Klangwelt mit Web Audio (wie SoundscapePlayer.swift auf dem Mac): Klangteppich aus vier gleitenden Stimmen,
// vereinzelte Glocken, Rauschen wie fernes Wasser, ein weicher Tiefpass für die Helligkeit und ein leiser Raumhall.
// Endlos, offline, ohne Aufnahmen. Neue Stimmungen werden weich übernommen.
import { bellNotes, chord, PROGRESSION, type SoundscapeMood } from "../core/focusSources";

const PAD_LFO_RATES = [0.05, 0.07, 0.09, 0.11];
const PAD_PANS = [-0.4, -0.15, 0.15, 0.4];
const MAX_BELLS = 8;

interface Voice {
  oscillators: OscillatorNode[];
  lfo: OscillatorNode;
}

/** Braunes Rauschen, leicht gefiltert, nahtlos als Schleife (Enden überblendet). */
function noiseBuffer(context: BaseAudioContext, seconds = 12): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.floor(seconds * rate);
  const fade = Math.floor(rate * 0.5);
  const raw = new Float32Array(length + fade);
  let brown = 0;
  let filtered = 0;
  for (let i = 0; i < raw.length; i++) {
    brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    filtered += (brown - filtered) * 0.08;
    raw[i] = filtered * 3.5;
  }
  const buffer = context.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    data.set(raw.subarray(0, length));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = raw[length + i] * (1 - t) + raw[i] * t;
    }
  }
  return buffer;
}

export class SoundscapeEngine {
  private master: GainNode;
  private padBus: GainNode;
  private bellBus: GainNode;
  private noiseGain: GainNode;
  private filter: BiquadFilterNode;
  private voices: Voice[] = [];
  private noise: AudioBufferSourceNode | null = null;
  private noiseSwell: OscillatorNode | null = null;
  private mood: SoundscapeMood | null = null;
  private chordStep = 0;
  private chordTimer: ReturnType<typeof setTimeout> | null = null;
  private bellTimer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private activeBells = 0;
  private built = false;
  playing = false;

  constructor(readonly context: BaseAudioContext, private readonly random: () => number = Math.random) {
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    this.filter = context.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.Q.value = 0.5;
    this.padBus = context.createGain();
    this.bellBus = context.createGain();
    this.noiseGain = context.createGain();
    this.padBus.connect(this.filter);
    this.bellBus.connect(this.filter);
    this.noiseGain.connect(this.filter);
    this.filter.connect(this.master);
    this.reverb();
  }

  /** Raumhall: zwei Verzögerungen (0,41 und 0,53 s), über Kreuz zurückgeführt und gedämpft. */
  private reverb() {
    const c = this.context;
    const split = c.createChannelSplitter(2);
    const merge = c.createChannelMerger(2);
    const left = c.createDelay(1);
    const right = c.createDelay(1);
    left.delayTime.value = 0.41;
    right.delayTime.value = 0.53;
    const dampLeft = c.createBiquadFilter();
    const dampRight = c.createBiquadFilter();
    dampLeft.type = dampRight.type = "lowpass";
    dampLeft.frequency.value = dampRight.frequency.value = 2700;
    const feedLeft = c.createGain();
    const feedRight = c.createGain();
    feedLeft.gain.value = feedRight.gain.value = 0.45;
    const wet = c.createGain();
    wet.gain.value = 0.35;
    this.filter.connect(split);
    split.connect(left, 0);
    split.connect(right, 1);
    // links hallt nach rechts zurück und umgekehrt
    left.connect(dampRight).connect(feedRight).connect(right);
    right.connect(dampLeft).connect(feedLeft).connect(left);
    left.connect(merge, 0, 0);
    right.connect(merge, 0, 1);
    merge.connect(wet).connect(this.master);
  }

  private build(mood: SoundscapeMood) {
    const c = this.context;
    const now = c.currentTime;
    const first = chord(mood, 0);
    this.voices = first.map((frequency, index) => {
      const voiceGain = c.createGain();
      voiceGain.gain.value = 0.65;
      const lfo = c.createOscillator();
      lfo.frequency.value = PAD_LFO_RATES[index];
      const depth = c.createGain();
      depth.gain.value = 0.35;
      lfo.connect(depth).connect(voiceGain.gain);
      const level = c.createGain();
      level.gain.value = index === 0 ? 0.8 : 0.55;
      const pan = c.createStereoPanner();
      pan.pan.value = PAD_PANS[index];
      voiceGain.connect(level).connect(pan).connect(this.padBus);
      // Grundton, leicht verstimmte Zweitstimme und ein Hauch Oberton
      const oscillators = [
        { ratio: 1, gain: 1 },
        { ratio: 1.004, gain: 0.6 },
        { ratio: 2, gain: 0.15 },
      ].map(({ ratio, gain }) => {
        const osc = c.createOscillator();
        osc.frequency.value = frequency * ratio;
        const g = c.createGain();
        g.gain.value = gain;
        osc.connect(g).connect(voiceGain);
        osc.start(now);
        return osc;
      });
      // Schwellen versetzt, damit die Stimmen nicht gemeinsam atmen
      lfo.start(now + index * 1.3);
      return { oscillators, lfo };
    });
    this.noise = c.createBufferSource();
    this.noise.buffer = noiseBuffer(c);
    this.noise.loop = true;
    const swellGain = c.createGain();
    swellGain.gain.value = 0.6;
    this.noiseSwell = c.createOscillator();
    this.noiseSwell.frequency.value = 0.04;
    const swellDepth = c.createGain();
    swellDepth.gain.value = 0.4;
    this.noiseSwell.connect(swellDepth).connect(swellGain.gain);
    this.noise.connect(swellGain).connect(this.noiseGain);
    this.noise.start(now);
    this.noiseSwell.start(now);
    this.built = true;
  }

  /** Stimmung übernehmen: Pegel und Helligkeit gleiten, neue Akkorde kommen beim nächsten Wechsel. */
  setMood(mood: SoundscapeMood) {
    this.mood = mood;
    const now = this.context.currentTime;
    // Faktoren wie auf dem Mac; 0,5 gleicht die Panorama-Verteilung aus
    this.padBus.gain.setTargetAtTime(mood.padLevel * 0.22 * 0.5, now, 1);
    this.bellBus.gain.setTargetAtTime(mood.bellLevel * 0.18 * 0.5, now, 1);
    this.noiseGain.gain.setTargetAtTime(mood.noiseLevel, now, 1);
    this.filter.frequency.setTargetAtTime(350 + mood.brightness * 3200, now, 2);
  }

  start(mood: SoundscapeMood) {
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
    if (!this.built) {
      this.build(mood);
      // Erster Klang ohne Einblenden der Pegel
      const now = this.context.currentTime;
      this.padBus.gain.setValueAtTime(mood.padLevel * 0.11, now);
      this.bellBus.gain.setValueAtTime(mood.bellLevel * 0.09, now);
      this.noiseGain.gain.setValueAtTime(mood.noiseLevel, now);
      this.filter.frequency.setValueAtTime(350 + mood.brightness * 3200, now);
    }
    this.setMood(mood);
    if (this.context instanceof AudioContext && this.context.state !== "running") void this.context.resume();
    this.fade(0.8, 1.2);
    this.playing = true;
    this.scheduleChord();
    if (!this.bellTimer) this.bellTimer = setInterval(() => this.maybeBell(0.25), 250);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.fade(0, 1.2);
    if (this.chordTimer) clearTimeout(this.chordTimer);
    if (this.bellTimer) clearInterval(this.bellTimer);
    this.chordTimer = null;
    this.bellTimer = null;
    // ausklingen lassen, dann anhalten
    this.suspendTimer = setTimeout(() => {
      if (!this.playing && this.context instanceof AudioContext) void this.context.suspend();
    }, 1500);
  }

  close() {
    this.pause();
    if (this.context instanceof AudioContext) void this.context.close();
  }

  private fade(target: number, seconds: number) {
    const gain = this.master.gain;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(target, now + seconds);
  }

  private scheduleChord() {
    if (this.chordTimer) clearTimeout(this.chordTimer);
    const seconds = this.mood?.chordSeconds ?? 30;
    this.chordTimer = setTimeout(() => {
      this.nextChord();
      if (this.playing) this.scheduleChord();
    }, seconds * 1000);
  }

  /** Nächster Akkord: der Teppich gleitet hin (wie auf dem Mac, etwa 1,5 s Zeitkonstante). */
  nextChord(at = this.context.currentTime) {
    if (!this.mood) return;
    this.chordStep = (this.chordStep + 1) % PROGRESSION.length;
    const target = chord(this.mood, this.chordStep);
    this.voices.forEach((voice, index) => {
      voice.oscillators[0].frequency.setTargetAtTime(target[index], at, 1.5);
      voice.oscillators[1].frequency.setTargetAtTime(target[index] * 1.004, at, 1.5);
      voice.oscillators[2].frequency.setTargetAtTime(target[index] * 2, at, 1.5);
    });
  }

  /** Glocken: selten, zufällig, aus der Tonleiter. `seconds` ist der Abstand der Prüfungen. */
  maybeBell(seconds: number, at = this.context.currentTime) {
    if (!this.mood || this.activeBells >= MAX_BELLS) return;
    if (this.random() >= (this.mood.bellsPerMinute / 60) * seconds) return;
    const notes = bellNotes(this.mood);
    if (!notes.length) return;
    this.bell(notes[Math.floor(this.random() * notes.length) % notes.length], at);
  }

  bell(frequency: number, at = this.context.currentTime) {
    const c = this.context;
    const decay = 2.5 + this.random() * 3;
    const amplitude = 0.5 + this.random() * 0.5;
    const partialLevel = 0.2 + this.random() * 0.2;
    const end = at + decay * 7.6;
    const envelope = c.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(amplitude, at + 0.012);
    envelope.gain.setTargetAtTime(0, at + 0.012, decay);
    const pan = c.createStereoPanner();
    pan.pan.value = this.random() * 1.6 - 0.8;
    envelope.connect(pan).connect(this.bellBus);
    const tone = c.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(envelope);
    // Glockiger Teilton, klingt schneller ab
    const partial = c.createOscillator();
    partial.frequency.value = frequency * 2.756;
    const partialGain = c.createGain();
    partialGain.gain.setValueAtTime(partialLevel, at);
    partialGain.gain.setTargetAtTime(0, at + 0.012, decay * 0.35);
    partial.connect(partialGain).connect(envelope);
    tone.start(at);
    partial.start(at);
    tone.stop(end);
    partial.stop(end);
    this.activeBells++;
    tone.onended = () => {
      this.activeBells--;
      envelope.disconnect();
    };
  }
}
