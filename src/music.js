// Adaptive battle soundtrack, synthesised live with the Web Audio API (no audio files).
// Layers: taiko-style drums, galloping bass, string ostinato, choir pad, brass stabs and a lead melody.
// The game sets a mode ('menu' | 'intro' | 'fight' | 'off'), a boss level (0-2) and an intensity (1 = phase one, 2 = phase two).
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 8-bar progression in D minor: Dm Dm Bb C | Dm F Gm A(major, for the harmonic-minor pull back home)
const CHORDS = [[2, 5, 9], [2, 5, 9], [10, 2, 5], [0, 4, 7], [2, 5, 9], [5, 9, 0], [7, 10, 2], [9, 1, 4]];
const ROOTS = [2, 2, 10, 0, 2, 5, 7, 9];
// lead melody: [bar, step, midi, length in 16ths]
const LEAD = [
  [0, 0, 74, 6], [0, 6, 77, 2], [0, 8, 76, 4], [0, 12, 74, 4],
  [1, 0, 69, 8], [1, 8, 74, 4], [1, 12, 77, 4],
  [2, 0, 79, 6], [2, 6, 77, 2], [2, 8, 74, 8],
  [3, 0, 76, 6], [3, 6, 79, 2], [3, 8, 76, 4], [3, 12, 72, 4],
  [4, 0, 81, 6], [4, 6, 79, 2], [4, 8, 77, 4], [4, 12, 76, 4],
  [5, 0, 77, 8], [5, 8, 81, 4], [5, 12, 84, 4],
  [6, 0, 82, 6], [6, 6, 81, 2], [6, 8, 79, 4], [6, 12, 77, 4],
  [7, 0, 76, 8], [7, 8, 73, 4], [7, 12, 76, 2], [7, 14, 81, 2],
];
const LEVEL = [{ bpm: 128, tr: 0 }, { bpm: 140, tr: -2 }, { bpm: 152, tr: 1 }];
const BASS_PAT = [0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 0, 12];
const KICK1 = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0], KICK2 = [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2];

