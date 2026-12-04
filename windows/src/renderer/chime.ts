// Gong zum Ende von Pomodoro und Pause, im Fenster erzeugt (wie ChimeSynth auf dem Mac).
let context: AudioContext | null = null;

export function chime(kind: string, volume = 0.8) {
  context ??= new AudioContext();
  const ctx = context;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume)) * 0.5;
  master.connect(ctx.destination);
  // Klangschale bzw. Gong: Grundton mit unharmonischen Obertönen, langsam ausklingend
  const base = kind === "longBreak" ? 196 : kind === "shortBreak" ? 261.6 : 329.6;
  const partials = [1, 2.76, 5.4, 8.9];
  partials.forEach((ratio, index) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = base * ratio;
    const gain = ctx.createGain();
    const level = 0.6 / (index + 1);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.5 / (index * 0.6 + 1));
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 4);
  });
}
