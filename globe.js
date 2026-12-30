/**
 * The Earth outside the game, as a globe that turns: drag, pinch, scroll.
 * Uses a zero-dependency WebGL fragment shader when available (full DPR, smooth 60fps),
 * with automatic fallback to the CPU software raycaster.
 * What the player doesn't know yet lies under fog; homes only appear once somebody has given the address away.
 */
const R = Math.PI / 180, FW = 720, FH = 360;
let tex = null, imgCache = null, wait = null;

/** Load the flat world image once; keep Image object for WebGL and decoded ImageData for CPU fallback. */
function loadImage(src) {
  if (imgCache) return Promise.resolve(imgCache);
  return (wait ??= new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => { imgCache = i; ok(i); };
    i.onerror = (e) => { wait = null; no(e); };
    i.src = src;
  }));
}

function getCpuTex(img) {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  tex = { w: c.width, h: c.height, p: new Uint32Array(d.data.buffer) };
  return tex;
}

let fogCacheKey = '', fogCacheVal = null;
const detRand = (s) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Fog as a small flat picture: 255 = shut, 0 = open. `holes` = [lon, lat, degrees]. */
export function fogField(holes) {
  if (!holes?.length) return new Uint8Array(FW * FH).fill(255);
  const key = holes.map((h) => `${h[0].toFixed(2)},${h[1].toFixed(2)},${h[2].toFixed(1)}`).join('|');
  if (key === fogCacheKey && fogCacheVal) return fogCacheVal;

  const f = new Uint8Array(FW * FH).fill(255);
  const stamp = (lon, lat, deg, core = 0.20) => {
    const clat = Math.max(-85, Math.min(85, lat));
    const sy = Math.sin(clat * R), cy = Math.cos(clat * R);
    const y0 = Math.max(0, Math.floor((90 - clat - deg) / 180 * FH));
    const y1 = Math.min(FH - 1, Math.ceil((90 - clat + deg) / 180 * FH));
    const inv = 1 / Math.max(0.05, 1 - core);
    for (let y = y0; y <= y1; y++) {
      const la = 90 - (y + .5) / FH * 180, a = Math.sin(la * R) * sy, b = Math.cos(la * R) * cy;
      const row = y * FW;
      for (let x = 0; x < FW; x++) {
        const d = Math.acos(Math.min(1, Math.max(-1, a + b * Math.cos(((x + .5) / FW * 360 - 180 - lon) * R)))) / R;
        if (d < deg) {
          const v = Math.max(0, (d / deg - core) * inv);
          const g = (255 * v * v * (3 - 2 * v)) | 0;
          if (g < f[row + x]) f[row + x] = g;
        }
      }
    }
  };
  for (let idx = 0; idx < holes.length; idx++) {
    const [lon, lat, deg] = holes[idx];
    const wide = deg * 1.38;
    stamp(lon, lat, wide, 0.22);
    // 3 asymmetric valley spurs (unequal angles & reaches -> organic coastline, never a round spot)
    const seed = lon * 13.7 + lat * 29.3 + idx * 5.1;
    const a0 = detRand(seed) * 6.28318;
    const cosLat = Math.max(0.28, Math.cos(lat * R));
    const gaps = [0, 1.88 + (detRand(seed + 1.7) - 0.5) * 0.55, 3.96 + (detRand(seed + 2.9) - 0.5) * 0.55];
    const reaches = [0.50, 0.38, 0.26];
    for (let k = 0; k < 3; k++) {
      const a = a0 + gaps[k];
      const off = wide * (reaches[k] + 0.16 * detRand(seed + k * 4.3));
      const sr = wide * (0.56 + 0.22 * detRand(seed + k * 7.1));
      stamp(lon + Math.cos(a) * off / cosLat, lat + Math.sin(a) * off, sr, 0.14);
    }
  }
  // Bridge nearby discovered cities (< 26 deg) into natural regional valleys
  for (let i = 0; i < holes.length; i++) {
    const [lo1, la1, d1] = holes[i];
    for (let j = i + 1; j < holes.length; j++) {
      const [lo2, la2, d2] = holes[j];
      const dlo = ((lo2 - lo1 + 540) % 360) - 180;
      const cd = Math.sin(la1 * R) * Math.sin(la2 * R) + Math.cos(la1 * R) * Math.cos(la2 * R) * Math.cos(dlo * R);
      const ang = Math.acos(Math.min(1, Math.max(-1, cd))) / R;
      if (ang < 26) {
        const br = Math.min(d1, d2) * 1.14;
        stamp(lo1 + dlo * 0.34, la1 + (la2 - la1) * 0.34, br, 0.16);
        stamp(lo1 + dlo * 0.67, la1 + (la2 - la1) * 0.67, br, 0.16);
      }
    }
  }
  fogCacheKey = key;
  fogCacheVal = f;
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

const VS_SRC = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FS_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uSize;
uniform float uRad;
uniform float uLon;
uniform float uLat;
uniform float uPerf;
uniform sampler2D uMap;
uniform sampler2D uFog;
uniform float uHasMap;
uniform float uHasFog;
const float PI = 3.14159265359;
const float RAD = 0.01745329252;

// True 3D spherical value & swirling mist FBM noise — zero seam at +-180 deg, zero pinch at Poles!
float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash3(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}
float fbm3_2(vec3 p) {
  float v = 0.0;
  float a = 0.56;
  for (int i = 0; i < 2; i++) {
    v += a * noise3(p);
    p = vec3(0.80 * p.x + 0.60 * p.z, p.y, -0.60 * p.x + 0.80 * p.z) * 2.05 + vec3(13.1, 7.7, 5.3);
    a *= 0.44;
  }
  return v;
}
float fbm3_4(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = vec3(0.80 * p.x + 0.60 * p.z, p.y, -0.60 * p.x + 0.80 * p.z) * 2.04 + vec3(11.7, 7.3, 5.9);
    a *= 0.50;
  }
  return v;
}
float sampleFogDir(vec3 Q) {
  float la = asin(clamp(Q.y, -1.0, 1.0));
  float lo = atan(Q.x, Q.z) / RAD;
  float u = fract((lo + 180.0) / 360.0);
  float v = clamp(0.5 - la / PI, 0.002, 0.998);
  return texture2D(uFog, vec2(u, v)).r;
}