export function createMusic(ctx, dest) {
  const out = ctx.createGain(); out.gain.value = 0.0;
  const muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.7;
  out.connect(muffle); muffle.connect(dest);
  // cheap hall reverb from a generated impulse
  const rev = ctx.createConvolver(); { const n = ctx.sampleRate * 2.2 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } rev.buffer = b; }
  const revGain = ctx.createGain(); revGain.gain.value = 0.32; rev.connect(revGain); revGain.connect(out);
  const bus = (vol, wet) => { const g = ctx.createGain(); g.gain.value = vol; g.connect(out); if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w); w.connect(rev); } return g; };
  const drums = bus(0.9, 0.12), bassBus = bus(0.85, 0), strBus = bus(0.7, 0.5), choirBus = bus(0.6, 0.9), leadBus = bus(0.75, 0.6), brassBus = bus(0.6, 0.5);
  const bassF = ctx.createBiquadFilter(); bassF.type = 'lowpass'; bassF.frequency.value = 520; bassF.Q.value = 5; bassF.connect(bassBus);
  const strF = ctx.createBiquadFilter(); strF.type = 'lowpass'; strF.frequency.value = 2600; strF.connect(strBus);
  const choirF1 = ctx.createBiquadFilter(); choirF1.type = 'bandpass'; choirF1.frequency.value = 650; choirF1.Q.value = 1.4; choirF1.connect(choirBus);
  const choirF2 = ctx.createBiquadFilter(); choirF2.type = 'bandpass'; choirF2.frequency.value = 1150; choirF2.Q.value = 2.2; choirF2.connect(choirBus);
  const leadF = ctx.createBiquadFilter(); leadF.type = 'lowpass'; leadF.frequency.value = 3400; leadF.Q.value = 1.5; leadF.connect(leadBus);
  const brassF = ctx.createBiquadFilter(); brassF.type = 'lowpass'; brassF.frequency.value = 1500; brassF.Q.value = 1; brassF.connect(brassBus);
  const nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); { const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  const S = { mode: 'off', level: 0, intensity: 1, on: true, step: 0, next: 0, timer: null, tr: 0, bpm: 128 };

  function osc(type, freq, t, dur, vol, to, a = 0.005, detune = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + Math.max(a, dur * 0.6)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(to); o.start(t); o.stop(t + dur + 0.03); return o;
  }
  function kick(t, vol = 1) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); o.connect(g); g.connect(drums); o.start(t); o.stop(t + 0.36);
  }
  function tom(t, f, vol = 0.8) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g); g.connect(drums); o.start(t); o.stop(t + 0.32);
  }
  function nz(t, dur, vol, freq, type = 'highpass') {
    const s = ctx.createBufferSource(); s.buffer = nbuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(drums); s.start(t, Math.random() * 0.5, dur + 0.02);
  }
  function snare(t, vol = 0.55) { nz(t, 0.18, vol, 1400, 'bandpass'); tom(t, 190, vol * 0.5); }

  function schedule(step, t, sd) {
    const bar = Math.floor(step / 16) % 8, s = step % 16, loop = Math.floor(step / 128), tr = S.tr, I = S.intensity;
    const ch = CHORDS[bar], root = ROOTS[bar];
    if (S.mode === 'menu' || S.mode === 'intro') {
      // slow and ominous: choir, a low pulse, and the theme picked out on a bell at half speed
      const hb = Math.floor(step / 32) % 8, hs = step % 32, hch = CHORDS[hb];
      if (hs === 0) { for (const n of hch) for (const d of [-7, 7]) { osc('sawtooth', mtof(48 + n + tr), t, sd * 34, 0.11, choirF1, 0.9, d); osc('sawtooth', mtof(48 + n + tr), t, sd * 34, 0.06, choirF2, 0.9, d); } osc('sine', mtof(26 + ROOTS[hb] + tr), t, sd * 30, 0.5, bassBus, 0.3); }
      if (hs % 2 === 0) for (const n of LEAD) if (n[0] === hb && n[1] === hs / 2) { osc('sine', mtof(n[2] + tr), t, 1.6, 0.16, leadBus, 0.004); osc('sine', mtof(n[2] + tr + 12), t, 0.9, 0.05, leadBus, 0.004); }
      if (S.mode === 'intro' && (hs === 0 || hs === 3 || hs === 16)) kick(t, hs === 3 ? 0.5 : 0.85);
      return;
    }
    // ---- fight
    const K = I >= 2 ? KICK2 : KICK1;
    if (K[s]) kick(t, s === 0 ? 0.85 : 0.7);
    if (s === 4 || s === 12) snare(t, I >= 2 ? 0.65 : 0.5);
    if (I >= 2 ? true : s % 2 === 0) nz(t, 0.04, s % 4 === 2 ? 0.16 : 0.08, 7500);
    if ((bar === 3 || bar === 7) && s >= 12) tom(t, [150, 125, 100, 80][s - 12], 0.8);       // fill into the next phrase
    if (bar === 7 && s === 8 && I >= 2) nz(t, 0.9, 0.12, 5000);
    if (bar === 0 && s === 0) { nz(t, 1.6, 0.2, 3500); tom(t, 60, 0.55); }                      // crash on the downbeat
    // galloping bass
    if (I >= 2 || s % 2 === 0 || s === 15) { const m = 26 + root + tr + BASS_PAT[s]; osc('sawtooth', mtof(m), t, sd * 0.95, 0.5, bassF, 0.004); osc('square', mtof(m - 12), t, sd * 0.95, 0.22, bassF, 0.004); }
    // string ostinato
    { const n = ch[ARP[s]], oct = ARP[s] === 2 && s % 8 >= 4 ? 12 : 0, acc = s % 4 === 0 ? 1 : 0.6; osc('sawtooth', mtof(57 + n + oct + tr), t, sd * 0.8, 0.2 * acc, strF, 0.006, -6); osc('sawtooth', mtof(57 + n + oct + tr), t, sd * 0.8, 0.2 * acc, strF, 0.006, 6); }
    // choir holds the chord for the bar
    if (s === 0) for (const n of ch) { osc('sawtooth', mtof(55 + n + tr), t, sd * 16.5, 0.1, choirF1, 0.25, -8); osc('sawtooth', mtof(55 + n + tr), t, sd * 16.5, 0.08, choirF2, 0.25, 8); if (I >= 2) osc('sawtooth', mtof(67 + n + tr), t, sd * 16.5, 0.05, choirF2, 0.25, 5); }
    // brass stabs
    if ((s === 0 || s === 6 || (I >= 2 && s === 11)) && (I >= 2 || bar % 2 === 0)) for (const n of ch) { const o = osc('sawtooth', mtof(43 + n + tr), t, sd * 2.6, 0.2, brassF, 0.02); o.frequency.setValueAtTime(mtof(43 + n + tr) * 0.97, t); o.frequency.linearRampToValueAtTime(mtof(43 + n + tr), t + 0.05); }
    // lead melody: enters on the second pass in phase one, always present in phase two
    if (I >= 2 || loop % 2 === 1) for (const n of LEAD) if (n[0] === bar && n[1] === s) {
      const f = mtof(n[2] + tr - (I >= 2 ? 0 : 12)), d = sd * n[3] * 0.96;
      const o1 = osc('sawtooth', f, t, d, 0.22, leadF, 0.02, -5), o2 = osc('square', f, t, d, 0.1, leadF, 0.02, 5);
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.6; lg.gain.value = f * 0.007; l.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency); l.start(t + 0.12); l.stop(t + d + 0.05);
      if (I >= 2) osc('sawtooth', f * 2, t, d, 0.07, leadF, 0.02, 3);
    }
  }
  function tick() {
    if (S.mode === 'off' || ctx.state !== 'running') return;
    const sd = 60 / S.bpm / 4;
    if (S.next < ctx.currentTime - 0.3) S.next = ctx.currentTime + 0.05;                      // tab was asleep: resync
    while (S.next < ctx.currentTime + 0.14) { schedule(S.step, S.next, sd); S.step++; S.next += sd; }
  }
  const api = {
    setMode(mode) {
      if (mode === S.mode) return; const was = S.mode; S.mode = mode;
      const fightLike = (m) => m === 'fight';
      if (fightLike(mode) !== fightLike(was) || was === 'off') { S.step = 0; S.next = ctx.currentTime + 0.06; }
      out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(mode === 'off' || !S.on ? 0 : mode === 'fight' ? 0.75 : 0.95, ctx.currentTime, 0.25);
      if (!S.timer) S.timer = setInterval(tick, 25);
    },
    setLevel(i) { S.level = i; S.tr = LEVEL[i].tr; S.bpm = LEVEL[i].bpm + (S.intensity >= 2 ? 8 : 0); },
    setIntensity(n) { S.intensity = n; S.bpm = LEVEL[S.level].bpm + (n >= 2 ? 8 : 0); },
    setOn(on) { S.on = on; out.gain.setTargetAtTime(on && S.mode !== 'off' ? (S.mode === 'fight' ? 0.75 : 0.95) : 0, ctx.currentTime, 0.1); },
    muffle(on) { muffle.frequency.setTargetAtTime(on ? 500 : 18000, ctx.currentTime, on ? 0.05 : 0.25); },
    prerender(n) { const sd = 60 / S.bpm / 4; for (let i = 0; i < n; i++) schedule(i, 0.05 + i * sd, sd); out.gain.value = S.mode === 'fight' ? 0.75 : 0.95; },   // offline level check only
    stinger(kind) {                                                                           // short fanfare / fall outside the loop
      if (!S.on) return; const t = ctx.currentTime + 0.03, tr = S.tr;
      if (kind === 'win') { [[62, 0], [65, 0.14], [69, 0.28], [74, 0.42], [77, 0.42], [81, 0.42]].forEach(([m, d]) => { osc('sawtooth', mtof(m + tr), t + d, 1.8 - d, 0.14, brassF, 0.02); osc('sawtooth', mtof(m + tr), t + d, 1.8 - d, 0.1, strF, 0.02, 7); }); nz(t + 0.42, 1.6, 0.2, 3500); kick(t + 0.42); }
      else if (kind === 'lose') { [[62, 0], [61, 0.3], [58, 0.6], [50, 0.9]].forEach(([m, d]) => osc('sawtooth', mtof(m + tr), t + d, 1.4, 0.16, brassF, 0.05)); tom(t + 0.9, 50, 1); }
      else if (kind === 'phase') { for (let i = 0; i < 6; i++) tom(t + i * 0.07, 160 - i * 16, 0.9); nz(t + 0.42, 1.8, 0.3, 3000); kick(t + 0.42); for (const n of [2, 5, 9]) osc('sawtooth', mtof(50 + n + tr), t + 0.42, 1.5, 0.2, brassF, 0.02); }
    },
  };
  return api;
}
