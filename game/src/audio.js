// All sound is synthesised with WebAudio oscillators — no audio files, nothing to load.
// The context is created lazily on the first user gesture (browser autoplay rules), and a
// soft two-note lantern hum loops under play at very low gain.

const CUES = {
  click: [[660, 0.06, 'sine']],
  start: [[392, 0.12, 'triangle'], [523, 0.12, 'triangle'], [659, 0.2, 'triangle']],
  star: [[988, 0.09, 'sine'], [1319, 0.16, 'sine']],
  oil: [[440, 0.1, 'sine'], [587, 0.18, 'sine']],
  key: [[784, 0.1, 'triangle'], [988, 0.1, 'triangle'], [1175, 0.24, 'triangle']],
  hint: [[1047, 0.14, 'sine']],
  dash: [[523, 0.08, 'sine'], [784, 0.12, 'sine']],
  portal: [[659, 0.12, 'sine'], [988, 0.12, 'sine'], [1319, 0.2, 'sine']],
  gate: [[196, 0.18, 'square'], [262, 0.24, 'triangle']],
  relic: [[784, 0.12, 'triangle'], [1047, 0.12, 'triangle'], [1319, 0.3, 'triangle']],
  break: [[140, 0.16, 'square'], [90, 0.22, 'square']],
  hurt: [[220, 0.14, 'sawtooth'], [165, 0.2, 'sawtooth']],
  deadend: [[330, 0.1, 'sine'], [262, 0.16, 'sine']],
  clear: [[523, 0.14, 'triangle'], [659, 0.14, 'triangle'], [784, 0.14, 'triangle'], [1047, 0.34, 'triangle']],
  win: [[523, 0.16, 'triangle'], [659, 0.16, 'triangle'], [784, 0.16, 'triangle'], [1047, 0.2, 'triangle'], [1319, 0.5, 'triangle']],
  over: [[392, 0.22, 'triangle'], [330, 0.22, 'triangle'], [262, 0.44, 'triangle']],
};

export function createAudio() {
  let context = null;
  let muted = false;
  let humNodes = null;

  function ensureContext() {
    if (!context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      context = new AudioCtor();
    }
    if (context.state === 'suspended') context.resume();
    return context;
  }

  function tone(freq, seconds, type, delay, gainValue) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  function startHum() {
    if (humNodes || !context) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.value = 196;
    gain.gain.value = 0.012;
    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 0.006;
    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(gain).connect(context.destination);
    osc.start();
    lfo.start();
    humNodes = { osc, lfo, gain };
  }

  return {
    /** Call from any user gesture: unlocks audio and starts the lantern hum. */
    unlock() {
      if (ensureContext() && !muted) startHum();
    },
    /** Play a named cue from the table above. Unknown names are ignored. */
    play(name) {
      if (muted || !ensureContext()) return;
      const notes = CUES[name];
      if (!notes) return;
      let delay = 0;
      for (const [freq, seconds, type] of notes) {
        tone(freq, seconds, type, delay, type === 'square' || type === 'sawtooth' ? 0.05 : 0.09);
        delay += seconds * 0.82;
      }
    },
    toggleMute() {
      muted = !muted;
      if (humNodes) humNodes.gain.gain.value = muted ? 0 : 0.012;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
