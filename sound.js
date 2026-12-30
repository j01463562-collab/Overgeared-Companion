// Sound without a single sound file: rain, wind, a tavern's murmur, crickets and small signals are made on the spot from noise and tones.
// Browsers only allow sound after the first click or key, so it wakes with that. The music is in music.js; it shares this file's audio.
// Three things with a switch and a volume each: the music, the effects (signals) and the ambience (rain, taverns, wind).
import * as Music from './music.js';
let ac = null, all = null, out = null, air = null, NOISE = null, want = {}, BEDS = {}, suspendTimer = 0, visHandler = null;
const FADING = new Set();
const SW = { all: true, mus: true, fx: true, amb: true }, VOL = { mus: 0.5, fx: 0.35, amb: 0.3 }, live = (k) => SW.all && SW[k];
let HERE = new URL('.', import.meta.url).href;
const rnd = (a, b) => a + Math.random() * (b - a);
function ramp(param, value, tc, t = ac.currentTime) {
  if (typeof param.cancelAndHoldAtTime === 'function') { try { param.cancelAndHoldAtTime(t); } catch { const cur = param.value; param.cancelScheduledValues(t); param.setValueAtTime(cur, t); } }
  else { const cur = param.value; param.cancelScheduledValues(t); param.setValueAtTime(cur, t); }
  param.setTargetAtTime(value, t, tc);
}
function stopBedNodes(b) {
  b.dead = true; clearTimeout(b.t);
  for (const n of b.n || []) for (const s of n.s || []) { try { s.stop(); } catch { /* already silent */ } }
  try { b.g.disconnect(); } catch { /* gone */ }
}

function noise() {
  if (NOISE) return NOISE; const n = ac.sampleRate * 4, mk = (f) => { const b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); f(d); const k = Math.floor(ac.sampleRate * 0.05); for (let i = 0; i < k; i++) d[n - k + i] = d[n - k + i] * (1 - i / k) + d[i] * (i / k); return b; };
  NOISE = {
    pink: mk((d) => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = 0.997 * a + 0.03 * w; b = 0.96 * b + 0.08 * w; c = 0.57 * c + 0.2 * w; d[i] = (a + b + c + w * 0.05) * 0.55; } }),
    brown: mk((d) => { let a = 0; for (let i = 0; i < d.length; i++) { a = (a + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = a * 3.2; } }),
  }; return NOISE;
}
/** A looping noise through filters into a gain. Returns what has to be stopped later. */
function hiss(to, type, filters, gain) { const s = ac.createBufferSource(); s.buffer = noise()[type]; s.loop = true; let n = s; for (const [t, f, q] of filters) { const x = ac.createBiquadFilter(); x.type = t; x.frequency.value = f; if (q) x.Q.value = q; n.connect(x); n = x; } const g = ac.createGain(); g.gain.value = gain; n.connect(g); g.connect(to); s.start(0, rnd(0, 3)); return { s: [s], g, f: n }; }
function lfo(param, hz, depth) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); return o; }
/** Something that happens now and then for as long as the bed plays. */
function now_and_then(bed, a, b, f) { const go = () => { if (bed.dead || !ac || ac.state === 'closed') return; if (ac.state === 'running' && !globalThis.document?.hidden) f(bed.g); bed.t = setTimeout(go, rnd(a, b) * 1000); }; bed.t = setTimeout(go, rnd(0.2, b) * 1000); }
function ping(to, f0, f1, len, gain, type = 'sine', at = 0) { if (!ac || ac.state === 'closed') return; const peak = Math.max(0.0001, gain), t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(Math.max(1, f0), t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.02, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(to); o.start(t); o.stop(t + len + 0.05); }
function puff(to, freq, q, len, gain, at = 0) { if (!ac || ac.state === 'closed') return; const peak = Math.max(0.0001, gain), t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise().pink; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + len * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f); f.connect(g); g.connect(to); s.start(t, rnd(0, 3)); s.stop(t + len + 0.05); }

