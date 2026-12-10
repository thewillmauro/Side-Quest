// Tiny Web Audio synth: no audio files needed.
let ctx: AudioContext | null = null;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
}

function tone(freq: number, start: number, dur: number, vol: number, type: OscillatorType = "square") {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  const t = ctx.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

/** Player joined: classic coin */
export function coin() { tone(988, 0, 0.08, 0.08); tone(1319, 0.08, 0.35, 0.08); }

/** Quest complete: level-up arpeggio */
export function levelUp() {
  [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.07, 0.25, 0.07));
  tone(1568, 0.4, 0.6, 0.06, "triangle");
}

/** Final round horn */
export function horn() {
  [392, 392, 523].forEach((f, i) => tone(f, i * 0.25, i === 2 ? 1.2 : 0.2, 0.12, "sawtooth"));
}

export function say(text: string) {
  const s = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!s) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.08;
  const v = s.getVoices().find((v) => /Samantha|Google US English|Daniel|Karen/i.test(v.name));
  if (v) u.voice = v;
  s.speak(u);
}
