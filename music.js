/* Chill background music, generated live in the browser with the Web Audio API.
   No audio files: every note is synthesized, so there is nothing to license.
   Off by default; the taskbar button turns it on and off. */
(function () {
  "use strict";

  const btn = document.getElementById("music-btn");
  if (!btn || !(window.AudioContext || window.webkitAudioContext)) {
    if (btn) btn.hidden = true;
    return;
  }

  const BPM = 72;
  const BEAT = 60 / BPM;
  const EIGHTH = BEAT / 2;
  const SWING = 0.12 * BEAT;            // lazy, laid-back offbeats
  // Two bars per chord: Fmaj7 - Em7 - Dm9 - Cmaj7 (MIDI note numbers)
  const CHORDS = [
    [53, 57, 60, 64],
    [52, 55, 59, 62],
    [50, 53, 57, 60, 64],
    [48, 52, 55, 59]
  ];
  const STEPS_PER_CHORD = 16;           // 2 bars of eighth notes

  let ctx, master, bus, verbSend, playing = false, timer = null;
  let nextTime = 0, step = 0, crackle = null;

  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function setup() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    const warmth = ctx.createBiquadFilter();       // soft, slightly muffled top end
    warmth.type = "lowpass";
    warmth.frequency.value = 3200;
    master.connect(warmth).connect(ctx.destination);

    bus = ctx.createGain();
    bus.connect(master);

    // simple reverb made from a decaying noise burst
    const verb = ctx.createConvolver();
    const len = ctx.sampleRate * 3;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    verb.buffer = ir;
    verbSend = ctx.createGain();
    verbSend.gain.value = 0.35;
    verbSend.connect(verb).connect(master);
  }

  function out(node, wet) {
    node.connect(bus);
    if (wet) node.connect(verbSend);
  }

  // ---------- instruments ----------
  function pad(notes, t, dur) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 1.6);
    g.gain.setValueAtTime(0.05, t + dur - 1.2);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.4);
    f.connect(g);
    out(g, true);
    notes.forEach((m) => {
      [-6, 6].forEach((cents) => {
        const o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = hz(m);
        o.detune.value = cents;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.5);
      });
    });
  }

  function bass(m, t, dur) {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = hz(m - 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    out(g, false);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function keys(m, t, vel) {         // soft electric-piano-ish pluck
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.07 * vel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    out(g, true);
    [[1, 1], [2, 0.18], [3.01, 0.05]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(m) * mult;
      const a = ctx.createGain();
      a.gain.value = amp;
      o.connect(a).connect(g);
      o.start(t);
      o.stop(t + 1.7);
    });
  }

  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    return s;
  }

  function kick(t) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g);
    out(g, false);
    o.start(t);
    o.stop(t + 0.4);
  }

  function snare(t) {               // dusty brush snare
    const s = noise();
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1800;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    s.connect(f).connect(g);
    out(g, true);
    s.start(t, Math.random() * 0.5);
    s.stop(t + 0.25);
  }

  function hat(t, vel) {
    const s = noise();
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.025 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    s.connect(f).connect(g);
    out(g, false);
    s.start(t, Math.random() * 0.5);
    s.stop(t + 0.06);
  }

  function startCrackle() {         // faint vinyl hiss and pops
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.04;
      if (Math.random() < 0.0004) d[i] += (Math.random() * 2 - 1) * 0.9;
    }
    crackle = ctx.createBufferSource();
    crackle.buffer = buf;
    crackle.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2500;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    crackle.connect(f).connect(g);
    out(g, false);
    crackle.start();
  }

  // ---------- sequencer ----------
  function schedule(s, t) {
    const pos = s % STEPS_PER_CHORD;
    const chord = CHORDS[Math.floor(s / STEPS_PER_CHORD) % CHORDS.length];
    const swung = s % 2 === 1 ? t + SWING : t;

    if (pos === 0) pad(chord, t, STEPS_PER_CHORD * EIGHTH);
    if (pos === 0 || pos === 8) bass(chord[0], t, BEAT * 3);
    if (pos === 5 || pos === 13) bass(chord[0] + 7, swung, BEAT);

    const inBar = s % 8;
    if (inBar === 0 || inBar === 5) kick(swung);
    if (inBar === 2 || inBar === 6) snare(t);
    hat(swung, s % 2 ? 0.6 : 1);

    // gentle melody from the chord's own notes, an octave up, with rests
    if (Math.random() < (s % 2 ? 0.3 : 0.5)) {
      const m = chord[Math.floor(Math.random() * chord.length)] + 12 + (Math.random() < 0.25 ? 12 : 0);
      keys(m, swung + Math.random() * 0.01, 0.6 + Math.random() * 0.4);
    }
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.15) {
      schedule(step, nextTime);
      nextTime += EIGHTH;
      step++;
    }
  }

  function play() {
    if (!ctx) setup();
    ctx.resume();
    if (!crackle) startCrackle();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 1.5);
    step = 0;
    nextTime = ctx.currentTime + 0.1;
    timer = setInterval(tick, 25);
    tick();
    playing = true;
    render();
  }

  function stop() {
    playing = false;
    clearInterval(timer);
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + 0.8);
    setTimeout(() => { if (!playing) ctx.suspend(); }, 900);
    render();
  }

  function render() {
    btn.setAttribute("aria-pressed", String(playing));
    btn.querySelector(".label").textContent = playing ? "Music on" : "Music off";
    btn.classList.toggle("on", playing);
  }

  btn.addEventListener("click", () => (playing ? stop() : play()));
  render();
})();
