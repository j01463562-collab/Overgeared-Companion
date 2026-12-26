/**
 * The Earth outside the game, as a globe that turns: drag, pinch, scroll. Drawn from one flat picture on a plain canvas, no library.
 * What the player doesn't know yet lies under fog; homes only appear once somebody has given the address away.
 */
const R = Math.PI / 180, FW = 720, FH = 360;
let tex = null, wait = null;
/** The flat picture as raw pixels, loaded once. */
function texture(src) {
  if (tex) return Promise.resolve(tex);
  return (wait ??= new Promise((ok, no) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); try { const d = x.getImageData(0, 0, c.width, c.height); tex = { w: c.width, h: c.height, p: new Uint32Array(d.data.buffer) }; ok(tex); } catch (e) { wait = null; no(e); } }; i.onerror = (e) => { wait = null; no(e); }; i.src = src; }));
}
/** Fog as a small flat picture: 255 = shut, 0 = open. `holes` = [lon, lat, degrees]. */
export function fogField(holes) {
  const f = new Uint8Array(FW * FH).fill(255);
  for (const [lon, lat, deg] of holes) {
    const sy = Math.sin(lat * R), cy = Math.cos(lat * R), y0 = Math.max(0, Math.floor((90 - lat - deg) / 180 * FH)), y1 = Math.min(FH - 1, Math.ceil((90 - lat + deg) / 180 * FH));
    for (let y = y0; y <= y1; y++) { const la = 90 - (y + .5) / FH * 180, a = Math.sin(la * R) * sy, b = Math.cos(la * R) * cy; for (let x = 0; x < FW; x++) { const d = Math.acos(Math.min(1, Math.max(-1, a + b * Math.cos(((x + .5) / FW * 360 - 180 - lon) * R)))) / R; if (d < deg) { const v = Math.max(0, (d / deg - .45) / .55), n = y * FW + x; const g = 255 * v * v * (3 - 2 * v); if (g < f[n]) f[n] = g; } } }
  }
  return f;
}
/** Where a place stands on the screen (centre 0,0; radius 1; y down), or null when it's on the far side. */
export function project(lon, lat, v) {
  const l = (lon - v.lon) * R, a = lat * R, b = v.lat * R, z = Math.sin(b) * Math.sin(a) + Math.cos(b) * Math.cos(a) * Math.cos(l);
  return z < .02 ? null : { x: Math.cos(a) * Math.sin(l), y: -(Math.cos(b) * Math.sin(a) - Math.sin(b) * Math.cos(a) * Math.cos(l)), z };
}
/** Puts homes that stand in the same town side by side round it, so that each can be touched. `p` = [{x, y, home}] in pixels, changed in place. */
export function spread(p, gap = 27) {
  for (let n = 0; n < 14; n++) { let hit = false; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) { const a = p[i], b = p[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= gap) continue; hit = true; if (d < .5) { const w = (i * 2.4 + j) % 6.283; dx = Math.cos(w); dy = Math.sin(w); d = 1; } const m = (gap - Math.min(d, gap)) / 2 + .2, k = a.home === b.home ? [1, 1] : a.home ? [2, 0] : [0, 2]; a.x -= dx / d * m * k[0]; a.y -= dy / d * m * k[0]; b.x += dx / d * m * k[1]; b.y += dy / d * m * k[1]; } if (!hit) break; }
  return p;
}
/** @param box the element with .og-pin children that carry data-lon and data-lat @param v {lon, lat, k} the view, kept by the caller */
export function mountGlobe(box, { src, fog, v }) {
  const c = box.querySelector('canvas'), x = c.getContext('2d'), pins = [...box.querySelectorAll('.og-pin')].map((el) => ({ el, lon: +el.dataset.lon, lat: +el.dataset.lat, home: el.classList.contains('home'), top: /here|sel/.test(el.className) }));
  let T = tex, raf = 0, fast = 0, vx = 0, vy = 0, live = true, buf = null, bw = 0, bh = 0;
  const calm = matchMedia?.('(prefers-reduced-motion:reduce)').matches;
  const rad = () => Math.min(box.clientWidth, box.clientHeight) * .46 * v.k;
  function paint() {
    const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return; const q = fast ? .5 : Math.min(1.5, devicePixelRatio || 1), w = Math.round(W * q), h = Math.round(H * q), r = rad() * q, cx = w / 2, cy = h / 2;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!buf || bw !== w || bh !== h) { buf = x.createImageData(w, h); bw = w; bh = h; }
    const o = new Uint32Array(buf.data.buffer), sb = Math.sin(v.lat * R), cb = Math.cos(v.lat * R), r2 = r * r; o.fill(0);
    if (T) for (let j = 0; j < h; j++) {
      const Y = -(j + .5 - cy) / r, m = 1 - Y * Y; if (m <= 0) continue; const s = Math.sqrt(m) * r, a = Math.max(0, Math.ceil(cx - s)), e = Math.min(w, Math.floor(cx + s));
      for (let i = a; i < e; i++) {
        const X = (i + .5 - cx) / r, z = Math.sqrt(Math.max(0, m - X * X)), la = Math.asin(Math.min(1, Math.max(-1, Y * cb + z * sb))), lo = Math.atan2(X, z * cb - Y * sb) / R + v.lon;
        let U = (lo + 180) / 360; U -= Math.floor(U); const V = .5 - la / Math.PI, t = T.p[Math.min(T.h - 1, V * T.h | 0) * T.w + (U * T.w | 0)];
        let f = 1; if (fog) { const gx = U * FW - .5, gy = Math.min(FH - 1.001, Math.max(0, V * FH - .5)), x0 = Math.floor(gx), y0 = gy | 0, dx = gx - x0, dy = gy - y0, A = (x0 + FW) % FW, B = (x0 + 1) % FW, p0 = y0 * FW, p1 = p0 + FW; f = 1 - ((fog[p0 + A] * (1 - dx) + fog[p0 + B] * dx) * (1 - dy) + (fog[p1 + A] * (1 - dx) + fog[p1 + B] * dx) * dy) / 255 * .86; }
        const L = (.5 + .5 * Math.min(1, z * 1.35 + (Y - X) * .16)) * f, k = 1 - f; o[j * w + i] = 0xff000000 | Math.min(255, ((t >> 16) & 255) * L + 20 * k) << 16 | Math.min(255, ((t >> 8) & 255) * L + 17 * k) << 8 | Math.min(255, (t & 255) * L + 20 * k);
      }
    }
    x.putImageData(buf, 0, 0); x.globalCompositeOperation = 'destination-over';
    const g = x.createRadialGradient(cx, cy, r * .97, cx, cy, r * 1.12); g.addColorStop(0, 'rgba(150,215,240,.75)'); g.addColorStop(.35, 'rgba(110,180,220,.25)'); g.addColorStop(1, 'rgba(90,150,200,0)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r * 1.12, 0, 7); x.fill(); x.globalCompositeOperation = 'source-over'; if (!T) { x.fillStyle = '#1d4a66'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); }
    place(W, H);
  }
  function place(W, H) {
    const r = rad(), on = []; for (const p of pins) { const q = project(p.lon, p.lat, v); p.el.hidden = !q || Math.abs(q.x * r) > W / 2 + 20 || Math.abs(q.y * r) > H / 2 + 20 || (p.home && !p.top && v.k < 1.7); if (!p.el.hidden) on.push({ p, home: p.home, x: W / 2 + q.x * r, y: H / 2 + q.y * r, z: q.z }); }
    spread(on, v.k > 1.7 ? 27 : 9); const taken = [];
    for (const o of on.sort((a, b) => b.p.top - a.p.top || a.home - b.home || b.z - a.z)) { const s = o.p.el.lastElementChild, w = (o.p.w ||= (s.offsetWidth || 80) / 2 + 3); o.p.el.style.left = `${o.x.toFixed(1)}px`; o.p.el.style.top = `${o.y.toFixed(1)}px`; o.p.el.style.opacity = Math.min(1, o.z * 4); const b = [o.x - w, o.y - 7, o.x + w, o.y + 28], ok = o.z > .15 && !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]); o.p.el.classList.toggle('named', ok); if (ok) taken.push(b); }
  }
  const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live && box.isConnected) paint(); }); };
  const step = () => { if (!live || !box.isConnected) return; if (Math.hypot(vx, vy) < .02) { fast = 0; draw(); return; } v.lon -= vx; v.lat = Math.max(-85, Math.min(85, v.lat + vy)); vx *= .92; vy *= .92; draw(); requestAnimationFrame(step); };
  let still = 0; const settle = () => { clearTimeout(still); still = setTimeout(() => { fast = 0; draw(); }, 140); };
  const api = {
    turn(dx, dy) { const s = 1 / rad() / R; vx = dx * s / Math.max(.25, Math.cos(v.lat * R)); vy = dy * s; v.lon = ((v.lon - vx + 540) % 360 + 360) % 360 - 180; v.lat = Math.max(-85, Math.min(85, v.lat + vy)); fast = 1; draw(); settle(); },
    fling() { if (calm || Math.hypot(vx, vy) < .15) { vx = vy = 0; return; } clearTimeout(still); fast = 1; step(); },
    zoom(f) { v.k = Math.max(1, Math.min(9, v.k * f)); fast = 1; draw(); settle(); },
    stop() { live = false; clearTimeout(still); }, draw,
  };
  if (!T) texture(src).then((t) => { T = t; draw(); }, () => { box.classList.add('plain'); });
  paint(); return api;
}
