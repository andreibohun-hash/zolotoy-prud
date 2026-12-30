/* Монеты на экране: форма и рельеф сортов, места в завале, полёт, башня. Одна монета ядра — один инстанс (место + поворот + тень). */
import * as THREE from 'three';
import { CFG as C, TYPES } from './cfg.js';
import { PILE, LOOSE, SUCK, TOWER, DEP, DONE, HID, jit, JA, JB, towerSlot } from './core.js';

/* ── формы ── */
const outline = [                                              // контур сорта: угол → радиус
  () => C.R, a => C.R * (1 - .055 * (1 - Math.abs(Math.cos(a * 6)))), () => C.R,
  a => C.R * 1.02 * Math.cos(Math.PI / 8) / Math.cos(((a + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8),
  a => C.R * 1.04 * Math.cos(Math.PI / 6) / Math.cos(((a + Math.PI / 6 + Math.PI * 2) % (Math.PI / 3)) - Math.PI / 6),
];
const SEG = [[36, 14, 20], [48, 24, 24], [36, 14, 20], [16, 8, 8], [12, 6, 6]];   // [вплотную к объективу, дальние, игровая дистанция]
function coinGeo(k, lod) {
  const n = SEG[k][lod], hole = k === 2 ? .3 * C.R : 0, pos = [], nor = [], uv = [], ix = [], gem = k > 2, T = C.T * (gem ? 1.5 : 1), H = T / 2, bev = gem ? .2 : .07, sm = !gem;
  const pt = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r], add = (p, m) => { pos.push(...p); nor.push(...m); uv.push(.5 + p[0] / C.R * .49, .5 - p[2] / C.R * .49); return pos.length / 3 - 1; };
  const ang = i => i / n * Math.PI * 2 + (k === 3 ? Math.PI / 8 : k === 4 ? Math.PI / 6 : .0001), out = i => outline[k](ang(i));
  const strip = (A, B) => { for (let i = 0; i < n; i++) { const a = A[i], b = A[i + 1], c = B[i], d = B[i + 1]; ix.push(a, c, b, b, c, d); } };
  const ringv = (f, y, m) => { const r = []; for (let i = 0; i <= n; i++) r.push(add(pt(ang(i), out(i) * f, y), m(ang(i)))); return r; };
  const up = () => [0, 1, 0], dn = () => [0, -1, 0], sl = (y) => a => { const c = gem ? .75 : .7, s = Math.sqrt(1 - c * c); return [Math.cos(a) * c, y * s, Math.sin(a) * c]; }, sd = a => [Math.cos(a), 0, Math.sin(a)];
  for (const s of lod === 1 ? [1] : [1, -1]) {                       // дальним монетам низ не нужен
    const N = s > 0 ? up : dn, rim = ringv(1 - bev, H * s, N);
    if (hole && lod !== 1) { const sq = []; for (let i = 0; i <= n; i++) { const a = ang(i), r = hole / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); sq.push(add(pt(a, r, H * s), N(a))); } s > 0 ? strip(rim, sq) : strip(sq, rim); }
    else { const c = add([0, H * s, 0], N(0)); for (let i = 0; i < n; i++) s > 0 ? ix.push(c, rim[i + 1], rim[i]) : ix.push(c, rim[i], rim[i + 1]); }
    const b0 = ringv(1 - bev, H * s, sl(s)), b1 = ringv(1, H * s * (gem ? .25 : .55), sl(s)); s > 0 ? strip(b1, b0) : strip(b0, b1);
  }
  const e1 = ringv(1, H * (gem ? .25 : .55), sd), e0 = ringv(1, -H * (gem ? .25 : .55), sd); strip(e0, e1);
  if (hole && lod !== 1) { const q = [[1, 0], [0, 1], [-1, 0], [0, -1]]; for (const [x, z] of q) { const m = [-x, 0, -z], h = hole, p = [[x * h - z * h, H, z * h + x * h], [x * h + z * h, H, z * h - x * h], [x * h + z * h, -H, z * h - x * h], [x * h - z * h, -H, z * h + x * h]].map(v => add(v, m)); ix.push(p[0], p[1], p[2], p[0], p[2], p[3]); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}

/* ── материалы: металл с рельефом; нужный магниту сорт дрожит и светится, волна по завалу при смене сорта ── */
export const LOOK = [
  { color: '#ffbe3c', metalness: 1, roughness: .27, glow: '#ffb020', env: 1.2 }, { color: '#e6edf8', metalness: 1, roughness: .25, glow: '#cfe2ff', env: 1.0 }, { color: '#e87a50', metalness: 1, roughness: .36, glow: '#ff7440', env: .95 },
  { color: '#0aa65a', metalness: .15, roughness: .1, glow: '#28ffa0', env: 1.6 }, { color: '#e0103c', metalness: .15, roughness: .1, glow: '#ff4a78', env: 1.6 },
];
export const COIN_COLORS = LOOK.map(l => new THREE.Color(l.color));
export const GLOWS = LOOK.map(l => new THREE.Color(l.glow));

export async function loadCoins(R, base = 'assets/coins/') {
  const tl = new THREE.TextureLoader(), U = { uT: { value: 0 }, uMag: { value: new THREE.Vector4(0, 0, 1, 0) }, uPulse: { value: new THREE.Vector4(0, 0, -10, 0) } };
  const tex = async (f, srgb) => { try { const t = await tl.loadAsync(base + f); t.anisotropy = 4; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; } catch { return null; } };
  const maps = await Promise.all(TYPES.map(t => Promise.all([tex(t.key + '-n.webp'), tex(t.key + '-c.webp', true)])));
  const mats = LOOK.map((l, k) => {
    const [nm, cm] = maps[k], m = new THREE.MeshStandardMaterial({ color: l.color, metalness: l.metalness, roughness: l.roughness, envMapIntensity: l.env, normalMap: nm, map: cm, emissive: k > 2 ? new THREE.Color(l.color).multiplyScalar(.16) : '#000' });
    if (nm) m.normalScale.set(1, 1); m.userData = { act: { value: 0 }, glow: { value: GLOWS[k] } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, { uAct: m.userData.act, uGlow: m.userData.glow });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iPos, iRot; uniform float uT, uAct; uniform vec4 uMag, uPulse; varying float vShade, vGlow; vec3 qr(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = qr(iRot, normal);')
        .replace('#include <begin_vertex>', `vec3 transformed = qr(iRot, position) + iPos.xyz; vShade = iPos.w; float hg = step(1.5, vShade), gg = hg * (vShade - 2.); vShade = mix(vShade, 1., hg);   // тень > 2 — монета подсвечена на (тень − 2)
          float hs = fract(sin(dot(iRot.xy, vec2(41.3, 17.7))) * 91.7), dm = distance(iPos.xz, uMag.xy), dp = distance(iPos.xz, uPulse.xy);
          float mk = uAct * uMag.w * smoothstep(uMag.z, uMag.z * .35, dm) * step(vShade, 1.01), wv = uAct * uPulse.w * exp(-pow((dp - uPulse.z) * 1.6, 2.));
          transformed.y += mk * (.02 + .022 * sin(uT * 46. + hs * 40.)) + wv * .12; vGlow = mk * (.55 + .45 * sin(uT * 9. + hs * 6.)) * .26 + wv * .9 + gg;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying float vShade, vGlow; uniform vec3 uGlow;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= min(vShade, 1.);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uGlow * vGlow;')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n float occ = min(vShade, 1.); reflectedLight.indirectSpecular *= occ * occ; reflectedLight.directSpecular *= occ;');
    };
    m.customProgramCacheKey = () => 'coin'; return m;
  });
  return { mats, U, geo: TYPES.map((t, k) => [0, 1, 2].map(l => coinGeo(k, l))) };
}

/* Окружение именно для монет: они лежат лицом вверх, камера всегда с юга под 42° — значит, отражают северный свод. Там тёплый градиент с окном,
   вокруг янтарный полусвет, чёрного нет нигде: золото не проваливается и не выгорает в неон. tint — цвет настроения уровня. */
export function coinEnv(R, tint = ['#ffe7b8', '#ffb765', '#5a3013'], k = 1) {
  const W = 256, H = 128, d = new Float32Array(W * H * 4), key = new THREE.Color(tint[0]), mid = new THREE.Color(tint[1]), low = new THREE.Color(tint[2]), ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (j + .5) / H * Math.PI, ph = (i + .5) / W * 2 * Math.PI, y = Math.cos(th), sn = Math.sin(th), x = -Math.cos(ph) * sn, z = Math.sin(ph) * sn, el = Math.asin(y) * 57.3, az = Math.atan2(x, -z) * 57.3;
    const amb = .5 + .4 * ss(-30, 60, el) + .42 * ss(130, 10, Math.abs(az)) * ss(-5, 40, el);
    const win = ss(46, 34, Math.abs(az - 6)) * ss(22, 32, el) * ss(74, 60, el), bars = .72 + .28 * ss(-.2, .3, Math.sin(az * .42)) * ss(-.3, .3, Math.sin(el * .5)), top = ss(66, 86, el), side = ss(18, 6, Math.abs(Math.abs(az) - 98)) * ss(5, 18, el) * ss(62, 46, el), back = ss(150, 172, Math.abs(az)) * ss(28, 45, el) * ss(80, 60, el);
    const a = amb * k, w = (win * bars * 1.7 + side * 1.4 + back * 1.1) * k, t = top * .85 * k, o = (j * W + i) * 4;
    const m = ss(-25, 35, el); for (let c = 0; c < 3; c++) { const q = c ? c === 1 ? 'g' : 'b' : 'r'; d[o + c] = (low[q] * 1.5 * (1 - m) + mid[q] * m) * a + key[q] * (w + t); } d[o + 3] = 1;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.flipY = false; t.needsUpdate = true;
  const p = new THREE.PMREMGenerator(R), r = p.fromEquirectangular(t); p.dispose(); t.dispose(); return r;
}
export const MOODS = { day: [['#fff3d8', '#ffdcae', '#7a5228'], 1.05], sunset: [['#ffeccb', '#ffd3a0', '#7a4c28'], 1.05], night: [['#e6edff', '#d9c4a8', '#4a4460'], .98], ruby: [['#ffeae0', '#ffcdb2', '#6a3a34'], 1.02] };

const SHADE = [1, .95, .84, .7, .56, .44, .36];
export function createCoins(stage, kit) {
  const { scene } = stage, group = new THREE.Group(); scene.add(group); const { mats, U, geo } = kit;
  const MAX = [[1500, 3600, 3000], [1100, 2400, 1800], [1100, 2400, 1800], [900, 2000, 1500], [900, 2000, 1500]];
  const layers = TYPES.map((t, k) => geo[k].map((g, l) => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX[k][l] * 8), 8, 1); b.setUsage(THREE.DynamicDrawUsage); const q = g.clone(); q.instanceCount = 0; q.setAttribute('iPos', new THREE.InterleavedBufferAttribute(b, 4, 0)); q.setAttribute('iRot', new THREE.InterleavedBufferAttribute(b, 4, 4)); const m = new THREE.Mesh(q, mats[k]); m.frustumCulled = false; m.receiveShadow = true; group.add(m); return { m, b, a: b.array, n: 0, max: MAX[k][l], g: q }; }));

  /* Подложка завала: гладкая поверхность чуть ниже верхних монет — закрывает щели, отбрасывает и ловит тень */
  const FX = C.NX * 2 + 1, FZ = C.NZ * 2 + 1, fg = new THREE.PlaneGeometry(1, 1, FX - 1, FZ - 1), fp = fg.attributes.position, fc = new THREE.Float32BufferAttribute(new Float32Array(FX * FZ * 3), 3); fg.setAttribute('color', fc);
  for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) { const q = j * FX + i; fp.setXYZ(q, C.X0 + i * C.CELL / 2, -.2, C.Z0 + j * C.CELL / 2); fg.attributes.uv.setXY(q, i * C.CELL / 2 / 1.9, j * C.CELL / 2 / 1.9); }
  const fill = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .6, roughness: .5, envMapIntensity: 1.1, side: THREE.DoubleSide })); fill.frustumCulled = false; fill.castShadow = fill.receiveShadow = true; group.add(fill);

  /* Рисунок подложки: россыпь монет сверху, бесшовная плитка 1,9 м; цвет даёт состав клетки */
  function bakePile() {
    const T = 1.9, sc = new THREE.Scene(), n = 190, b = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 9 * 8), 8, 1), g = geo[0][0].clone(), r = i => JB[(i * 131) & 4095]; let q = 0;
    for (let i = 0; i < n; i++) { const x = r(i) * T, z = r(i + 700) * T, y = i / n * .3, a = JA[(i * 7) & 4095], t = .16 + r(i + 90) * .3, d = JA[(i * 11) & 4095]; for (const ox of [-T, 0, T]) for (const oz of [-T, 0, T]) { if (x + ox < -.3 || x + ox > T + .3 || z + oz < -.3 || z + oz > T + .3) continue; const o = q++ * 8; b.array.set([x + ox, y, z + oz, .35 + .65 * i / n, Math.cos(d) * Math.sin(t / 2), Math.sin(a / 2) * .9, Math.sin(d) * Math.sin(t / 2), Math.cos(a / 2)], o); const l = Math.hypot(b.array[o + 4], b.array[o + 5], b.array[o + 6], b.array[o + 7]); for (let k = 4; k < 8; k++) b.array[o + k] /= l; } }
    g.instanceCount = q; g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iRot', new THREE.InterleavedBufferAttribute(b, 4, 4)); const m = mats[0].clone(); m.onBeforeCompile = mats[0].onBeforeCompile; m.customProgramCacheKey = mats[0].customProgramCacheKey; m.userData = { act: { value: 0 }, glow: { value: GLOWS[0] } }; m.color.set('#ffffff'); m.envMap = O.env; m.map = mats[0].map; const o = new THREE.Mesh(g, m); o.frustumCulled = false; sc.add(o); sc.background = new THREE.Color('#4a4038');
    const cm = new THREE.OrthographicCamera(-T / 2, T / 2, T / 2, -T / 2, .1, 10); cm.position.set(T / 2, 5, T / 2); cm.rotation.x = -Math.PI / 2; const t = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, type: stage.half }); stage.R.setRenderTarget(t); stage.R.render(sc, cm); stage.R.setRenderTarget(null); m.dispose(); return t.texture;
  }
  const lastF = new Uint32Array(C.NX * C.NZ); let frameN = 2;
  let S = null, N = 0, tq, q, tp, sh, vis, hp, ha, tl, near2 = 60; const col = COIN_COLORS.map(c => c.clone());
  const O = { group, layers, fill, near: 1, colors: col, mount: null, pool: false };
  O.attach = core => { lastF.fill(0); S = core; N = S.N; q = new Float32Array(N * 4); tq = new Float32Array(N * 4); tp = new Float32Array(N * 3); sh = new Float32Array(N); vis = new Uint8Array(N); hp = new Float32Array(N); ha = new Float32Array(N); tl = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const a = JA[(i * 7) & 4095], b = JB[(i * 3) & 4095]; q[i * 4] = Math.sin(a) * .5 * b; q[i * 4 + 1] = Math.cos(a) * .5; q[i * 4 + 2] = .2; q[i * 4 + 3] = .8; norm(q, i * 4); } S.fresh.fill(1); };
  function norm(a, o) { const l = 1 / Math.hypot(a[o], a[o + 1], a[o + 2], a[o + 3]); a[o] *= l; a[o + 1] *= l; a[o + 2] *= l; a[o + 3] *= l; }
  /* Поворот «лежит по склону, чуть вкривь»: ось Y → нормаль, рысканье из таблицы */
  const RA = { x: 0, y: 0, z: 0, q: 0 }, V = new THREE.Vector3(), M = new THREE.Matrix4(), CC = new THREE.Color();
  function restRot(id, j, gx, gz, tilt) {
    const a = JA[j], b = JA[(j + 77) & 4095]; let nx = -gx * .85 + Math.cos(b) * tilt, nz = -gz * .85 + Math.sin(b) * tilt, l = 1 / Math.hypot(nx, 1, nz), ny = l; nx *= l; nz *= l;
    const w = Math.sqrt((1 + ny) / 2), k = .5 / w, ax = nz * k, az = -nx * k, c = Math.cos(a / 2), s = Math.sin(a / 2), o = id * 4;   // q = наклон × рысканье
    tq[o] = ax * c - az * s; tq[o + 1] = w * s; tq[o + 2] = az * c + ax * s; tq[o + 3] = w * c;
  }
  function refresh(c) {
    const n = S.n[c], base = c * C.MAXH, lo = Math.max(0, n - C.SHOW); S.fresh[c] = 0;
    for (let l = lo; l < n; l++) {
      const id = S.stack[base + l]; S.restAt(c, l, RA); const o = id * 3; tp[o] = RA.x; tp[o + 1] = RA.y; tp[o + 2] = RA.z; const g = S.height(RA.x, RA.z, true), f = Math.min(1, Math.max(0, (n - 1.5) / 5)); restRot(id, RA.q, g.gx, g.gz, f * (.1 + JB[RA.q] * .36));
      if (!vis[id]) { S.px[id] = RA.x; S.pz[id] = RA.z; S.py[id] = RA.y - .05; q.copyWithin(id * 4, 0, 0); for (let k = 0; k < 4; k++) q[id * 4 + k] = tq[id * 4 + k]; sh[id] = .3; vis[id] = 1; }
      if (vis[id] !== 2) vis[id] = 2;                                      // 2 — догоняет своё место
    }
    if (lo > 0) { const id = S.stack[base + lo - 1]; vis[id] = 0; }
  }
  const spin = (id, dt, k) => { const o = id * 4, j = (id * 29) & 4095, a = JA[j], w = (6 + JB[j] * 9) * k * dt * .5, x = Math.cos(a) * w, z = Math.sin(a) * w, y = w * .3, qx = q[o], qy = q[o + 1], qz = q[o + 2], qw = q[o + 3]; q[o] = qx + x * qw + y * qz - z * qy; q[o + 1] = qy + y * qw + z * qx - x * qz; q[o + 2] = qz + z * qw + x * qy - y * qx; q[o + 3] = qw - x * qx - y * qy - z * qz; norm(q, o); };
  function put(id, x, y, z, s, far) { const L = layers[S.type[id]][far]; if (L.n >= L.max) return; const a = L.a, o = L.n++ * 8, p = id * 4; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = s; a[o + 4] = q[p]; a[o + 5] = q[p + 1]; a[o + 6] = q[p + 2]; a[o + 7] = q[p + 3]; }

  const SL = { x: 0, y: 0, z: 0 }, MP = new THREE.Vector3();
  O.update = (dt, cam) => {
    frameN++;
    for (const p of layers) for (const l of p) l.n = 0; if (!S) return; const kp = 1 - Math.exp(-dt * 15), kq = 1 - Math.exp(-dt * 13), ks = 1 - Math.exp(-dt * 9);
    cam.updateMatrixWorld(); M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const e = M.elements, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, near = O.near * near2; let fillDirty = false;
    for (let j = 0; j < C.NZ; j++) for (let i = 0; i < C.NX; i++) {
      const c = j * C.NX + i; if (S.fresh[c]) fillDirty = true; const n = S.n[c]; if (!n) { S.fresh[c] = 0; continue; }
      const x = C.X0 + (i + .5) * C.CELL, z = C.Z0 + (j + .5) * C.CELL, y = S.hv[c], w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w < .05) continue; const X = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w, Y = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w, m = 1 + 1 / w; if (X < -m || X > m || Y < -m - .1 || Y > m) continue;
      if (S.fresh[c]) refresh(c); const snap = frameN - lastF[c] > 1; lastF[c] = frameN;   // клетки не было в кадре — сразу готовый вид, без доводки: иначе на склейках монеты проявляются из темноты
      const dx = x - cx, dy = y - cy, dz = z - cz, dd = dx * dx + dy * dy + dz * dz, far = dd > near * near * .035 ? 1 : dd > 16 ? 2 : 0, o = c * C.MAXH;
      for (let l = Math.max(0, n - (far === 1 && O.near < .8 ? 4 : C.SHOW)); l < n; l++) {
        const id = S.stack[o + l], p = id * 3, t = id * 4, S0 = SHADE[n - 1 - l]; if (S.hop[id]) { ha[id] = S.hop[id]; hp[id] = 0; S.hop[id] = 0; vis[id] = 2; }
        let up = 0; if (snap && vis[id] === 2 && !ha[id]) { S.px[id] = tp[p]; S.py[id] = tp[p + 1]; S.pz[id] = tp[p + 2]; for (let k = 0; k < 4; k++) q[t + k] = tq[t + k]; sh[id] = S0; vis[id] = 1; }
        if (vis[id] === 2) {
          const ddx = tp[p] - S.px[id], ddy = tp[p + 1] - S.py[id], ddz = tp[p + 2] - S.pz[id], ds = S0 - sh[id]; S.px[id] += ddx * kp; S.py[id] += ddy * kp; S.pz[id] += ddz * kp; sh[id] += ds * ks;
          let dot = q[t] * tq[t] + q[t + 1] * tq[t + 1] + q[t + 2] * tq[t + 2] + q[t + 3] * tq[t + 3]; const sg = dot < 0 ? -1 : 1; for (let k = 0; k < 4; k++) q[t + k] += (tq[t + k] * sg - q[t + k]) * kq; norm(q, t);
          if (ha[id]) { hp[id] += dt / .22; if (hp[id] >= 1) ha[id] = 0; else up = 4 * hp[id] * (1 - hp[id]) * ha[id]; }
          if (!ha[id] && Math.abs(ddx) + Math.abs(ddy) + Math.abs(ddz) < .002 && Math.abs(ds) < .01 && Math.abs(dot) > .9998) vis[id] = 1;
        }
        put(id, S.px[id], S.py[id] + up, S.pz[id], sh[id], far);
      }
    }
    const lodB = Math.hypot(S.b.x - cx, S.b.y + 1 - cy, S.b.z - cz) > 5 ? 2 : 0; for (const id of S.airborne) { const s = S.st[id]; vis[id] = 0; spin(id, dt, s === LOOSE ? 1 : 1.5); sh[id] += (1 - sh[id]) * ks; put(id, S.px[id], S.py[id], S.pz[id], s === LOOSE ? sh[id] : 1.02, lodB); }
    // башня: слои по семь, гнётся дугой от рывков; низ сидит на подносе
    const T = S.tower; if (T.length) { const b = S.b, H = Math.max(.5, T.length / C.PER_LAYER * C.T), c = Math.cos(b.dir), s = Math.sin(b.dir); if (O.mount) MP.copy(O.mount); else MP.set(b.x, b.y + b.jump + C.HEAD, b.z); MP.y += S.lean.y; const kt = 1 - Math.exp(-dt * 20);
      for (let i = 0; i < T.length; i++) { const id = T[i], p = id * 3; towerSlot(i, SL); if (vis[id] !== 3) { vis[id] = 3; tl[p] = SL.x; tl[p + 1] = SL.y + .12; tl[p + 2] = SL.z; } tl[p] += (SL.x - tl[p]) * kt; tl[p + 1] += (SL.y - tl[p + 1]) * kt; tl[p + 2] += (SL.z - tl[p + 2]) * kt;
        const h = tl[p + 1], u = h / H, bx = S.lean.x * u * u, bz = S.lean.z * u * u, o = id * 4, a = JA[(id * 7) & 4095] / 2, lx = -S.lean.x * u * .5, lz = -S.lean.z * u * .5; q[o] = lz * .5; q[o + 1] = Math.sin(a); q[o + 2] = -lx * .5; q[o + 3] = Math.cos(a); norm(q, o); sh[id] = 1.02;
        S.px[id] = MP.x + tl[p] * c + tl[p + 2] * s + bx; S.py[id] = MP.y + .03 + h - (bx * bx + bz * bz) * .3; S.pz[id] = MP.z - tl[p] * s + tl[p + 2] * c + bz; put(id, S.px[id], S.py[id], S.pz[id], .74, lodB); } }
    for (const p of layers) for (const l of p) { l.g.instanceCount = l.n; if (l.n) { l.b.clearUpdateRanges(); l.b.addUpdateRange(0, l.n * 8); l.b.needsUpdate = true; } l.m.visible = l.n > 0; }
    if (fillDirty) shapeFill();
  };
  const cr = new Float32Array(C.NX * C.NZ * 3);
  function shapeFill() {
    for (let c = 0; c < C.NX * C.NZ; c++) { const n = S.n[c]; if (!n) { if (S.base[c] > .02) { cr[c * 3] = col[0].r * 1.25; cr[c * 3 + 1] = col[0].g * 1.25; cr[c * 3 + 2] = col[0].b * 1.25; } continue; } let r = 0, g = 0, b = 0, m = 0; for (let l = Math.max(0, n - 4); l < n; l++) { const k = col[S.type[S.stack[c * C.MAXH + l]]]; r += k.r; g += k.g; b += k.b; m++; } cr[c * 3] = r / m * 1.25; cr[c * 3 + 1] = g / m * 1.25; cr[c * 3 + 2] = b / m * 1.25; }
    for (let j = 0; j < FZ; j++) for (let i = 0; i < FX; i++) { const v = j * FX + i, h = S.height(C.X0 + i * C.CELL / 2, C.Z0 + j * C.CELL / 2); fp.array[v * 3 + 1] = h > .16 ? h - .07 : h - .2; const c = Math.min(C.NZ - 1, j >> 1) * C.NX + Math.min(C.NX - 1, i >> 1); fc.array[v * 3] = cr[c * 3]; fc.array[v * 3 + 1] = cr[c * 3 + 1]; fc.array[v * 3 + 2] = cr[c * 3 + 2]; }
    fp.needsUpdate = fc.needsUpdate = true; if ((O.nf = (O.nf || 0) + 1) % 3 === 1) fg.computeVertexNormals();
  }
  O.setMood = name => { const [t, k] = MOODS[name] || MOODS.day; const old = O.envRT; O.envRT = coinEnv(stage.R, t, k); O.env = O.envRT.texture; if (old) old.dispose(); mats.forEach(m => { m.envMap = O.env; m.needsUpdate = true; }); fill.material.envMap = O.env; if (!fill.material.map) { fill.material.map = bakePile(); fill.material.needsUpdate = true; } };
  O.setActive = k => mats.forEach((m, i) => { m.userData.act.value = i === k ? 1 : 0; });
  O.pulse = (x, z) => { U.uPulse.value.set(x, z, 0, 1); };
  O.fxUpdate = (dt, x, z, r, on) => { U.uT.value += dt; const m = U.uMag.value; m.set(x, z, r, m.w + ((on ? 1 : 0) - m.w) * (1 - Math.exp(-dt * 8))); const p = U.uPulse.value; p.z += dt * 11; p.w = Math.max(0, 1 - p.z / 15); };
  O.count = () => layers.reduce((s, p) => s + p[0].n + p[1].n + p[2].n, 0);
  return O;
}
