// audio.js — every sound is synthesised with WebAudio: the Kestrel's engine,
// slipstream wind, ring chimes, warning horn and the thump of a landing.
// Nothing loads from the network; the context starts on the first input.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, engineFilter = null;
  let windSource = null, windGain = null, windFilter = null;
  let master = null;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows RPM.
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    engineOsc.connect(engineFilter);
    sub.connect(subGain).connect(engineFilter);
    engineFilter.connect(engineGain).connect(master);
    engineOsc.start();
    sub.start();
    engineOsc.detune.value = 4;

    // Wind: looped filtered noise, loudness follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // pinkish
      data[i] = last * 1.6;
    }
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(master);
    windSource.start();
    return true;
  }

  function update(plane, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = flying ? plane.rpm : 0;
    engineOsc.frequency.setTargetAtTime(48 + rpm * 118, t, 0.08);
    engineFilter.frequency.setTargetAtTime(300 + rpm * 1500, t, 0.1);
    engineGain.gain.setTargetAtTime(flying ? 0.05 + rpm * 0.11 : 0, t, 0.12);
    const wind = flying ? Math.min(0.22, Math.max(0, (plane.speed - 18) / 420)) : 0;
    windGain.gain.setTargetAtTime(wind, t, 0.15);
    windFilter.frequency.setTargetAtTime(480 + plane.speed * 9, t, 0.2);
  }

  function tone(freq, seconds, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  function noiseBurst(seconds, gain, freq) {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(master);
    src.start();
  }

  return {
    ensureStarted,
    update,
    ringChime() { tone(880, 0.35, 'sine', 0.18); tone(1318, 0.5, 'sine', 0.14, null, 0.09); },
    checkpointStamp() { tone(660, 0.22, 'triangle', 0.2); tone(990, 0.34, 'triangle', 0.16, null, 0.1); },
    warningHorn() { tone(392, 0.28, 'square', 0.07); tone(392, 0.28, 'square', 0.07, null, 0.34); },
    gearClunk() { noiseBurst(0.16, 0.25, 500); tone(120, 0.18, 'sine', 0.2, 70); },
    touchdownThump(hard) { noiseBurst(hard ? 0.5 : 0.28, hard ? 0.5 : 0.3, hard ? 900 : 420); },
    crashCrunch() { noiseBurst(0.9, 0.6, 1100); tone(90, 0.8, 'sawtooth', 0.2, 38); },
    crateAway() { tone(520, 0.3, 'sine', 0.12, 260); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.13)); },
    uiClick() { tone(740, 0.08, 'triangle', 0.1); },
  };
}
