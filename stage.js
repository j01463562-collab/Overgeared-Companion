// What surrounds the chat: the place behind it, the sky over it, and a title card when something great begins.
// This file only draws. What to draw is decided elsewhere and handed in.
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let back, tint, sky, pen, card, bg = '', kind = '', raf = 0, last = 0, P = [], queue = [], timer = 0, weatherTimer = 0, showing = false;

function mount() {
  if (!back || !sky) return;
  const lumi = !!globalThis.SillyTavern?.getContext?.()?.lumi;
  if (lumi) {
    const app = document.querySelector('#root [class*="_app_"]') || document.querySelector('#root > :not(#og-back):not(#og-sky)');
    if (app) {
      back.style.zIndex = sky.style.zIndex = '0';
      if (back.nextSibling !== sky || sky.nextSibling !== app) app.before(back, sky);
      return;
    }
  }
  const at = document.querySelector('#bg1');
  if (at) {
    if (at.nextSibling !== back || back.nextSibling !== sky) at.after(back, sky);
  } else if (!back.isConnected) {
    document.body.prepend(back, sky);
  }
}
export function build() {
  for (const id of ['og-back', 'og-sky', 'og-title']) document.getElementById?.(id)?.remove();
  back = document.createElement('div'); back.id = 'og-back'; back.setAttribute('aria-hidden', 'true'); back.innerHTML = '<i></i><i></i><b></b>'; tint = back.lastElementChild;
  sky = document.createElement('canvas'); sky.id = 'og-sky'; sky.setAttribute('aria-hidden', 'true'); pen = sky.getContext?.('2d') || null;
  card = document.createElement('div'); card.id = 'og-title'; card.hidden = true; card.setAttribute('role', 'status');
  mount();
  document.body.append(card); card.addEventListener('click', next);
  addEventListener('resize', size); document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}
/** The picture behind the chat, darkened by the hour. An empty one gives the user's own background back. */
export function place(url, hour, on) {
  if (!back) return; mount(); const want = on && url ? url : ''; back.classList.toggle('on', !!want);
  const h = hour ?? 12; tint.className = h < 5 || h >= 21 ? 'night' : h < 7 ? 'dawn' : h >= 18 ? 'dusk' : 'day';
  if (want === bg) return; bg = want; const [a, b] = back.children, old = a.classList.contains('on') ? a : b, neu = old === a ? b : a;
  if (want) { neu.style.backgroundImage = `url(${JSON.stringify(want)})`; neu.classList.add('on'); } old.classList.remove('on');
}

