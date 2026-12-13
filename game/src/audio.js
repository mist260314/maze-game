// Synthesised WebAudio sound: no audio files. A low stone-room drone, soft
// footsteps, brass-key chimes, the living wall's rumble, and a heartbeat
// that quickens as the nearest warden closes in.

let audioCtx = null;
let master = null;
let muted = false;
let heartT = 0;

export function ensureAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();
  master = audioCtx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(audioCtx.destination);
  // Ambient drone: two detuned sines through a slow-breathing lowpass.
  const droneGain = audioCtx.createGain(); droneGain.gain.value = 0.035;
  const filter = audioCtx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220;
  for (const freq of [55, 55.7, 110.4]) {
    const osc = audioCtx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
    osc.connect(filter); osc.start();
  }
  const lfo = audioCtx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = audioCtx.createGain(); lfoGain.gain.value = 70;
  lfo.connect(lfoGain); lfoGain.connect(filter.frequency); lfo.start();
  filter.connect(droneGain); droneGain.connect(master);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, { type = 'sine', gain = 0.15, slide = 0, delay = 0 } = {}) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise(dur, { gain = 0.12, freq = 800, q = 0.8, delay = 0, type = 'bandpass' } = {}) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource(); src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter(); filter.type = type;
  filter.frequency.value = freq; filter.Q.value = q;
  const g = audioCtx.createGain(); g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master);
  src.start(t0);
}

export function playEvent(type) {
  if (!audioCtx) return;
  switch (type) {
    case 'step': noise(0.07, { gain: 0.035, freq: 320 + Math.random() * 160 }); break;
    case 'key':
      tone(1318, 0.35, { type: 'triangle', gain: 0.16 });
      tone(1975, 0.5, { type: 'triangle', gain: 0.12, delay: 0.09 });
      tone(2637, 0.6, { gain: 0.07, delay: 0.18 });
      break;
    case 'flask':
      noise(0.25, { gain: 0.08, freq: 900, type: 'lowpass' });
      tone(523, 0.3, { type: 'triangle', gain: 0.1, slide: 260 });
      break;
    case 'locked': tone(196, 0.18, { type: 'square', gain: 0.05 }); tone(147, 0.25, { type: 'square', gain: 0.05, delay: 0.12 }); break;
    case 'spotted': tone(880, 0.28, { type: 'sawtooth', gain: 0.06, slide: 440 }); break;
    case 'douse': noise(0.4, { gain: 0.1, freq: 1400, type: 'highpass' }); break;
    case 'relight': noise(0.15, { gain: 0.08, freq: 2400 }); tone(784, 0.25, { type: 'triangle', gain: 0.08 }); break;
    case 'wallwarn': tone(49, 1.8, { gain: 0.16, slide: 14 }); noise(1.8, { gain: 0.05, freq: 120, type: 'lowpass' }); break;
    case 'wallshift':
      noise(0.8, { gain: 0.22, freq: 90, type: 'lowpass' });
      tone(41, 0.9, { gain: 0.2, slide: -8 });
      break;
    case 'caught':
      tone(392, 0.5, { type: 'sawtooth', gain: 0.12, slide: -220 });
      noise(0.4, { gain: 0.18, freq: 500 });
      break;
    case 'flameout': tone(659, 0.9, { type: 'triangle', gain: 0.1, slide: -480 }); break;
    case 'depthclear':
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.13, delay: i * 0.13 }));
      break;
    case 'win':
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.8, { type: 'triangle', gain: 0.13, delay: i * 0.16 }));
      break;
  }
}

// Called every frame with the nearest warden's distance in tiles.
export function heartbeat(dt, nearestWardenDist, playing) {
  if (!audioCtx || !playing || nearestWardenDist > 6) { heartT = 0; return; }
  heartT -= dt;
  if (heartT <= 0) {
    const urgency = 1 - nearestWardenDist / 6;
    heartT = 1.05 - urgency * 0.55;
    tone(58, 0.14, { gain: 0.1 + urgency * 0.16 });
    tone(52, 0.12, { gain: 0.07 + urgency * 0.1, delay: 0.16 });
  }
}