vec3 viewToWorld(vec3 v, float sb, float cb, float sl, float cl) {
  float wy = v.y * cb + v.z * sb;
  float wzp = v.z * cb - v.y * sb;
  float wx = v.x * cl + wzp * sl;
  float wz = -v.x * sl + wzp * cl;
  return vec3(wx, wy, wz);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) - uSize * 0.5;
  float X = p.x / uRad;
  float Y = -p.y / uRad;
  float d2 = X * X + Y * Y;
  if (d2 > 1.0) {
    float r = sqrt(d2);
    if (r < 1.16) {
      float t = clamp((r - 0.985) / 0.175, 0.0, 1.0);
      vec3 gcol = mix(vec3(0.46, 0.78, 0.98), vec3(0.14, 0.34, 0.68), t);
      float a = pow(max(1.0 - t, 0.0001), 2.7) * 0.62;
      gl_FragColor = vec4(gcol * a, a);
      return;
    }
    gl_FragColor = vec4(0.0);
    return;
  }
  float z = sqrt(max(0.0, 1.0 - d2));
  float sb = sin(uLat * RAD);
  float cb = cos(uLat * RAD);
  float sl = sin(uLon * RAD);
  float cl = cos(uLon * RAD);

  // True 3D sphere normal in Earth world space (seam-free & pole-free!)
  vec3 P = normalize(viewToWorld(vec3(X, Y, z), sb, cb, sl, cl));
  float la = asin(clamp(P.y, -1.0, 1.0));
  float lo = atan(P.x, P.z) / RAD;
  float U = fract((lo + 180.0) / 360.0);
  float V = clamp(0.5 - la / PI, 0.002, 0.998);

  // Seam-safe equirectangular sampling
  vec3 base = vec3(0.10, 0.28, 0.44);
  if (uHasMap > 0.5) {
    vec3 cMain = texture2D(uMap, vec2(U, V)).rgb;
    float edge = 1.0 - smoothstep(0.0, 0.006, min(U, 1.0 - U));
    if (edge > 0.001) {
      vec3 cOpp = texture2D(uMap, vec2(U < 0.5 ? 0.998 : 0.002, V)).rgb;
      cMain = mix(cMain, cOpp, edge * 0.5);
    }
    base = cMain;
  }

  // Directional sunlight + ocean specular sheen
  vec3 N = normalize(vec3(X, Y, z));
  vec3 sunView = normalize(vec3(-0.36, 0.34, 0.87));
  vec3 sunWorld = normalize(viewToWorld(sunView, sb, cb, sl, cl));
  float diff = clamp(dot(N, sunView), 0.0, 1.0);
  float isOcean = smoothstep(0.02, 0.14, base.b - max(base.r, base.g * 0.92));
  vec3 H = normalize(sunView + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0001), 28.0) * isOcean * 0.28;
  vec3 litEarth = base * (0.48 + 0.58 * diff) + vec3(0.86, 0.95, 1.0) * spec;

  // Twilight-Atlas Mist + Antique-Gold Celestial Graticule + Candlelit Parting Rim
  vec3 col = litEarth;
  float clearMask = 1.0;
  if (uHasFog > 0.5) {
    float fg0 = texture2D(uFog, vec2(U, V)).r;
    if (fg0 > 0.002) {
      float guard = smoothstep(0.02, 0.24, fg0);

      // Dimmed twilight Earth so unexplored continents, mountains & coastlines stay softly legible
      float luma = dot(base, vec3(0.299, 0.587, 0.114));
      vec3 coolBase = mix(base, vec3(luma * 0.72, luma * 0.84, luma * 1.08), 0.42);
      vec3 dimEarth = coolBase * (0.26 + 0.22 * diff) + vec3(0.016, 0.030, 0.060);

      // Pole-safe, zoom-compensated celestial lat/lon graticule (meridians fade above 72-84 deg)
      float latDeg = la / RAD;
      float cosLat = max(0.08, cos(la));
      float pxDeg = 90.0 / max(uRad, 120.0);
      float dLat = abs(fract(latDeg / 30.0 + 0.5) - 0.5) * 30.0;
      float parLine = 1.0 - smoothstep(pxDeg * 0.50, pxDeg * 1.45, dLat);
      float dLon = abs(fract(lo / 30.0 + 0.5) - 0.5) * 30.0 * cosLat;
      float merLine = (1.0 - smoothstep(pxDeg * 0.50, pxDeg * 1.45, dLon)) * (1.0 - smoothstep(72.0, 84.0, abs(latDeg)));
      float eqRing = 1.0 - smoothstep(pxDeg * 0.65, pxDeg * 1.75, abs(latDeg));
      float polarRing = 1.0 - smoothstep(pxDeg * 0.55, pxDeg * 1.55, abs(abs(latDeg) - 66.5));
      float gridBase = max(max(parLine, merLine) * 0.72, max(eqRing, polarRing));

      if (uPerf > 0.5) {
        // Fast Performance Mode: matching moody twilight smoke, graticule & parting rim
        float n1 = noise3(vec3(P.x * 3.0, P.y * 3.4, P.z * 3.0));
        float n2 = noise3(vec3(P.x * 6.2, P.y * 6.8, P.z * 6.2) + vec3(5.3, 2.7, 9.1));
        float cFast = n1 * 0.60 + n2 * 0.40;
        float fogMask = smoothstep(0.08, 0.78, fg0 + (cFast - 0.50) * 0.48 * guard);
        clearMask = 1.0 - fogMask;
        float puff = smoothstep(0.28, 0.80, cFast);
        vec3 smokeCol = mix(vec3(0.048, 0.078, 0.145), vec3(0.42, 0.52, 0.68), puff);
        vec3 veiledEarth = mix(dimEarth, smokeCol, 0.24 + 0.50 * puff);
        veiledEarth += vec3(0.82, 0.68, 0.36) * gridBase * smoothstep(0.42, 0.88, fogMask) * (1.0 - puff * 0.42) * 0.20;
        float rim = smoothstep(0.04, 0.38, fogMask) * (1.0 - smoothstep(0.42, 0.88, fogMask));
        vec3 rimCol = mix(vec3(0.96, 0.75, 0.38), vec3(0.46, 0.82, 0.96), isOcean * 0.62) * rim * (0.24 + 0.24 * puff);
        col = mix(litEarth, veiledEarth, fogMask) + rimCol;
      } else {
        // Full Quality: 2-stage 3D domain-warped curling smoke tendrils + antique-gold graticule + warm parting rim
        vec3 q = vec3(
          fbm3_2(P * 2.4 + vec3(1.1, 3.7, 6.3)) - 0.5,
          fbm3_2(P * 2.4 + vec3(8.3, 1.9, 4.1)) - 0.5,
          fbm3_2(P * 2.4 + vec3(5.7, 9.1, 2.4)) - 0.5
        );
        vec3 Q = normalize(P + q * 0.16 * guard);
        float fg = sampleFogDir(Q);

        vec3 r = vec3(
          fbm3_2(P * 3.1 + q * 1.45 + vec3(2.3, 6.1, 1.4)) - 0.5,
          fbm3_2(P * 3.1 + q * 1.45 + vec3(9.4, 2.7, 5.8)) - 0.5,
          fbm3_2(P * 3.1 + q * 1.45 + vec3(4.6, 8.2, 7.3)) - 0.5
        );
        float c = fbm3_4(P * 3.6 + r * 1.15);
        float cSun = fbm3_2((P + sunWorld * 0.065) * 3.6 + r * 1.15);
        float wisp = fbm3_2(P * 7.2 + q * 1.8 + vec3(3.4, 5.1, 2.2));

        // Organic curling parting boundary
        float fogMask = smoothstep(0.06, 0.80, fg + ((c - 0.50) * 0.52 + (wisp - 0.50) * 0.18) * guard);
        clearMask = 1.0 - fogMask;

        // Semi-transparent sculpted twilight smoke: calm dark pockets reveal dimEarth, curling ribbons glow silver-blue
        float puff = smoothstep(0.28, 0.78, c);
        float crest = clamp((c - cSun) * 3.6 + 0.50, 0.0, 1.0);
        vec3 deepNavy = vec3(0.048, 0.078, 0.145);
        vec3 smokeMid = vec3(0.16, 0.23, 0.36);
        vec3 smokeTop = vec3(0.58, 0.68, 0.82);
        vec3 smokeCol = mix(deepNavy, mix(smokeMid, smokeTop, crest * (0.48 + 0.52 * diff)), puff);
        smokeCol += vec3(0.20, 0.26, 0.36) * smoothstep(0.56, 0.88, wisp) * 0.45;
        float smokeBlend = 0.20 + 0.58 * puff;
        vec3 veiledEarth = mix(dimEarth, smokeCol, smokeBlend);

        // Delicate antique-gold celestial graticule across the twilight mist
        veiledEarth += vec3(0.84, 0.69, 0.38) * gridBase * smoothstep(0.42, 0.88, fogMask) * (1.0 - puff * 0.42) * 0.20;

        // Warm candlelit amber-gold + coastal cyan rim along the organic parting edge
        float rim = smoothstep(0.04, 0.38, fogMask) * (1.0 - smoothstep(0.42, 0.88, fogMask));
        vec3 rimCol = mix(vec3(0.96, 0.75, 0.38), vec3(0.46, 0.82, 0.96), isOcean * 0.62) * rim * (0.26 + 0.28 * puff);

        col = mix(litEarth, veiledEarth, fogMask) + rimCol;
      }
    }
  }

  // Atmospheric Fresnel rim scattering
  float fresnel = pow(max(1.0 - z, 0.0001), 3.1);
  vec3 atm = vec3(0.38, 0.78, 1.0) * fresnel * (0.38 * clearMask + 0.22);
  gl_FragColor = vec4(clamp(col + atm, 0.0, 1.0), 1.0);
}
`;

function createGlRenderer(c, fog, perf) {
  let gl = null;
  try {
    gl = c.getContext('webgl', { alpha: true, antialias: !perf, premultipliedAlpha: true })
      || c.getContext('experimental-webgl', { alpha: true, antialias: !perf });
  } catch { return null; }
  if (!gl) return null;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, VS_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FS_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return null; }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const makeTex = (unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const mapTex = makeTex(0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([29, 74, 102, 255]));
  const fogTex = makeTex(1);
  if (fog) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, FW, FH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, fog);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  }

  const u = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1i(u('uMap'), 0);
  gl.uniform1i(u('uFog'), 1);
  gl.uniform1f(u('uHasFog'), fog ? 1 : 0);
  gl.uniform1f(u('uHasMap'), 0);
  const locSize = u('uSize'), locRad = u('uRad'), locLon = u('uLon'), locLat = u('uLat'), locPerf = u('uPerf'), locHasMap = u('uHasMap');
  let hasMap = false;

  return {
    setImage(img) {
      try {
        gl.getError();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, mapTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if (gl.getError() !== gl.NO_ERROR) return false;
        gl.uniform1f(locHasMap, 1);
        hasMap = true;
        return true;
      } catch {
        return false;
      }
    },
    render(w, h, r, lon, lat, isPerf = false) {
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(locSize, w, h);
      gl.uniform1f(locRad, r);
      gl.uniform1f(locLon, lon);
      gl.uniform1f(locLat, lat);
      gl.uniform1f(locPerf, isPerf ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return hasMap;
    },
    dispose() {
      gl.deleteTexture(mapTex);
      gl.deleteTexture(fogTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension('WEBGL_lose_context')?.loseContext();   // browsers keep about 16 of them, and drop the oldest: that would be the one behind the flat maps
    },
  };
}

/** @param box the element with .og-pin children that carry data-lon and data-lat @param v {lon, lat, k} the view, kept by the caller */
export function mountGlobe(box, { src, fog, v, perf = false }) {
  let c = box.querySelector('canvas');
  const pins = [...box.querySelectorAll('.og-pin')].map((el) => ({ el, lon: +el.dataset.lon, lat: +el.dataset.lat, home: el.classList.contains('home'), top: /here|sel/.test(el.className) }));
  let glr = createGlRenderer(c, fog, perf);
  let cpuCtx = glr ? null : c.getContext('2d');
  let isPerf = !!perf;
  /** A canvas that once was WebGL never gives anything else: put a clean one in its place. */
  const cleanCanvas = () => { const fresh = c.cloneNode(false); c.replaceWith(fresh); c = fresh; };
  const switchToCpu = () => {
    if (glr) { glr.dispose(); glr = null; }
    cleanCanvas();
    cpuCtx = c.getContext('2d');
  };
  /** The graphics card has dropped the picture (sleep, a driver restart): draw it anew, and without the card if that keeps happening. */
  let again = 2;
  const watch = () => c.addEventListener?.('webglcontextlost', (e) => {
    if (!live || !glr || e.target !== c) return;
    glr = null; cleanCanvas();
    if (again-- > 0) glr = createGlRenderer(c, fog, isPerf);
    if (glr) watch(); else switchToCpu();
    if (imgCache) show(imgCache); else draw();
  });
  if (glr) watch(); else if (!cpuCtx) switchToCpu();          // the shader was refused
  let T = tex, raf = 0, stepRaf = 0, fast = 0, vx = 0, vy = 0, live = true, buf = null, bw = 0, bh = 0;
  const calm = matchMedia?.('(prefers-reduced-motion:reduce)').matches;
  const rad = () => Math.min(box.clientWidth, box.clientHeight) * .46 * v.k;

  function paint() {
    const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
    if (glr) {
      const maxDpr = isPerf ? (fast ? 0.72 : 1) : Math.min(2, devicePixelRatio || 1);
      const w = Math.max(1, Math.round(W * maxDpr)), h = Math.max(1, Math.round(H * maxDpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      glr.render(w, h, rad() * maxDpr, v.lon, v.lat, isPerf);
      place(W, H);
      return;
    }
    const x = cpuCtx || (cpuCtx = c.getContext('2d'));
    if (!x) return;
    const q = fast || isPerf ? .5 : Math.min(1.5, devicePixelRatio || 1), w = Math.round(W * q), h = Math.round(H * q), r = rad() * q, cx = w / 2, cy = h / 2;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!buf || bw !== w || bh !== h) { buf = x.createImageData(w, h); bw = w; bh = h; }
    const o = new Uint32Array(buf.data.buffer), sb = Math.sin(v.lat * R), cb = Math.cos(v.lat * R); o.fill(0);
    if (T) for (let j = 0; j < h; j++) {
      const Y = -(j + .5 - cy) / r, m = 1 - Y * Y; if (m <= 0) continue; const s = Math.sqrt(m) * r, a = Math.max(0, Math.ceil(cx - s)), e = Math.min(w, Math.floor(cx + s));
      for (let i = a; i < e; i++) {
        const X = (i + .5 - cx) / r, z = Math.sqrt(Math.max(0, m - X * X)), la = Math.asin(Math.min(1, Math.max(-1, Y * cb + z * sb))), lo = Math.atan2(X, z * cb - Y * sb) / R + v.lon;
        let U = (lo + 180) / 360; U -= Math.floor(U); const V = .5 - la / Math.PI, t = T.p[Math.min(T.h - 1, V * T.h | 0) * T.w + (U * T.w | 0)];
        let f = 1; if (fog) { const gx = U * FW - .5, gy = Math.min(FH - 1.001, Math.max(0, V * FH - .5)), x0 = Math.floor(gx), y0 = gy | 0, dx = gx - x0, dy = gy - y0, A = (x0 + FW) % FW, B = (x0 + 1) % FW, p0 = y0 * FW, p1 = p0 + FW; f = 1 - ((fog[p0 + A] * (1 - dx) + fog[p0 + B] * dx) * (1 - dy) + (fog[p1 + A] * (1 - dx) + fog[p1 + B] * dx) * dy) / 255 * .68; }
        const L = .5 + .5 * Math.min(1, z * 1.35 + (Y - X) * .16), k = 1 - f;
        o[j * w + i] = 0xff000000
          | Math.min(255, ((t >> 16) & 255) * L * f + 42 * k) << 16
          | Math.min(255, ((t >> 8) & 255) * L * f + 24 * k) << 8
          | Math.min(255, (t & 255) * L * f + 14 * k);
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
  const step = () => { stepRaf = 0; if (!live || !box.isConnected) return; if (Math.hypot(vx, vy) < .02) { fast = 0; draw(); return; } v.lon -= vx; v.lat = Math.max(-85, Math.min(85, v.lat + vy)); vx *= .92; vy *= .92; draw(); stepRaf = requestAnimationFrame(step); };
  let still = 0; const settle = () => { clearTimeout(still); still = setTimeout(() => { if (fast) { fast = 0; draw(); } }, 120); };
  const api = {
    webgl: !!glr,
    turn(dx, dy) { const s = 1 / rad() / R; vx = dx * s / Math.max(.25, Math.cos(v.lat * R)); vy = dy * s; v.lon = ((v.lon - vx + 540) % 360 + 360) % 360 - 180; v.lat = Math.max(-85, Math.min(85, v.lat + vy)); fast = (!glr || isPerf) ? 1 : 0; draw(); settle(); },
    fling() { if (calm || isPerf || Math.hypot(vx, vy) < .15) { vx = vy = 0; if (fast) { fast = 0; draw(); } return; } clearTimeout(still); fast = (!glr || isPerf) ? 1 : 0; step(); },
    zoom(f) { v.k = Math.max(1, Math.min(9, v.k * f)); fast = (!glr || isPerf) ? 1 : 0; draw(); settle(); },
    /** Instant 0-ms pin selection update without touching WebGL or textures! */
    syncPins() {
      for (const p of pins) p.top = /here|sel/.test(p.el.className);
      const W = box.clientWidth, H = box.clientHeight;
      if (W && H) place(W, H);
    },
    setPerf(on) {
      if (isPerf === !!on) return;
      isPerf = !!on;
      draw();
    },
    stop() {
      live = false;
      clearTimeout(still);
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (stepRaf) { cancelAnimationFrame(stepRaf); stepRaf = 0; }
      if (glr) { glr.dispose(); glr = null; }
      cleanCanvas();                                          // the panel may use this canvas again, for a globe or for a flat map
    },
    draw,
  };
  // 0% idle GPU: no continuous driftLoop; renders only on open, image load, drag, zoom, or fling!
  function show(img) {
    if (!live) return;
    if (glr) {
      if (!glr.setImage(img)) {
        switchToCpu();
        try { T = getCpuTex(img); } catch { box.classList.add('plain'); }
      }
    } else {
      try { T = getCpuTex(img); } catch { box.classList.add('plain'); }
    }
    draw();
  }
  loadImage(src).then(show, () => { if (live) box.classList.add('plain'); });
  paint();
  return api;
}

// ------------------------------------------------------------------ Flat-Map Civ V / Tribal Cloud & Mist Fog-of-War (Cached Zero-Churn Singleton)
const FLAT_FOG_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uSize;
uniform float uPerf;
uniform sampler2D uFog;

float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2v(vec2 p) {
  return vec2(hash2(p), hash2(p + vec2(17.13, 31.71)));
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i + vec2(0.0, 0.0)), hash2(i + vec2(1.0, 0.0)), u.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = rot * p * 2.03 + vec2(11.3, 6.7);
    a *= 0.5;
  }
  return v;
}
// Soft overlapping round cumulus pillows (Civ V / Tribal cotton clouds — zero sharp foil creases)
float cumulus2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float acc = 0.0;
  for (int j = 0; j < 3; j++) {
    float dy = float(j) - 1.0;
    for (int k = 0; k < 3; k++) {
      float dx = float(k) - 1.0;
      vec2 cell = i + vec2(dx, dy);
      vec2 jit = hash2v(cell);
      vec2 off = vec2(dx, dy) + 0.12 + 0.76 * jit - f;
      float rad = 0.82 + 0.36 * hash2(cell + vec2(5.7, 9.2));
      float d2 = dot(off, off) / (rad * rad);
      float puff = max(0.0, 1.0 - d2);
      float p2 = puff * puff;
      float w = 0.65 + 0.35 * hash2(cell + vec2(2.3, 4.1));
      acc += w * p2 * (0.78 + 0.22 * puff);
    }
  }
  return 1.0 - exp(-acc * 1.35);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
  float fg0 = texture2D(uFog, uv).r;

  // Aspect-corrected & gently wind-swept stratocumulus coordinates
  vec2 p = vec2(uv.x * 1.3333, uv.y);
  vec2 w = vec2(p.x * 0.80 + p.y * 0.14, p.y * 1.06 - p.x * 0.05);
  float guard = smoothstep(0.02, 0.24, fg0);

  if (uPerf > 0.5) {
    // Ultra-fast Performance Mode: lightweight semi-transparent cloud & mist veil
    if (fg0 < 0.004) { gl_FragColor = vec4(0.0); return; }
    float n1 = fbm2(w * 3.8);
    float n2 = noise2(w * 9.5 + vec2(3.7, 8.1));
    float cFast = (1.0 - (2.0 * n1 - 1.0) * (2.0 * n1 - 1.0)) * 0.58 + n2 * 0.42;
    float fg = texture2D(uFog, uv + vec2(n1 - 0.5, n2 - 0.5) * 0.065 * guard).r;
    float alpha = clamp(smoothstep(0.16, 0.78, fg + (cFast - 0.50) * 0.52 * guard) * (0.38 + 0.34 * cFast), 0.0, 0.72);
    if (alpha < 0.004) { gl_FragColor = vec4(0.0); return; }
    vec3 col = mix(vec3(0.68, 0.74, 0.82), vec3(0.96, 0.97, 0.985), smoothstep(0.25, 0.86, cFast));
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  // Domain-warp UV before sampling uFog so coastlines bend into natural cloud bays & peninsulas
  vec2 q = vec2(fbm2(w * 2.55 + vec2(1.3, 4.7)) - 0.5, fbm2(w * 2.55 + vec2(8.9, 2.1)) - 0.5);
  vec2 wuv = uv + vec2(q.x * 0.088, q.y * 0.108) * guard;
  float fg = texture2D(uFog, wuv).r;

  // Early exit deep inside explored clearings (after checking potential offset cloud shadow reach)
  float fgShCheck = texture2D(uFog, wuv - vec2(0.017, 0.023)).r;
  if (max(fg, fgShCheck) < 0.02) { gl_FragColor = vec4(0.0); return; }

  // Multi-scale cotton cumulus pillows + feathery FBM vapor
  vec2 sw = w + q * 0.24;
  float dBig = cumulus2(sw * 4.3);
  float dMed = cumulus2(sw * 8.4 + vec2(13.7, 7.1));
  float vapor = fbm2(sw * 7.4 + vec2(3.1, 9.4));
  float fine = fbm2(w * 16.5 + vec2(vapor * 0.85));
  float cloudH = dBig * 0.44 + dMed * 0.24 + vapor * 0.22 + fine * 0.10;

  // Self-shadowing directional sunlight from upper-left (Civ V daylight clouds)
  vec2 eps = vec2(0.018, 0.020);
  float cloudHSun = cumulus2((sw - eps) * 4.3) * 0.50 + cumulus2((sw - eps) * 8.4 + vec2(13.7, 7.1)) * 0.26 + fbm2((sw - eps) * 7.4 + vec2(3.1, 9.4)) * 0.24;
  float slope = clamp((cloudH - cloudHSun) * 3.8 + 0.54, 0.0, 1.0);
  float light = smoothstep(0.18, 0.88, slope * 0.62 + cloudH * 0.46 + (fine - 0.5) * 0.14);

  // SEMI-TRANSPARENT TWO-LAYER FOG (Civ V + Tribal):
  // 1) Translucent wispy mist fringe drifting across the border
  float mistField = fg + (vapor - 0.49) * 0.50 * guard + (fine - 0.50) * 0.18 * guard;
  float mistAlpha = smoothstep(0.16, 0.65, mistField) * (0.26 + 0.24 * vapor);

  // 2) Fluffy cumulus cloud banks — semi-transparent (0.40 troughs -> 0.78 thick cotton puffs) so map art peeks softly underneath!
  float bankField = fg + (cloudH - 0.51) * 0.72 * guard + (fine - 0.50) * 0.14 * guard;
  float bankAlpha = smoothstep(0.34, 0.78, bankField);
  float deepFill = smoothstep(0.74, 0.98, fg) * (0.34 + 0.34 * cloudH);
  float cloudAlpha = clamp(max(bankAlpha * (0.48 + 0.30 * cloudH), mistAlpha) + deepFill * 0.24, 0.0, 0.78);

  // 3) Offset directional cloud drop-shadow cast onto revealed map edge
  float shH = cumulus2((sw - vec2(0.021, 0.024)) * 4.3) * 0.62 + vapor * 0.38;
  float shBank = smoothstep(0.36, 0.80, fgShCheck + (shH - 0.51) * 0.60);
  float shadow = shBank * (1.0 - bankAlpha) * 0.22;

  float totalAlpha = cloudAlpha + shadow * (1.0 - cloudAlpha);
  if (totalAlpha < 0.004) { gl_FragColor = vec4(0.0); return; }

  // Civ V / Tribal Daylight Cumulus Palette (cool slate undersides -> dove silver -> creamy sunlit cotton)
  vec3 troughCol = vec3(0.59, 0.655, 0.745);
  vec3 midCol = vec3(0.80, 0.838, 0.888);
  vec3 crestCol = vec3(0.968, 0.975, 0.986);
  vec3 cumulusCol = mix(mix(troughCol, midCol, clamp(light * 1.45, 0.0, 1.0)), crestCol, smoothstep(0.42, 0.92, light));

  // Airy pale mist color on wispy fringes so semi-transparent edges stay vaporous, never muddy grey
  vec3 mistCol = vec3(0.86, 0.898, 0.942);
  vec3 finalCloudCol = mix(mistCol, cumulusCol, smoothstep(0.14, 0.74, bankAlpha));

  // Single-pass exact premultiplied-alpha composite of ground drop-shadow + cloud deck
  vec3 shadowTint = vec3(0.06, 0.09, 0.14);
  vec3 premultRgb = finalCloudCol * cloudAlpha + shadowTint * (shadow * (1.0 - cloudAlpha));
  gl_FragColor = vec4(premultRgb, totalAlpha);
}
`;