const MAKE = {
  rain: (g) => [hiss(g, 'pink', [['highpass', 700], ['lowpass', 7500]], 0.5)],
  thunder: (g, bed) => { now_and_then(bed, 11, 26, (to) => { puff(to, 70, 0.6, rnd(2.5, 4.5), 1.6); puff(to, 140, 0.8, 1.2, 0.5, 0.2); }); return []; },
  wind: (g) => { const a = hiss(g, 'pink', [['bandpass', 420, 0.9]], 0.75); a.s.push(lfo(a.f.frequency, 0.07, 190), lfo(a.g.gain, 0.11, 0.3)); return [a]; },
  sea: (g) => { const a = hiss(g, 'brown', [['lowpass', 520]], 0.6), b = hiss(g, 'pink', [['highpass', 2300]], 0.1); a.s.push(lfo(a.g.gain, 0.12, 0.35)); b.s.push(lfo(b.g.gain, 0.12, 0.09)); return [a, b]; },
  fire: (g, bed) => { now_and_then(bed, 0.12, 0.9, (to) => puff(to, rnd(1200, 4200), 3, rnd(0.02, 0.07), rnd(0.2, 0.9))); return [hiss(g, 'brown', [['lowpass', 260]], 0.35)]; },
  crowd: (g, bed) => { now_and_then(bed, 5, 15, (to) => { const f = rnd(1700, 3200); ping(to, f, f * 1.01, 0.18, 0.05); ping(to, f * 1.5, f * 1.5, 0.12, 0.03); }); return [[330, 0.21], [560, 0.33], [980, 0.47]].map(([f, hz], i) => { const a = hiss(g, 'pink', [['bandpass', f, 2.4]], 0.42 - i * 0.1); a.s.push(lfo(a.g.gain, hz, 0.2), lfo(a.g.gain, hz * 3.7, 0.1)); return a; }); },
  birds: (g, bed) => { now_and_then(bed, 2.5, 9, (to) => { const f = rnd(2400, 4200), n = 2 + Math.floor(rnd(0, 4)); for (let i = 0; i < n; i++) ping(to, f * rnd(0.95, 1.1), f * rnd(1.05, 1.3), rnd(0.06, 0.13), 0.16, 'sine', i * 0.15); }); return []; },
  crickets: (g, bed) => { now_and_then(bed, 0.9, 2.1, (to) => { const f = rnd(4100, 4500); for (let i = 0; i < 4; i++) ping(to, f, f, 0.045, 0.055, 'triangle', i * 0.062); }); return []; },
  drips: (g, bed) => { now_and_then(bed, 2, 7, (to) => { const f = rnd(700, 1500); ping(to, f, f * 0.6, 0.16, 0.3); ping(to, f, f * 0.6, 0.16, 0.09, 'sine', 0.23); ping(to, f, f * 0.6, 0.16, 0.03, 'sine', 0.46); }); return [hiss(g, 'brown', [['lowpass', 130]], 0.7)]; },
  hell: (g) => { const a = hiss(g, 'brown', [['lowpass', 110]], 1), o = ac.createOscillator(), x = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 41; f.type = 'lowpass'; f.frequency.value = 120; x.gain.value = 0.1; o.connect(f); f.connect(x); x.connect(g); o.start(); a.s.push(o, lfo(x.gain, 0.05, 0.07)); return [a]; },
  city: (g, bed) => { now_and_then(bed, 6, 16, (to) => puff(to, rnd(180, 420), 0.8, rnd(2.5, 5), 0.5)); return [hiss(g, 'pink', [['lowpass', 480]], 0.35)]; },
  drums: (g, bed) => { let i = 0; now_and_then(bed, 0.52, 0.52, (to) => { const b = [1, 0, 0.6, 0.6][i++ % 4]; if (b) ping(to, 92, 44, 0.26, 0.9 * b, 'sine'); }); return []; },
};
/** Which sounds belong to where the player is. Numbers are loudness. */
export function mix({ ground, roof, sky, hour, fight, spot } = {}) {
  const o = {}, night = hour != null && (hour >= 21 || hour < 5); if (!ground) return o;
  const inn = /\b(?:inn|tavern|bar|restaurant|canteen|feast|hall|market|square|theatre|arena|stadium)\b/i.test(spot || ''), fire = /\b(?:smithy|forge|hearth|kitchen|inn|tavern|camp)\b/i.test(spot || ''), dim = roof ? 0.35 : 1;
  if (ground === 'seoul') o.city = roof ? 0.3 : 0.6; if (ground === 'hell') o.hell = 0.7; if (ground === 'deep') o.drips = 0.6; if (ground === 'sea') o.sea = 0.7;
  if (ground === 'sky') o.wind = 0.5; if ((ground === 'town' && !night) || inn) o.crowd = inn ? (night ? 0.45 : 0.55) : 0.28; if (fire) o.fire = 0.45;
  if (ground !== 'deep') { if (sky === 'rain' || sky === 'storm') o.rain = 0.6 * dim; if (sky === 'storm') o.thunder = 0.7 * (roof ? 0.6 : 1); if (['wind', 'blizzard', 'sand'].includes(sky)) o.wind = Math.max(o.wind || 0, 0.6 * dim); }
  if (!roof && !o.rain && !o.wind && ['wild', 'road', 'town'].includes(ground)) { if (night) o.crickets = 0.5; else if (ground !== 'town' && hour != null && sky !== 'snow') o.birds = 0.4; }
  if (fight) { if (!live('mus')) o.drums = 0.5; delete o.birds; delete o.crickets; } return o;
}
function apply() {
  if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
  for (const [k, v] of Object.entries(live('amb') && !hushed ? want : {})) {
    let b = BEDS[k]; if (!b) { const g = ac.createGain(); g.gain.value = 0; g.connect(air); b = BEDS[k] = { g, dead: false, v: -1 }; b.n = MAKE[k](g, b); }
    if (b.v !== v) { b.v = v; ramp(b.g.gain, v, 1.4, t); }
  }
  for (const [k, b] of Object.entries(BEDS)) if (!live('amb') || hushed || !want[k]) {
    delete BEDS[k]; b.dead = true; clearTimeout(b.t); ramp(b.g.gain, 0, 0.7, t);
    const rec = { b, t: 0 };
    rec.t = setTimeout(() => { FADING.delete(rec); stopBedNodes(b); }, 4200);
    FADING.add(rec);
  }
}
let last = null;
/** Optional host URL resolver override (e.g. Lumiverse L.assets.url). */
export function configure({ url } = {}) { if (url) HERE = url; }
/** Where the player is: the ambience around them, and the piece of music that belongs to it. */
export function scene(o, music, seed) { last = o; want = mix(o); apply(); Music.scene(music === undefined ? null : music, seed); }
/** { all, mus, fx, amb } are switches, { vmus, vfx, vamb } are volumes. */
/** Pause stands for everything that goes on by itself: the piece and the sounds of the place. A chime still rings. */
let hushed = false;
export function hush(v) { if (hushed === !!v) return; hushed = !!v; apply(); }
export function set(o) {
  for (const k of ['all', 'mus', 'fx', 'amb']) if (k in o) SW[k] = !!o[k]; for (const k of ['mus', 'fx', 'amb']) if (`v${k}` in o) VOL[k] = o[`v${k}`];
  if (last) want = mix(last); Music.set({ on: live('mus'), vol: VOL.mus }); if (!ac || ac.state === 'closed') return;
  clearTimeout(suspendTimer); suspendTimer = 0; session(); const t = ac.currentTime;
  ramp(out.gain, live('fx') ? VOL.fx : 0, 0.15, t); ramp(air.gain, live('amb') ? VOL.amb : 0, 0.15, t); apply();
  if (!any() && ac.state === 'running') suspendTimer = setTimeout(() => { suspendTimer = 0; if (!any() && ac?.state === 'running') ac.suspend()?.catch?.(() => {}); }, 1200);
}
const any = () => live('mus') || live('fx') || live('amb');
/** On an iPhone the silent switch would mute the music too. As a player of music it stays audible; with effects alone it keeps to the switch and lets other apps play on. */
const session = () => { try { const a = globalThis.navigator?.audioSession, t = live('mus') ? 'playback' : 'ambient'; if (a && a.type !== t) a.type = t; } catch { /* only Safari knows this */ } };
let nudged = false;
function onRunning() {
  if (!ac || ac.state !== 'running') return;
  nudged = true; apply(); Music.resume();
}
/** Called with the first click or key: only then may a page make a sound. */
export function wake() {
  if (!any()) return; const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return;
  clearTimeout(suspendTimer); suspendTimer = 0;
  if (!ac || ac.state === 'closed') {
    ac = new C(); nudged = false;
    const bus = (v) => { const g = ac.createGain(); g.gain.value = v; return g; }, c = ac.createDynamicsCompressor();
    all = bus(1); all.connect(ac.destination); c.connect(all);
    out = bus(live('fx') ? VOL.fx : 0); air = bus(live('amb') ? VOL.amb : 0); out.connect(c); air.connect(c);
    ac.addEventListener?.('statechange', () => { if (ac?.state === 'running') onRunning(); else Music.notify?.(); });
    Music.attach(ac, all, HERE);
    if (!visHandler && globalThis.document) {
      visHandler = () => { if (!ac || ac.state === 'closed') return; if (document.hidden) ac.suspend()?.catch?.(() => {}); else if (any()) ac.resume()?.then(onRunning, () => {}); };
      document.addEventListener('visibilitychange', visHandler);
    }
  }
  session();
  if (ac.state === 'running') { if (!nudged) onRunning(); return; }               // an iPhone also says 'interrupted', after a call or another app
  ac.resume()?.then(onRunning, () => {});
  if (!nudged) { try { const n = ac.createBufferSource(); n.buffer = ac.createBuffer(1, 1, 22050); n.connect(ac.destination); n.start(0); } catch { /* not needed here */ } }
}
const tune = (L, type, gain, gap, len) => L.forEach((f, i) => { ping(out, f, f, len, gain, type, i * gap); ping(out, f * 2, f * 2, len * 0.7, gain * 0.25, 'sine', i * gap); });
const CUES = {
  level: () => tune([523, 659, 784, 1047], 'triangle', 0.4, 0.09, 0.5), skill: () => tune([392, 587, 784], 'triangle', 0.34, 0.08, 0.45), quest: () => tune([880, 1319], 'sine', 0.34, 0.14, 0.7), secret: () => tune([659, 784, 622], 'sine', 0.32, 0.22, 1.1),
  coin: () => { ping(out, 2090, 2090, 0.16, 0.16, 'square'); ping(out, 2790, 2790, 0.35, 0.2, 'sine', 0.06); }, letter: () => { puff(out, 2600, 1.2, 0.16, 0.5); ping(out, 988, 988, 0.4, 0.2, 'sine', 0.13); }, whisper: () => ping(out, 880, 1320, 0.22, 0.22),
  found: () => tune([392, 587, 880], 'sine', 0.36, 0.17, 1.1), death: () => { ping(out, 220, 52, 1.9, 0.8, 'triangle'); puff(out, 120, 0.7, 1.6, 1); }, world: () => { for (const [m, g] of [[1, 0.5], [2.01, 0.22], [2.76, 0.16], [5.4, 0.05]]) ping(out, 130 * m, 130 * m * 0.995, 2.6 / Math.sqrt(m), g); },
};
export function cue(k) { if (live('fx') && ac?.state === 'running' && CUES[k]) { Music.duck(); CUES[k](); } }
export function dispose() {
  clearTimeout(suspendTimer); suspendTimer = 0;
  if (visHandler && globalThis.document) { document.removeEventListener('visibilitychange', visHandler); visHandler = null; }
  for (const [k, b] of Object.entries(BEDS)) { delete BEDS[k]; stopBedNodes(b); }
  for (const rec of FADING) { clearTimeout(rec.t); stopBedNodes(rec.b); }
  FADING.clear();
  Music.dispose();
  const ctx = ac; ac = all = out = air = NOISE = null; nudged = false;
  try { ctx?.close?.()?.catch?.(() => {}); } catch { /* gone */ }
}
export const names = () => ({ beds: Object.keys(MAKE), cues: Object.keys(CUES) });
export const state = () => ({ ...SW, vol: { ...VOL }, music: Music.state(), awake: ac?.state === 'running', want: { ...want }, playing: Object.keys(BEDS) });