// ------------------------------------------------------------------ the sky: a few soft particles, thirty frames a second, none while nobody looks
const KINDS = {
  rain: { n: 130, c: '190,210,235', a: 0.34, vy: 15, vx: -2.2, s: [9, 20], line: true }, storm: { n: 190, c: '185,205,235', a: 0.42, vy: 19, vx: -5, s: [12, 26], line: true, flash: true },
  snow: { n: 90, c: '255,255,255', a: 0.75, vy: 1.1, vx: 0.4, s: [1, 3.2], sway: 1 }, blizzard: { n: 210, c: '255,255,255', a: 0.7, vy: 3.4, vx: -7.5, s: [1, 3], sway: 0.6 },
  ash: { n: 70, c: '170,160,155', a: 0.5, vy: 0.8, vx: 0.5, s: [1, 2.8], sway: 1.2 }, embers: { n: 55, c: '255,150,60', a: 0.8, vy: -1.3, vx: 0.5, s: [0.8, 2.2], sway: 1.4 },
  petals: { n: 38, c: '255,196,214', a: 0.75, vy: 1.2, vx: 1.1, s: [3, 5.5], sway: 1.8, leaf: true }, leaves: { n: 32, c: '222,142,62', a: 0.75, vy: 1.4, vx: 1.7, s: [4, 7], sway: 2, leaf: true },
  sand: { n: 170, c: '214,180,120', a: 0.42, vy: 0.5, vx: 11, s: [6, 18], line: true }, wind: { n: 20, c: '255,255,255', a: 0.13, vy: 0.2, vx: 15, s: [40, 110], line: true }, fog: { n: 9, c: '205,212,222', a: 0.09, vy: 0, vx: 0.35, s: [180, 380], fog: true },
};
const rnd = (a, b) => a + Math.random() * (b - a);
function size() { if (!sky) return; sky.width = innerWidth; sky.height = innerHeight; }
const born = (k, any) => ({ x: rnd(-40, sky.width + 40), y: any ? rnd(0, sky.height) : k.vy >= 0 ? -20 : sky.height + 20, s: rnd(...k.s), v: rnd(0.7, 1.3), t: rnd(0, 6.3) });
export function weather(name, on) {
  const want = on && KINDS[name] && !calm() ? name : ''; if (!sky || want === kind) return; clearTimeout(weatherTimer); weatherTimer = 0; if (want) mount(); kind = want; sky.classList.toggle('on', !!want); if (!want) { if (raf) { cancelAnimationFrame?.(raf); raf = 0; } weatherTimer = setTimeout(() => { weatherTimer = 0; if (!kind) { P = []; pen?.clearRect(0, 0, sky.width, sky.height); } }, 900); return; }
  size(); const k = KINDS[want], few = innerWidth < 640 ? 0.5 : 1; P = Array.from({ length: Math.ceil(k.n * few) }, () => born(k, true)); run();
}
function run() { if (!raf && kind && !document.hidden && globalThis.requestAnimationFrame) raf = requestAnimationFrame(step); }
function step(now) {
  raf = 0; if (!kind || document.hidden || !pen) return; if (now - last < 32) { run(); return; }
  const f = Math.min(3, (now - last) / 33 || 1), k = KINDS[kind]; last = now; pen.clearRect(0, 0, sky.width, sky.height);
  if (k.flash && Math.random() < 0.004) sky.classList.add('flash'); else if (k.flash) sky.classList.remove('flash');                      // sheet lightning, far off and soft
  pen.lineWidth = k.line ? 1.1 : 1; pen.strokeStyle = pen.fillStyle = `rgba(${k.c},${k.a})`; if (k.line) pen.beginPath();
  for (const p of P) {
    p.t += 0.03 * f; p.x += (k.vx * p.v + (k.sway ? Math.sin(p.t) * k.sway * 0.6 : 0)) * f; p.y += k.vy * p.v * f;
    if (p.y > sky.height + 30 || p.y < -30 || p.x > sky.width + 420 || p.x < -420) { Object.assign(p, born(k)); if (Math.abs(k.vx) > Math.abs(k.vy)) { p.y = rnd(0, sky.height); p.x = k.vx > 0 ? -20 - p.s : sky.width + 20; } }
    if (k.line) { const l = p.s / Math.hypot(k.vx, k.vy); pen.moveTo(p.x, p.y); pen.lineTo(p.x - k.vx * l, p.y - k.vy * l); }
    else if (k.fog) { const g = pen.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, `rgba(${k.c},${k.a})`); g.addColorStop(1, `rgba(${k.c},0)`); pen.fillStyle = g; pen.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); }
    else if (k.leaf) { pen.beginPath(); pen.ellipse(p.x, p.y, p.s, p.s * (0.25 + 0.3 * Math.abs(Math.sin(p.t * 1.7))), p.t, 0, 6.3); pen.fill(); }
    else { pen.beginPath(); pen.arc(p.x, p.y, p.s, 0, 6.3); pen.fill(); }
  }
  if (k.line) pen.stroke(); run();
}

// ------------------------------------------------------------------ title cards
/** { img, over, name, sub, faces, by, small }. Every part is ready HTML-safe text; faces is markup of ours. They wait for each other. */
export function title(o) { queue.push(o); if (queue.length > 3) queue.splice(0, queue.length - 3); if (!showing) next(); }
function next() {
  clearTimeout(timer); const o = queue.shift(); if (!o) { showing = false; card?.classList.remove('on'); timer = setTimeout(() => { if (!showing && card) card.hidden = true; }, 500); return; }
  showing = true; card.hidden = false; card.className = o.small ? 'small' : ''; card.innerHTML = `${o.img ? `<img src="${escAttr(o.img)}" alt="">` : ''}<div><small>${o.over || ''}</small><b>${o.name}</b>${o.sub ? `<span>${o.sub}</span>` : ''}${o.faces ? `<p>${o.faces}</p>` : ''}</div>${o.by ? `<em>${o.by}</em>` : ''}`;
  void card.offsetWidth; card.classList.add('on'); timer = setTimeout(next, o.small ? 3800 : 6200);
}
export function clear() {
  queue = []; clearTimeout(weatherTimer); weatherTimer = 0; clearTimeout(timer); timer = 0;
  if (raf) { cancelAnimationFrame?.(raf); raf = 0; }
  place('', 12, false); weather('', false); P = []; if (sky) pen?.clearRect(0, 0, sky.width, sky.height);
  if (showing) { showing = false; card?.classList.remove('on'); if (card) card.hidden = true; }
}
export const state = () => ({ bg, kind, showing, waiting: queue.length });