let flatMaskCacheKey = '', flatMaskCacheVal = null;

export function buildFlatMask(input, w = 280, h = 210) {
  const holes = Array.isArray(input) ? input : (input?.holes || []);
  const route = Array.isArray(input) ? [] : (input?.route || []);
  const key = `${w}x${h}|${holes.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)},${p[2].toFixed(3)}`).join(';')}|${route.map((r) => `${r[0].toFixed(3)},${r[1].toFixed(3)}`).join(';')}`;
  if (key === flatMaskCacheKey && flatMaskCacheVal) return flatMaskCacheVal;

  const f = new Uint8Array(w * h).fill(255);
  const stampEllipse = (cx, cyIso, rx, ry, ang, core = 0.18) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const maxR = Math.max(rx, ry);
    const x0 = Math.max(0, Math.floor((cx - maxR) * w)), x1 = Math.min(w - 1, Math.ceil((cx + maxR) * w));
    const y0 = Math.max(0, Math.floor(((cyIso - maxR) / 0.75) * h)), y1 = Math.min(h - 1, Math.ceil(((cyIso + maxR) / 0.75) * h));
    const inv = 1 / Math.max(0.05, 1 - core);
    for (let y = y0; y <= y1; y++) {
      const dy = ((y + 0.5) / h) * 0.75 - cyIso;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) / w - cx;
        const lx = (dx * ca + dy * sa) / rx;
        const ly = (-dx * sa + dy * ca) / ry;
        const d = Math.hypot(lx, ly);
        if (d < 1) {
          const v = Math.max(0, (d - core) * inv);
          const g = (255 * v * v * (3 - 2 * v)) | 0;
          if (g < f[row + x]) f[row + x] = g;
        }
      }
    }
  };

  const stampCapsule = (ax, ayIso, bx, byIso, rad) => {
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - rad) * w)), x1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + rad) * w));
    const y0 = Math.max(0, Math.floor(((Math.min(ayIso, byIso) - rad) / 0.75) * h)), y1 = Math.min(h - 1, Math.ceil(((Math.max(ayIso, byIso) + rad) / 0.75) * h));
    const abx = bx - ax, aby = byIso - ayIso, ab2 = abx * abx + aby * aby + 1e-8;
    const inv = 1 / 0.84;
    for (let y = y0; y <= y1; y++) {
      const py = ((y + 0.5) / h) * 0.75;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) / w;
        const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ayIso) * aby) / ab2));
        const d = Math.hypot(px - (ax + abx * t), py - (ayIso + aby * t)) / rad;
        if (d < 1) {
          const v = Math.max(0, (d - 0.16) * inv);
          const g = (255 * v * v * (3 - 2 * v)) | 0;
          if (g < f[row + x]) f[row + x] = g;
        }
      }
    }
  };

  // 1. Asymmetric organic valley basin + 3 irregular directional spurs per pin (never circular, never X-clover)
  for (let idx = 0; idx < holes.length; idx++) {
    const [hx, hy, hr] = holes[idx];
    const cyIso = hy * 0.75;
    const rw = hr * 1.46;
    const seed = hx * 37.1 + hy * 91.7 + idx * 7.3;
    const ang0 = detRand(seed + 0.2) * Math.PI;
    stampEllipse(
      hx,
      cyIso,
      rw * (0.88 + 0.20 * detRand(seed + 1.1)),
      rw * (0.74 + 0.22 * detRand(seed + 2.2)),
      ang0,
      0.20,
    );
    const aBase = detRand(seed + 3.3) * 6.28318;
    const gaps = [0, 1.86 + (detRand(seed + 4.5) - 0.5) * 0.55, 3.98 + (detRand(seed + 5.9) - 0.5) * 0.55];
    const reaches = [0.52, 0.40, 0.26];
    for (let k = 0; k < 3; k++) {
      const a = aBase + gaps[k];
      const off = rw * (reaches[k] + 0.16 * detRand(seed + k * 6.7));
      const rx = rw * (0.56 + 0.22 * detRand(seed + k * 8.1));
      const ry = rw * (0.48 + 0.20 * detRand(seed + k * 9.4));
      stampEllipse(hx + Math.cos(a) * off, cyIso + Math.sin(a) * off, rx, ry, a + 0.35, 0.14);
    }
  }

  // 2. Bridge nearby pins into shared Civ-V valleys/corridors
  for (let i = 0; i < holes.length; i++) {
    const [ax, ay, ar] = holes[i];
    for (let j = i + 1; j < holes.length; j++) {
      const [bx, by, br] = holes[j];
      const dist = Math.hypot(bx - ax, (by - ay) * 0.75);
      if (dist < 0.29) {
        const rad = Math.min(ar, br) * 1.16 * (1 - 0.20 * (dist / 0.29));
        stampCapsule(ax, ay * 0.75, bx, by * 0.75, rad);
      }
    }
  }

  // 3. Carve clear corridor along traveled route segments
  for (let i = 1; i < route.length; i++) {
    stampCapsule(route[i - 1][0], route[i - 1][1] * 0.75, route[i][0], route[i][1] * 0.75, 0.112);
  }

  const res = { data: f, w, h, holes };
  flatMaskCacheKey = key;
  flatMaskCacheVal = res;
  return res;
}

// Reusable singleton offscreen WebGL baker: compiles FLAT_FOG_FS ONCE per session, copies to standard 2D <canvas class="og-fog">!
let sharedFogBaker = null;
function getSharedFogBaker() {
  if (sharedFogBaker !== null) return sharedFogBaker;
  try {
    const glCanvas = document.createElement('canvas');
    const gl = glCanvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true })
      || glCanvas.getContext('experimental-webgl', { alpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) { sharedFogBaker = false; return false; }
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VS_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FLAT_FOG_FS);
    if (!vs || !fs) { sharedFogBaker = false; return false; }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); sharedFogBaker = false; return false; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const fogTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fogTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(prog, 'uFog'), 0);

    const locSize = gl.getUniformLocation(prog, 'uSize');
    const locPerf = gl.getUniformLocation(prog, 'uPerf');
    sharedFogBaker = {
      bake(targetCanvas, mask, perf) {
        if (gl.isContextLost?.()) { sharedFogBaker = null; return false; }
        const W = perf ? 480 : 880, H = perf ? 360 : 660;
        if (glCanvas.width !== W || glCanvas.height !== H) { glCanvas.width = W; glCanvas.height = H; }
        gl.useProgram(prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, fogTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, mask.w, mask.h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mask.data);
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(locSize, W, H);
        gl.uniform1f(locPerf, perf ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        const ctx2d = targetCanvas.getContext('2d');
        if (!ctx2d) return false;
        targetCanvas.width = W;
        targetCanvas.height = H;
        ctx2d.clearRect(0, 0, W, H);
        ctx2d.drawImage(glCanvas, 0, 0);
        return true;
      },
    };
    return sharedFogBaker;
  } catch {
    sharedFogBaker = false;
    return false;
  }
}

/** Mounts semi-transparent Civ V / Tribal cloud & mist Fog-of-War onto <canvas class="og-fog"> (0% idle GPU, <2ms cached bake). */
export function mountFlatFog(canvas, input, opts = {}) {
  if (!canvas || !input) return null;
  const perf = !!opts.perf;
  const mask = buildFlatMask(input, perf ? 160 : 280, perf ? 120 : 210);
  for (let i = 0; i < 2; i++) {                               // twice: a baker whose graphics context was lost makes room for a new one
    const baker = getSharedFogBaker();
    if (baker && baker.bake(canvas, mask, perf)) return { stop() {} };
  }

  // Clean semi-transparent daylight mist Canvas 2D fallback (if WebGL is disabled in browser)
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const W = perf ? 480 : 720, H = perf ? 360 : 540;
  canvas.width = W; canvas.height = H;
  ctx.fillStyle = 'rgba(214, 224, 236, 0.64)';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'destination-out';
  for (const [hx, hy, hr] of mask.holes) {
    const cx = hx * W, cy = hy * H, r = hr * 1.38 * W;
    const g = ctx.createRadialGradient(cx, cy, r * 0.22, cx, cy, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  return { stop() {} };
}
