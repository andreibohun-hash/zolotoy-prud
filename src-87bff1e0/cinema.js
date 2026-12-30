/* Кино: титул у двери, заставки уровней, финал. Один движок — лента планов (камера по ключам, реплики по времени, свет), море монет с настоящими волнами,
   монеты у самого объектива и юбка пруда до стен. Кадр рисует main.js; отсюда — только камера, барон, монеты пруда, свет, звук.
   Время плана t идёт без замедления; замедление — множитель, который update() возвращает: main.js на него умножает dt барона, искр и монет. */
import { CFG as C, TYPES, LEVELS, GOLD, SILVER, COPPER, EMERALD, RUBY } from './cfg.js';
import { GLOWS, COIN_COLORS } from './coins.js';

const SEA = .85, SINK = .62, DEPTH = .55, SEA_N = 7;          // уровень моря (0,55 + 7 монет), посадка пловца
const sat = v => v < 0 ? 0 : v > 1 ? 1 : v, mix = (a, b, k) => a + (b - a) * k, ss = (a, b, v) => { v = sat((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), rn = (a, b) => a + Math.random() * (b - a), PI = Math.PI;

export function createCinema({ THREE, stage, duck, vault, coins, sound, ui, fx, api }) {
  const { cam, scene } = stage, V3 = THREE.Vector3, G0 = { ...stage.grade }, V = new V3(), W = new V3(), DIR = new V3(), WHITE = new THREE.Color('#fff2cf'), GOLDC = new THREE.Color('#ffdf9a');
  const has = n => duck.clips && duck.clips.includes(n), stub = !duck.clips || !duck.clips.length;
  let run = null, pool = null, core = null, acc = 0, led = 0, clock = 0, quake = 0, atDoor = false, skipT = -1, tank = null, hatFly = null, hidden = null;

  /* ══ море: волны поверх ровного уровня. Клетка поднимается целым столбиком, поэтому волна — настоящие монеты ══ */
  const NC = C.NX * C.NZ, CX = new Float32Array(NC), CZ = new Float32Array(NC), EDGE = new Float32Array(NC), rings = [];
  for (let c = 0; c < NC; c++) { const x = CX[c] = C.X0 + (c % C.NX + .5) * C.CELL, z = CZ[c] = C.Z0 + ((c / C.NX | 0) + .5) * C.CELL; EDGE[c] = Math.min(ss(6, 4.6, Math.abs(x)), ss(8, 6.6, Math.abs(z))); }
  const sea = { level: DEPTH, swell: 1, shiver: 0, tilt: null };
  const ripple = (x, z, A, v = 3.2, w = .55, d = 1.5) => { rings.push({ x, z, A, v, w, d, t: 0 }); if (rings.length > 5) rings.shift(); };
  function waves(dt) {
    clock += dt; const s = sea.swell, q = sea.shiver, b = pool.base; for (let i = rings.length - 1; i >= 0; i--) { rings[i].t += dt; if (rings[i].t > rings[i].d) rings.splice(i, 1); }
    for (let c = 0; c < NC; c++) {
      const x = CX[c], z = CZ[c]; let h = s * (.05 * Math.sin(x * .85 + clock * 1.25 + Math.sin(z * .5)) + .045 * Math.sin(z * .75 - clock * 1.05 + x * .22));
      if (q) h += q * .05 * Math.sin(c * 12.9 + clock * 41);
      for (const r of rings) { const D = Math.hypot(x - r.x, z - r.z), u = (D - r.v * r.t) / r.w; if (u > -3 && u < 3) h += r.A * Math.exp(-u * u) * (1 - r.t / r.d) * Math.min(1, 1.4 / (.5 + D * .5)); }
      if (sea.tilt) h += sea.tilt(x, z);
      b[c] = sea.level + h * EDGE[c];
    }
  }
  const seaAt = (x, z) => pool ? pool.height(x, z) : 0;
  /* монеты в воздухе между шагами ядра едут по своей скорости: в замедлении нет рывков */
  const lead = k => { if (!pool || !k) return; for (const id of pool.airborne) { pool.px[id] += pool.vx[id] * k; pool.py[id] += pool.vy[id] * k; pool.pz[id] += pool.vz[id] * k; } };
  function stepPool(dt) { if (!pool) return; lead(-led); led = 0; acc = Math.min(acc + dt, api.DT * 5); while (acc >= api.DT) { acc -= api.DT; waves(api.DT); pool.step(); } pool.ev.length = 0; led = acc; lead(led); }

  const newPool = (o = {}) => { pool = api.createPool({ depth: DEPTH, n: SEA_N, spare: [[COPPER, 620], [SILVER, 300], [EMERALD, 110], [RUBY, 110], [GOLD, 460]], ...o }); acc = led = 0; rings.length = 0; Object.assign(sea, { level: DEPTH, swell: 1, shiver: 0, tilt: null }); tank = [[], [], [], [], []]; for (const id of pool.spare) tank[pool.type[id]].push(id); api.show(pool); };
  const spill = (k, x, y, z, vx, vy, vz) => { const id = tank && tank[k].pop(); if (id !== undefined) pool.toss(id, x, y, z, vx, vy, vz); };
  const MIXES = { rich: [COPPER, COPPER, COPPER, SILVER, SILVER, EMERALD, RUBY, COPPER], of: null }, any = () => { const m = MIXES.of || MIXES.rich; return m[Math.random() * m.length | 0]; };
  /* струя из трубы: rate монет в секунду вниз, веером */
  const pourAcc = new Float32Array(8);
  function pour(i, dt, rate, spread = .5, vy = -3.2) { const p = vault.pipes.points[i]; if (!p || !pool) return; pourAcc[i] += dt * rate; while (pourAcc[i] >= 1) { pourAcc[i]--; const a = rn(0, 6.28), r = Math.random() * .22; spill(any(), p.x + Math.cos(a) * r, p.y - rn(0, .4), p.z + Math.sin(a) * r, Math.cos(a) * rn(0, spread * 2), vy * rn(.7, 1.2), Math.sin(a) * rn(0, spread * 2) + rn(0, .8)); } }

  /* ══ свои монеты: у объектива (в осях камеры) и плавающие поверх юбки/слива (в мире). Та же форма и металл, что в завале ══ */
  function swarm(k, lod, max) {
    const src = coins.layers[k][lod].g, g = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, src.attributes[n]); g.setIndex(src.index);
    const b = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 8), 8, 1); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iRot', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = 0;
    const m = new THREE.Mesh(g, coins.layers[k][lod].m.material); m.frustumCulled = false; m.receiveShadow = false; m.visible = false; scene.add(m); return { m, g, b, a: b.array, n: 0, max };
  }
  const near = TYPES.map((t, k) => swarm(k, 0, 120)), flies = [], Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), AX = new V3();
  for (let i = 0; i < 260; i++) flies.push({ on: false, k: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, t: 0, d: 1, q: new THREE.Quaternion(), ax: new V3(), w: 0 }); let fh = 0;
  const fly = (k, x, y, z, vx, vy, vz, g, d) => { const p = flies[fh]; fh = (fh + 1) % flies.length; p.on = true; p.k = k; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.g = g; p.t = 0; p.d = d; p.q.set(rn(-1, 1), rn(-1, 1), rn(-1, 1), rn(-1, 1)).normalize(); p.ax.set(rn(-1, 1), rn(-1, 1), rn(-1, 1)).normalize(); p.w = rn(3, 11); };
  /* монеты летят в объектив из точки мира */
  function atLens(x, y, z, n, k = () => GOLD, T0 = .35, T1 = .8, g = 5) { cam.updateMatrixWorld(); V.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const h = Math.tan(cam.fov * PI / 360); for (let i = 0; i < n; i++) { const T = rn(T0, T1), zz = -rn(.35, 1.1), w = h * -zz, ex = rn(-1, 1) * w * .75, ey = rn(-1.1, 1.1) * w, sx = V.x + rn(-.5, .5), sy = V.y + rn(-.1, .3), sz = V.z + rn(-.3, .3); fly(k(), sx, sy, sz, (ex - sx) / T, (ey - sy + .5 * g * T * T) / T, (zz - sz) / T, g, T + .5); } }
  /* стена монет: проходит кадр сверху вниз и на миг закрывает его целиком — в этот миг меняется сцена */
  function wall(n, T, k) { const h = Math.tan(cam.fov * PI / 360); for (let i = 0; i < n; i++) { const z = -rn(.55, 1.35), H = h * -z, v = 2 * H * 1.25 / T * rn(.92, 1.08); fly(k(), rn(-1, 1) * H * cam.aspect * 1.35, H * (1.15 + rn(0, 1.75)), z, rn(-.2, .2), -v, 0, 1.5, T * 2.6); } }
  /* Фонтан из клюва: монетки вдвое мельче, в мире; настоящего размера у клюва слипаются в ком */
  const mini = swarm(GOLD, 0, 150); { const p = mini.g.attributes.position.clone(); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * .42, p.getY(i) * .55, p.getZ(i) * .42); mini.g.setAttribute('position', p); }
  const drops = []; for (let i = 0; i < 150; i++) drops.push({ on: false, p: new V3(), v: new V3(), q: new THREE.Quaternion(), ax: new V3(), w: 0, t: 0 }); let dh = 0;
  const drip = (x, y, z, vx, vy, vz) => { const d = drops[dh]; dh = (dh + 1) % drops.length; d.on = true; d.t = 0; d.p.set(x, y, z); d.v.set(vx, vy, vz); d.q.set(rn(-1, 1), rn(-1, 1), rn(-1, 1), rn(-1, 1)).normalize(); d.ax.set(rn(-1, 1), rn(-1, 1), rn(-1, 1)).normalize(); d.w = rn(5, 15); };
  function drawMini(dt) { mini.n = 0; for (const d of drops) { if (!d.on) continue; d.t += dt; d.v.y -= 8.5 * dt; d.p.addScaledVector(d.v, dt); if (d.t > 3 || d.v.y < 0 && d.p.y < seaAt(d.p.x, d.p.z)) { d.on = false; continue; } d.q.premultiply(Q2.setFromAxisAngle(d.ax, d.w * dt)); const o = mini.n++ * 8, a = mini.a; a[o] = d.p.x; a[o + 1] = d.p.y; a[o + 2] = d.p.z; a[o + 3] = 1.02; d.q.toArray(a, o + 4); } flush(mini); }
  function drawNear(dt) {
    for (const s of near) s.n = 0; let any = false; const e = cam.matrixWorld; Q.setFromRotationMatrix(e);
    for (const p of flies) { if (!p.on) continue; p.t += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.t > p.d || p.z > -.17) { p.on = false; continue; } p.q.premultiply(Q2.setFromAxisAngle(p.ax, p.w * dt)); const s = near[p.k]; if (s.n >= s.max) continue; V.set(p.x, p.y, p.z).applyMatrix4(e); const o = s.n++ * 8, a = s.a; a[o] = V.x; a[o + 1] = V.y; a[o + 2] = V.z; a[o + 3] = 1.02; Q2.copy(Q).multiply(p.q).toArray(a, o + 4); }
    for (const s of near) flush(s); drawMini(dt);
  }
  function flush(s) { s.g.instanceCount = s.n; s.m.visible = s.n > 0; if (s.n) { s.b.clearUpdateRanges(); s.b.addUpdateRange(0, s.n * 8); s.b.needsUpdate = true; } }

  /* Юбка: золото от края поля до стен. Полоса с рисунком завала и живые монеты сверху */
  const skirt = new THREE.Group(); skirt.visible = false; scene.add(skirt); let skirtMat = null; const SW = 760, SX = new Float32Array(SW * 3), drift = swarm(GOLD, 1, 1500), skirtS = swarm(GOLD, 1, SW);
  { const c0 = COIN_COLORS[GOLD]; for (const [x0, x1, z0, z1] of [[-7.7, 7.7, -10.2, -7.9], [-7.7, 7.7, 7.9, 10.2], [-7.7, -5.9, -7.9, 7.9], [5.9, 7.7, -7.9, 7.9]]) { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2); const p = g.attributes.position, u = g.attributes.uv, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { u.setXY(i, (p.getX(i) - C.X0) / 1.9, (p.getZ(i) - C.Z0) / 1.9); c.set([c0.r * 1.25, c0.g * 1.25, c0.b * 1.25], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(g, coins.fill.material); m.receiveShadow = true; skirt.add(m); }
    skirtMat = coins.fill.material; for (let i = 0; i < SW; i++) { let x, z; do { x = rn(-7.6, 7.6); z = rn(-10, 10); } while (Math.abs(x) < 5.85 && Math.abs(z) < 7.85); SX[i * 3] = x; SX[i * 3 + 1] = z; SX[i * 3 + 2] = rn(-.04, .03); const a = rn(0, 6.28), t = rn(.03, .28), d = rn(0, 6.28); Q.setFromAxisAngle(V.set(Math.cos(d), 0, Math.sin(d)), t).multiply(Q2.setFromAxisAngle(W.set(0, 1, 0), a)); const o = i * 8; skirtS.a[o] = x; skirtS.a[o + 2] = z; skirtS.a[o + 3] = rn(.7, 1); Q.toArray(skirtS.a, o + 4); } }
  let skirtY = -9;
  function setSkirt(y) { skirt.visible = y > -.05; skirtS.m.visible = skirt.visible; if (Math.abs(y - skirtY) < .0004 || !skirt.visible) { skirtY = y; return; } skirtY = y; skirt.position.y = y - .07; for (let i = 0; i < SW; i++) skirtS.a[i * 8 + 1] = y + SX[i * 3 + 2]; skirtS.n = SW; flush(skirtS); }

  /* ══ камера: ключи [t, глаз xyz, цель xyz, fov, крен]. Кривая Эрмита по неровным отсечкам — скорость не рвётся внутри плана ══ */
  const KV = new Float32Array(8);
  function curve(keys, t, still, soft) {
    const n = keys.length; let i = 0; while (i < n - 2 && t > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1] || a, h = b[0] - a[0] || 1, u = sat((t - a[0]) / h), u2 = u * u, u3 = u2 * u, p = keys[i - 1], q = keys[i + 2];
    for (let k = 0; k < 8; k++) { const va = a[k + 1] ?? (k === 6 ? 50 : 0), vb = b[k + 1] ?? (k === 6 ? 50 : 0), s = (vb - va) / h; let ma, mb; ma = p ? (vb - (p[k + 1] ?? va)) / (b[0] - p[0]) : soft ? 0 : s; mb = q ? ((q[k + 1] ?? vb) - va) / (q[0] - a[0]) : still ? 0 : s; KV[k] = (2 * u3 - 3 * u2 + 1) * va + (u3 - 2 * u2 + u) * h * ma + (-2 * u3 + 3 * u2) * vb + (u3 - u2) * h * mb; }
    return KV;
  }
  const PL = new V3(), CP = new V3();
  function shoot(S, t, real) {
    const k = curve(S.keys, t, S.still, S.soft), o = S.rel ? S.rel(t) : null, br = S.breath ?? 1, e = S.still ? 1 - ss(S.t1 - .9, S.t1 - .1, t) : 1, T = run.t, b = br * e * (S.soft ? ss(S.t0, S.t0 + 1.2, t) : 1);
    CP.set(k[0], k[1], k[2]); PL.set(k[3], k[4], k[5]); if (o) { CP.add(o); PL.add(o); }
    CP.x += b * (.018 * Math.sin(T * 1.13) + .01 * Math.sin(T * 2.31 + 1)); CP.y += b * (.016 * Math.sin(T * 1.37 + 2) + .008 * Math.sin(T * 2.9)); PL.x += b * .02 * Math.sin(T * .91 + 4); PL.y += b * .02 * Math.sin(T * 1.21 + 1);
    quake *= Math.exp(-real * 5.5); if (quake > .002) { const q = quake * e, w = stage.time * 31; CP.x += Math.sin(w * 1.3) * q * .09; CP.y += Math.sin(w * 1.7 + 1) * q * .09; PL.x += Math.sin(w * 1.1 + 2) * q * .07; PL.y += Math.sin(w * 1.5) * q * .07; }
    if (pool && !S.free) CP.y = Math.max(CP.y, seaAt(CP.x, CP.z) + .16);            // объектив не ныряет в золото
    cam.position.copy(CP); cam.up.set(0, 1, 0); cam.lookAt(PL); if (k[7]) cam.rotateZ(k[7]); const lens = k[6] * (k[6] > 60 ? 1 : .88); if (Math.abs(cam.fov - lens) > .001) { cam.fov = lens; cam.updateProjectionMatrix(); }
  }
  const shake = a => { quake = Math.min(1.6, Math.max(quake, a)); };

  /* ══ помощники постановки ══ */
  const put = (x, y, z, r) => { duck.root.position.set(x, y, z); if (r !== undefined) duck.root.rotation.y = r; };
  const act = (n, o) => { if (stub) return; if (has(n)) duck.play(n, o).catch(() => {}); };
  const grade = o => { Object.assign(run.grade, o); };
  /* барон на монетах: посадка пловца и волна вокруг тела */
  const P = { x: 0, z: 0, vx: 0, vz: 0, r: 0, y: 0 };
  function floatOn(dt, plow = 1) { P.x += P.vx * dt; P.z += P.vz * dt; const h = seaAt(P.x, P.z); P.y = damp(P.y, h - SINK + (P.up || 0), 7, dt); put(P.x, P.y, P.z, P.r); if (plow && pool) pool.plow(dt, P.x, P.z, P.vx, P.vz, P.y + (P.up ? .02 : .28), plow); }
  const place = (x, z, r, vx = 0, vz = 0) => { Object.assign(P, { x, z, r, vx, vz, up: 0 }); P.y = seaAt(x, z) - SINK; put(x, P.y, z, r); };
  /* искры на монетах рядом с точкой взгляда */
  let tw = 0; function twinkle(dt, S) { const src = pool || core; if (!src) return; tw += dt * (S.twinkle ?? 16); cam.getWorldDirection(DIR); while (tw > 1) { tw--; const d = rn(1.2, 9), a = rn(-.33, .33), x = cam.position.x + (DIR.x * Math.cos(a) - DIR.z * Math.sin(a)) * d, z = cam.position.z + (DIR.z * Math.cos(a) + DIR.x * Math.sin(a)) * d; if (Math.abs(x) > 5.9 || Math.abs(z) > 7.9) continue; const c = src.cellAt(x, z), n = src.n[c]; if (!n) continue; const id = src.stack[c * C.MAXH + n - 1]; fx.glint(src.px[id], src.py[id] + .05, src.pz[id], GLOWS[src.type[id]], rn(.16, .34) * Math.min(1.6, .5 + d * .16)); } }
  /* цилиндр сам по себе: баллистика в мире, потом — на голову */
  function hatOff(v, w) { if (stub || hatFly) return; duck.root.updateMatrixWorld(true); duck.wearHat(false); hatFly = { v: new V3(...v), w: new V3(...w), g: 9.5, t: 0 }; }
  function hatOn() { hatFly = null; if (!stub) duck.wearHat(true); }
  function hatStep(dt) { if (!hatFly) return; const h = duck.hat; hatFly.t += dt; if (hatFly.at) { hatFly.at(h, dt); return; } hatFly.v.y -= hatFly.g * dt; h.position.addScaledVector(hatFly.v, dt); h.rotation.x += hatFly.w.x * dt; h.rotation.y += hatFly.w.y * dt; h.rotation.z += hatFly.w.z * dt; }
let finds = null; const propsVis = b => { if (finds) for (const o of finds) o.visible = true; finds = null; if (!b) { finds = scene.children.filter(o => o.visible && /^find-/.test(o.name)); for (const o of finds) o.visible = false; } };
  const tilt = k => { try { vault.board.bend(k); } catch {} };

  const capT = [-1, -1, -1, -1, -1]; const burst = i => { capT[i] = 0; }; const capStep = dt => { for (let i = 0; i < 5; i++) if (capT[i] >= 0) { capT[i] += dt / .55; vault.pipes.burst(i, Math.min(1, capT[i])); if (capT[i] >= 1) capT[i] = -1; } };
  /* высота доски под ногами: она гнётся вся, не только кончик */
  const boardY = z => { const t = Math.max(0, (z + 8) / 2.2), k = vault.board.k || 0; return (vault.board.tip.y + .55 * k) - k * .55 * t * t * (1.5 - .5 * t); };
  /* у двери зал не рисуем: он за стеной */
  let hid = null; function hall(b) { if (b) { if (hid) for (const o of hid) o.visible = true; hid = null; coins.group.visible = true; return; } if (hid) return; hid = []; const E = vault.exterior && vault.exterior.root; if (!E || E.parent !== vault.root) return; for (const o of [...vault.root.children, ...api.silos.map(s => s.root)]) if (o !== E && !o.isLight && o.visible) { o.visible = false; hid.push(o); } coins.group.visible = false; }

  /* ключ барона: свет от камеры, сверху-сбоку; без тени. Лампа есть всегда (иначе материалы пересобираются посреди кадра), вне кино — ноль */
  const key = new THREE.DirectionalLight('#ffdcb0', 0); scene.add(key, key.target); const KD = new V3();
  function keyLight(S, dt) { const p = duck.root.position; key.target.position.set(p.x, p.y + .8, p.z); KD.copy(cam.position).sub(key.target.position).normalize(); const sx = S.side ?? 1; key.position.copy(key.target.position).addScaledVector(KD, 5).add(V.set(KD.z * 2.6 * sx, 3.0, -KD.x * 2.6 * sx)); key.intensity = damp(key.intensity, S.key ?? 1.5, S.keyR ?? 12, dt); }

  /* трубы и трамплин в игре спрятаны (vault.setPlay). Переключаем только под склейкой: за стеной монет и на резаном плане, а не в кадре стыка */
  const playSet = on => { if (vault.setPlay) vault.setPlay(on); };

  /* Прогрев: то, что ещё не показывали (южная стена, крышки колб, находки уровня, свои монеты), собирает шейдеры на стоячем кадре, а не посреди прыжка */
  function warm() { const off = [], cull = [], R = stage.R, t = new THREE.WebGLRenderTarget(32, 32, { type: THREE.HalfFloatType, samples: stage.q >= 1 ? 4 : 0 }); scene.traverse(o => { if (!o.visible) { off.push(o); o.visible = true; } if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; } });
    try { R.setRenderTarget(t); R.render(scene, cam); } catch (e) { console.warn('кино: прогрев', e.message); } R.setRenderTarget(null); t.dispose(); for (const o of off) o.visible = false; for (const o of cull) o.frustumCulled = true; }

  /* ══ запуск ленты ══ */
  function start(def) {
    // обещание прерванной ленты не исполняется: иначе main.js уйдёт в игру посреди новой
    if (def.dur !== 1e9) warm(); core = api.core; quake = 0; skipT = -1; for (const p of flies) p.on = false; for (const p of drops) p.on = false; if (!O.active) near0 = coins.near; coins.near = Math.min(near0, .62); if (def.dur !== 1e9) { capT.fill(-1); vault.pipes.reset && vault.pipes.reset(); } O.active = true;
    run = { t: 0, ci: 0, cues: [], shots: [], grade: { ...G0 }, lb: 1, rate: null, tick: null, ...def }; run.cues.sort((a, b) => a[0] - b[0]); run.dur = run.dur ?? run.shots[run.shots.length - 1].t1; run.shots.forEach((s, i) => { s.t0 = s.t0 ?? s.keys[0][0]; s.t1 = s.t1 ?? (run.shots[i + 1] ? run.shots[i + 1].keys[0][0] : run.dur); });
    return new Promise(r => { run.resolve = r; });
  }
  const applyGrade = (k = 1) => { const g = stage.grade, w = run.grade; for (const n of ['exposure', 'vignette', 'bloom', 'warm', 'sat']) g[n] = k >= 1 ? w[n] : g[n] + (w[n] - g[n]) * k; };
  let lbNow = 0, near0 = 1;

  /* ══ стык с игрой ══ */
  const POSE = { x: 0, y: 0, z: 0, vx: 0, vz: 0, dist: C.CAM_DIST || 9.8 }, GP = {};
  function gamePose() { const b = core.b; Object.assign(POSE, { x: b.x, y: b.y, z: b.z }); stage.rig.shake = stage.rig.kick = 0; stage.follow(POSE, 0, true); return stage.gamePose(GP); }
  function toLevel() { pool = null; tank = null; acc = led = 0; api.show(); core = api.core; }
  function relax(k = .2) { const h = core.hv, n = core.n, b = core.base; for (let c = 0; c < NC; c++) { const t = b[c] + n[c] * C.DH, d = t - h[c]; if (d) { h[c] = Math.abs(d) < .0015 ? t : h[c] + d * k; core.mark(c); } } }
  /* честный игровой кадр: и в конце заставки, и по пропуску */
  function settle() {
    if (pool) toLevel(); else core = api.core; core.setBase(0); for (let c = 0; c < NC; c++) core.hv[c] = core.n[c] * C.DH; if (skipT >= 0) api.show();
    core.fresh.fill(1); setSkirt(-9); drift.n = 0; flush(drift); propsVis(true); hatOn(); duck.look(null); duck.face('calm'); if (!stub) duck.stop({ fade: skipT >= 0 ? .001 : .25 });
    put(core.b.x, core.b.y, core.b.z, core.b.dir); try { vault.pipes.shake(0); } catch {} tilt(0); quiet(); restore();
    const g = gamePose(); quake = 0; cam.position.copy(g.pos); cam.up.set(0, 1, 0); cam.lookAt(g.look); cam.fov = g.fov; cam.updateProjectionMatrix(); for (const p of flies) p.on = false; drawNear(0); ui.letterbox(0); lbNow = 0; coins.near = near0; key.intensity = 0; hall(true); vault.exterior.light(0); capT.fill(-1); vault.pipes.reset && vault.pipes.reset(); playSet(true);
  }
  const FLOWS = ['swim', 'rumble', 'avalanche', 'pour', 'suck'], flow = {}; const setFlow = (n, v) => { flow[n] = v; }; const quiet = () => { for (const n of FLOWS) { flow[n] = 0; sound.flow(n, 0); } };
  const restore = () => { const f = stage.grade.fade; Object.assign(stage.grade, G0); if (skipT >= 0) stage.grade.fade = f; };
  function finish() { const r = run.resolve; run.resolve = null; skipT = -1; settle(); stage.grade.fade = 0; O.active = false; run = null; if (r) r(true); }

  /* ══ общий хвост всех заставок: стена монет → слив моря → завалы → барон вынырнул, плюнул монетой, погрозил трубам → игровая камера ══
     t0 — начало стены; from — [глаз, цель, fov] последнего плана беды. Возвращает реплики, план и такт */
  function landing(t0, from, L, D = 3.5) {
    const at = t0 + .30, end = t0 + D, lvl = () => { const m = L.order, r = []; for (const k of m) for (let q = 0; q < Math.ceil((L.mix[k] || .15) * 10); q++) r.push(k); return r; };
    const own = lvl(), pickOwn = () => own[Math.random() * own.length | 0], b0 = api.core.b, bx = b0.x, bz = b0.z; core = api.core; const g = gamePose(), gp = g.pos, gl = g.look, S = { still: true, lod: .26, t0, t1: end, free: true, twinkle: 20, keys: [[t0, ...from[0], ...from[1], from[2], 0], [at, bx + .3, 3.5, bz + 2.6, bx, 1.15, bz, 50, 0], [t0 + 1.5, bx + .5, 2.95, bz + 3.0, bx, 1.05, bz, 46, -.015], [t0 + 2.3, bx + .3, 3.5, bz + 3.7, bx, .95, bz - .15, 48, 0], [end, gp.x, gp.y, gp.z, gl.x, gl.y, gl.z, g.fov, 0]] };
    let sea1 = 0, swapped = false, popped = false, sat0 = null; const N = drift.max, dr = new Float32Array(N * 3);
    const cues = [
      [t0, () => { wall(165, .42, pickOwn); sound.play('splash', { v: 1 }); setFlow('avalanche', 1); shake(.8); }],
      [at, () => { toLevel(); playSet(true); core.setBase(SEA - .02); for (let c = 0; c < NC; c++) core.hv[c] = core.base[c] + core.n[c] * C.DH; swapped = true; propsVis(true); sea1 = SEA; hatOn(); duck.look(null); duck.face('calm'); act('float', { fade: 0 }); put(bx, -3, bz, .35);
        for (let i = 0; i < N; i++) { const cl = i < N * .8; dr[i * 3] = cl ? bx + rn(-3.6, 3.6) : rn(-7.5, 7.5); dr[i * 3 + 1] = cl ? bz + rn(-5.5, 3.2) : rn(-9.8, 9.8); dr[i * 3 + 2] = Math.random(); } }],
      [at + .28, () => { popped = true; act('popout', { fade: 0 }); sound.play('splash', { v: .8 }); shake(.35); burstGold(bx, bz, 34, pickOwn); }],
      [at + .42, () => sound.play('quack_shock', { v: .7 })],
      [t0 + 1.62, () => { sound.play('spit'); spit(bx, bz); }],
      [t0 + 1.86, () => { act('angry', { fade: .16, speed: 1.2 }); duck.look(null); sound.play('quack_angry'); }],
      [t0 + 2.2, () => sound.play('step', { v: 1 })],
      [end - .55, () => sound.play('coin', { type: TYPES[own[0]].key, v: .4 })],
    ];
    const tick = (t, dt) => {
      if (t < t0) return; S.key = 1.5 * (1 - ss(end - 1.1, end - .3, t)); S.lod = mix(.26, 1, ss(t0 + 1.2, end - .5, t)); const k = sat((t - at) / 2.15), e = 1 - Math.pow(1 - k, 1.7); setFlow('avalanche', swapped ? .85 * (1 - ss(.55, 1, k)) : 1); setFlow('rumble', .5 * (1 - k)); lbWant = 1 - ss(end - 1.0, end - .2, t);
      grade({ exposure: mix(1, G0.exposure, k), warm: mix(.6, G0.warm, k), bloom: mix(.34, G0.bloom, k), vignette: mix(.5, G0.vignette, k), sat: mix(sat0 ??= run.grade.sat ?? G0.sat, G0.sat, k) }); if (!swapped) return;
      sea1 = Math.max(0, SEA * (1 - e) - .0); const ba = core.base; for (let c = 0; c < NC; c++) { const d = Math.hypot(CX[c], CZ[c] - 1.5), f = Math.max(0, sea1 - (.55 * k * (1 - k) * 4) * Math.exp(-d * d / 9) + .05 * (1 - k) * Math.sin(CX[c] * 1.4 + CZ[c] + t * 5)); if (f !== ba[c]) { ba[c] = k >= 1 ? 0 : f; } } relax(.35);
      setSkirt(k >= 1 ? -9 : sea1 - .02);
      // плавучие монеты кружат к сливу и тонут вместе с морем
      let q = 0; const a = drift.a, sp = 1.4 * Math.sin(PI * Math.min(1, k * 1.15 + .1)); if (k < 1) for (let i = 0; i < N; i++) { const o = i * 3; let x = dr[o], z = dr[o + 1]; const d = Math.hypot(x, z - 1.5) + .3, vx = -x / d * sp * 1.3 - (z - 1.5) / d * sp * 1.5, vz = -(z - 1.5) / d * sp * 1.3 + x / d * sp * 1.5; x += vx * dt; z += vz * dt; dr[o] = x; dr[o + 1] = z; const cc = core.cellAt(x, z), n = core.n[cc], inside = Math.abs(x) < 6 && Math.abs(z) < 8, lv = inside ? ba[cc] : sea1; if (inside && n > 0 || lv < .03 || dr[o + 2] < k * 1.05 - .15) continue; const u = q++ * 8, j = i * 8; a[u] = x; a[u + 1] = (inside ? core.height(x, z) : lv) + .012 + dr[o + 2] * .03; a[u + 2] = z; a[u + 3] = .62 + dr[o + 2] * .38; for (let w = 4; w < 8; w++) a[u + w] = skirtS.a[(j + w) % (SW * 8 - (SW * 8 % 8))]; } drift.n = q; flush(drift);
      const h = Math.max(core.height(bx, bz), sea1), y = Math.max(0, h - SINK), rt = ss(t0 + 2.55, end - .12, t); if (popped) put(bx, y, bz, mix(.35, core.b.dir, rt));
    };
    return { shot: S, cues, tick, end };
  }
  const spitV = new V3(); function spit(x, z) { duck.beak.getWorldPosition(spitV); cam.updateMatrixWorld(); V.copy(spitV).applyMatrix4(cam.matrixWorldInverse); fly(COPPER, V.x, V.y, V.z, rn(.75, .95), 1.7, 1.9, 5, 1.3); fx.burst(spitV.x, spitV.y, spitV.z, WHITE, 6, .9, .08); }
  /* брызги вокруг вынырнувшего: монеты кадра (мир → оси камеры), потому что море уровня — без своих монет */
  function burstGold(x, z, n, k) { cam.updateMatrixWorld(); const y = Math.max(.3, core.height(x, z)); for (let i = 0; i < n; i++) { const a = rn(0, 6.28), s = rn(.5, 2.2), up = rn(2.5, 5.5), T = rn(.6, 1.1); V.set(x + Math.cos(a) * .4, y, z + Math.sin(a) * .4).applyMatrix4(cam.matrixWorldInverse); W.set(Math.cos(a) * s, up, Math.sin(a) * s).transformDirection(cam.matrixWorldInverse).multiplyScalar(Math.hypot(s, up)); fly(k(), V.x, V.y, V.z, W.x, W.y - 3, W.z, 6, T); } fx.burst(x, y, z, GLOWS[GOLD], 30, 3.2, .14); }
  let lbWant = 0;

  /* ══════════ Титул ══════════ */
  function title() {
    atDoor = true; const E = vault.exterior; E.open(0); E.wheel(0); E.light(1); hatOn(); if (!stub) duck.stop(); duck.root.visible = false; quiet(); hall(false); setSkirt(-9); pool = null; stage.grade.fade = 0; api.show(); tilt(0);
    start({ dur: 1e9, lb: 0, shots: [{ t0: 0, t1: 1e9, breath: 2.6, free: true, twinkle: 0, keys: [[0, 0, 3.1, 69.6, 0, 3.35, 60, 50, 0], [1e9, 0, 3.1, 69.6, 0, 3.35, 60, 50, 0]] }], tick: t => { grade({ ...G0, bloom: .26 + .04 * Math.sin(t * 1.3), vignette: .5, warm: .35 }); E.light(.6 + .16 * Math.sin(t * 1.1) + .06 * Math.sin(t * 3.7)); lbWant = 0; } });
  }
  /* Дверь открывается: 2,5 с. Возвращает сдвиг времени для ленты */
  const DOOR = 2.5;
  function door(cues) {
    const E = vault.exterior; hall(true); hall(false); cues.push([0, () => sound.play('door_wheel')], [1.02, () => { sound.play('door_open'); shake(.5); api.buzz && api.buzz([20, 40, 30]); }], [1.75, () => sound.play('whoosh', { v: .8 })]);
    for (let i = 0; i < 3; i++) cues.push([.62 + i * .13, () => { sound.play('switch', { v: .8, pitch: -4 + i * 2 }); shake(.18); }]);
    return { shot: { t0: 0, t1: DOOR, free: true, twinkle: 0, keys: [[0, 0, 3.1, 69.6, 0, 3.35, 60, 50, 0], [.95, .12, 3.05, 69.0, 0, 3.3, 60, 48, .02], [1.75, .1, 3.0, 67.6, 0, 3.1, 60, 49, 0], [2.15, .05, 2.9, 64.6, 0, 3.0, 57, 55, 0], [2.6, 0, 2.8, 57.5, 0, 2.9, 50, 68, 0]] },
      tick: t => { if (t > DOOR + .7) return; E.wheel(ss(0, .95, t) * PI * 2.2); E.open(ss(1.0, 2.35, t)); E.light(.8 + ss(.3, 1.0, t) * .3 - ss(1.2, 1.9, t) * .45); stage.grade.fade = t < DOOR ? ss(2.0, 2.48, t) : 1 - ss(DOOR, DOOR + .65, t); if (t < DOOR) grade({ bloom: .3 + ss(.8, 2.2, t) * .35, exposure: .95, warm: .4 }); if (t >= DOOR) { E.light(0); hall(true); } } };
  }

  /* ══════════ Заставка первого уровня: купание ══════════ */
  function intro1(L) {
    const cues = [], shots = [], d = atDoor ? DOOR : 0, dr = atDoor ? door(cues) : null; if (dr) shots.push(dr.shot); atDoor = false; const T = (t, f) => cues.push([d + t, f]), tip = vault.board.tip, by = tip.y, K = (...ks) => ks.map(k => [k[0] + d, ...k.slice(1)]);
    const A2 = 2.6, A3 = 5.0, A4 = 7.8, A5 = 11.0, A6 = 13.9;                      // начала планов
    let mode = 'walk', walk = tip.z - 2.35, tau = 0, dived = false, jump = 0, bounce = 0; const F = 1.33, D0 = { x: 0, y: by, z: tip.z - .1 }, D1 = { z: -1.55 };
    newPool(); core = api.core; propsVis(false); duck.root.visible = true; hatOn(); T(0, () => playSet(false));
    /* 1. Море золота; наверху, на доске, — маленькая гордая фигурка */
    shots.push({ keys: K([0, 1.25, 1.03, 6.7, .1, 1.7, -3, 58, .03], [1.1, .85, 1.12, 5.1, .05, 2.6, -5, 57, .01], [A2, -.35, 2.3, 1.9, 0, 5.6, -6.4, 52, -.01]), twinkle: 42 });
    T(0, () => { sound.music('cinema_calm'); act('board_walk', { loop: true, fade: 0 }); }); T(.25, () => { { const h = Math.tan(cam.fov * PI / 360); fly(GOLD, -h * .75, h * 1.05, -1.05, .05, -.55, .35, .5, 2); fly(GOLD, h * .55, h * 1.5, -1.7, -.1, -1.0, .2, .5, 2.4); } });
    /* 2а. Крупно: приподнял цилиндр. 2б. Сверху через плечо: доска гнётся, золото далеко внизу */
    const B2 = A2 + 1.3;
    shots.push({ keys: K([A2, 1.25, by + .9, -4.05, 0, by + 1.12, tip.z, 46, .02], [B2, .9, by + 1.0, -3.95, 0, by + 1.12, tip.z, 42, -.01]), twinkle: 4 });
    T(A2, () => { mode = 'stand'; walk = tip.z - .12; act('tip_hat', { fade: 0, speed: 1.5 }); }); T(A2 + .28, () => sound.play('hat')); T(A2 + .6, () => sound.play('quack_happy', { v: .8 }));
    shots.push({ keys: K([B2, .95, by + 2.25, -7.85, .1, by + .1, -5.3, 60, -.05], [A3, .5, by + 2.75, -7.7, .05, by - .05, -5.3, 60, .04]), twinkle: 10 });
    T(B2, () => { mode = 'bounce'; bounce = 0; act('board_bounce', { loop: true, fade: 0 }); }); T(B2 + .2, () => sound.play('board', { v: .7 })); T(B2 + .98, () => sound.play('board', { v: .9, pitch: 2 }));
    /* 3. Прыжок. Замедление в верхней точке; камера идёт вокруг, потом падает следом */
    shots.push({ rel: () => { V3A.set(0, duck.root.position.y - by, duck.root.position.z - tip.z); const f = ss(.72, 1.0, tau / F); V3A.y = Math.max(mix(V3A.y, -99, 0), -by + 1.05 + 1.2 * (1 - f)); return V3A; }, twinkle: 6, keys: K([A3, 2.35, by + .35, -2.7, 0, by + .85, tip.z, 50, -.03], [A3 + .9, 2.0, by + .15, -3.0, 0, by + .75, tip.z + .1, 46, -.09], [A3 + 1.75, .7, by + .55, -2.35, 0, by + .45, tip.z, 50, .06], [A3 + 2.2, .35, by + .12, -1.7, 0, by - .3, tip.z, 58, .02], [A4, .2, by + .25, -1.3, 0, by - .25, tip.z, 57, 0]) });
    T(A3, () => { mode = 'dive'; tau = -.42; act('dive', { fade: .1, hold: true }); }); T(A3 + .36, () => { sound.play('board', { v: 1, pitch: -3 }); sound.play('whoosh', { v: .7 }); });
    /* 4. Блаженство на спине, фонтан */
    const S4 = A4 + 1.0;
    shots.push({ rel: () => V3B.set(P.x, 0, P.z), twinkle: 26, keys: K([A4, 1.1, 1.75, 3.1, -.1, .95, 0, 44, .05], [A4 + 1.1, .55, 1.85, 2.75, 0, 1.0, .05, 42, .01], [A4 + 2.0, .25, 2.05, 2.95, -.12, 1.42, 0, 50, -.02], [A5, -.2, 1.95, 3.15, -.15, 1.55, -.1, 52, -.035]) });
    T(A4, () => { mode = 'float'; hatOn(); for (const p of flies) p.on = false; place(.9, .7, 1.02, -.62, -.62); P.up = .1; act('backstroke', { loop: true, fade: 0 }); duck.face('bliss'); duck.look(null); }); T(A4 + .35, () => sound.play('hat')); T(A4 + .6, () => sound.play('quack_happy'));
    T(S4, () => { P.up = .24; act('spout', { fade: .25 }); }); T(S4 + .6, () => sound.play('spit', { v: 1 })); T(S4 + 2.1, () => { act('float', { loop: true, fade: .3 }); });
    /* 5. Дрожь → трубы → сверху на барона */
    const B5 = A5 + 1.05, C5 = B5 + .95;
    shots.push({ rel: () => V3B.set(P.x, 0, P.z), keys: K([A5, .25, 2.75, 1.35, -.1, 1.0, -.1, 38, .03], [A5 + .45, .22, 2.55, 1.45, -.03, 1.05, 0, 40, 0], [B5, .15, 2.2, 1.55, 0, 1.45, .05, 44, -.04]), twinkle: 6 });
    T(A5 + .02, () => { P.vx = P.vz = 0; sound.music('cinema_alarm'); }); T(A5 + .34, () => { mode = 'stand5'; P.up = 0; P.r = .1; act('shock', { fade: .12 }); duck.look(V3A.copy(cam.position).add(V.set(0, 1.5, -1))); sound.play('quack_shock'); }); T(A5 + .3, () => shake(.5));
    const mid = vault.pipes.points[2] || new V3(0, 8.5, -3);
    shots.push({ keys: K([B5, -.55, 1.3, 5.6, .2, 3.7, .2, 66, -.04], [C5, -.35, 1.2, 5.2, .15, 4.1, 0, 66, .03]), twinkle: 4 });
    T(B5, () => { mode = 'watch'; place(-.12, 2.9, -PI + 1.15); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); }); [2, 0, 4, 1, 3].forEach((i, n) => T(B5 + .1 + n * .19, () => { burst(i); open[i] = 1; const p = vault.pipes.points[i]; sound.play('pipe_burst', { pan: Math.sign(p.x) * .5, v: .9 }); fx.burst(p.x, p.y - .2, p.z, WHITE, 26, 3.4, .2); shake(.55); if (n > 1) atLens(p.x, p.y, p.z, 9, any, .55, .95, 3); }));
    const X5 = api.core.b.x, Z5 = api.core.b.z;
    shots.push({ keys: K([C5, X5 + .55, 4.5, Z5 + 2.3, X5, 1.3, Z5, 46, .10], [A6 + .3, X5 + .3, 3.8, Z5 + 2.5, X5, 1.2, Z5, 50, .02]), free: true, lod: .48 });
    T(C5, () => { mode = 'watch'; for (const p of flies) p.on = false; place(X5, Math.min(Z5, 6.6), .15); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); duck.look(V.set(X5 + .5, 5.2, Z5 + 2.4)); }); for (let i = 0; i < 8; i++) T(C5 + i * .1, () => rain(X5, Z5, 11, i < 5));
    const end = landing(d + A6, [[X5 + .32, 3.9, Z5 + 2.45], [X5, 1.2, Z5], 49], L); shots.push(end.shot); cues.push(...end.cues); const open = [0, 0, 0, 0, 0]; let fount = 0;

    return start({ shots, cues, rate: t => { t -= d; if (mode === 'dive' && !dived) return 1 - .72 * ss(.30, .46, tau / F) * (1 - ss(.56, .74, tau / F)); if (dived && t < A4) return .62; return 1; },
      tick: (t, dt, real) => {
        dr && dr.tick(t); t -= d; lbWant = 1; if (t < 0) { put(0, by, walk, 0); return; }
        if (t < A2) grade({ exposure: mix(1.12, 1, ss(0, 1, t)), bloom: .34, warm: .5, vignette: .42, sat: 1.08 }); else if (t < A3) grade({ exposure: 1, bloom: .32, warm: .45 }); else if (t < A5) grade({ exposure: 1, bloom: .34, warm: .5 }); else { const k = ss(A5, B5, t); grade({ exposure: mix(1, .9, k), warm: mix(.5, .05, k), bloom: .3, vignette: mix(.42, .62, k), sat: mix(1.08, .98, k) }); }
        if (mode === 'walk') { walk = Math.min(tip.z - .12, walk + .75 * dt); put(0, boardY(walk), walk, 0); }
        else if (mode === 'stand') { tilt(.12 + .03 * Math.sin(t * 5)); put(0, boardY(tip.z - .12), tip.z - .12, .3); }
        else if (mode === 'bounce') { bounce += dt; const w = bounce % .84, b = w < .34 ? ss(0, .2, w) * (1 - ss(.24, .36, w)) : -.35 * Math.sin((w - .34) * 22) * Math.exp(-(w - .34) * 7) + (w > .74 ? ss(.74, .84, w) * .5 : 0); tilt(.12 + b * .32); put(0, boardY(tip.z - .12), tip.z - .12, .3 * (1 - ss(.9, 1.3, bounce))); }
        else if (mode === 'dive') {
          tau += dt; if (tau < 0) { const w = tau + .42, b = ss(.06, .32, w) * (1 - ss(.33, .42, w)); tilt(.12 + b * .42); put(0, boardY(tip.z - .12), tip.z - .12, 0); }
          else { const k = Math.min(1, tau / F), y = D0.y + 5.05 * tau - .5 * 12.95 * tau * tau, z = mix(D0.z, D1.z, k); tilt(-.3 * Math.sin(tau * 21) * Math.exp(-tau * 3.4)); put(0, y - .25 * ss(.7, 1, k), z, 0); if (tau > .1 && !hatFly && !dived) hatOff([-.2, 3.75, 2.9], [1.4, 3.0, 2.0]);
            if (!dived && tau >= F) { dived = true; sound.play('splash', { v: 1.2 }); sound.play('bomb', { v: .7 }); shake(1.3); api.buzz && api.buzz([30, 30, 50]); pool.splash(0, D1.z, 1.7, 330, 6.2, 1.5); ripple(0, D1.z, .42, 3.4, .5, 1.6); ripple(0, D1.z, -.3, 1.9, .55, .8); atLens(0, 1.1, D1.z, 54, () => GOLD, .28, .95, 4); fx.burst(0, 1.1, D1.z, GLOWS[GOLD], 60, 5, .2); fx.ring(0, 1.0, D1.z, 3, GOLDC, .6, .6); setFlow('avalanche', .9); }
            if (dived) { duck.root.position.y = -4; setFlow('avalanche', Math.max(0, .9 - (tau - F) * .7)); } }
        } else if (mode === 'float') { setFlow('avalanche', 0); setFlow('swim', .55); const slow = 1 - .75 * ss(S4, S4 + .8, t); P.vx = -1.0 * slow; P.vz = -.55 * slow; floatOn(dt); if (t < A4 + .5 && !hatFly && !stub && t > A4 + .02 && t < A4 + .1) { /* цилиндр падает сверху */ duck.wearHat(false); hatFly = { t: 0, at: dropHat }; }
          if (t > S4 + .62 && t < S4 + 2.1) { fount += dt * 96; duck.beak.getWorldPosition(V); const q = .85 + .15 * Math.sin(t * 9); while (fount > 1) { fount--; drip(V.x + rn(-.03, .03), V.y + .03, V.z + rn(-.03, .03), rn(-.34, .34), (5.3 + rn(-.45, .45)) * q, rn(-.34, .34)); } if (Math.random() < dt * 30) fx.glint(V.x + rn(-.4, .4), V.y + rn(.4, 1.8), V.z, GLOWS[GOLD], rn(.2, .4)); setFlow('pour', .8); } else setFlow('pour', 0); }
        else if (mode === 'stand5' || mode === 'watch') { setFlow('swim', 0); setFlow('pour', 0); P.vx = P.vz = 0; floatOn(dt, 0); if (mode === 'watch' && t < C5) duck.look(V3A.copy(mid)); }
        if (t > A5 && t < A6 + .2) { const k = ss(A5, A5 + .5, t); sea.shiver = k * .75; setFlow('rumble', k); try { vault.pipes.shake(k); } catch {} if (t < B5) shake(.22 * k); for (let i = 0; i < 5; i++) if (open[i]) pour(i, dt, t < C5 ? 150 : 60, .8); if (open[2]) setFlow('avalanche', .8); }
        end.tick(t + d, dt);
      } }).then(r => r);
  }
  const V3A = new V3(), V3B = new V3();
  /* цилиндр сверху мягко садится на голову */
  const HP = new V3(); function dropHat(h, dt) { const f = hatFly; duck.root.updateMatrixWorld(true); const hd = duck.bones ? duck.bones.head : duck.root; hd.getWorldPosition(HP); hd.getWorldQuaternion(Q); const k = sat(f.t / .42); V.set(0, .2, 0).applyQuaternion(Q); h.position.copy(HP).add(V); h.position.y += (1 - k * k) * 1.7; h.quaternion.copy(Q).multiply(Q2.setFromAxisAngle(AX.set(.4, 1, .2).normalize(), (1 - k) * 5)); if (k >= 1) { hatOn(); sound.play('hat', { v: .9 }); fx.glint(h.position.x, h.position.y, h.position.z, WHITE, .4); } }
  /* ливень на точку: настоящие монеты сверху, часть — мимо объектива */
  function rain(x, z, n, clear) { for (let i = 0; i < n; i++) { const a = clear ? rn(3.4, 6.0) : rn(0, 6.28), r = clear ? rn(.75, 2.3) : Math.sqrt(Math.random()) * 1.9; spill(any(), x + Math.cos(a) * r, rn(5.2, 7.2), z + Math.sin(a) * r, 0, -rn(3, 6), 0); } const h = Math.tan(cam.fov * PI / 360); for (let i = 0; i < (clear ? 2 : 5); i++) { const zz = clear ? -rn(1.1, 2) : -rn(.6, 1.6); fly(any(), (clear ? (Math.random() < .5 ? -1 : 1) * rn(.4, .62) : rn(-.7, .7)) * h * -zz, h * -zz * 1.3, zz, rn(-.2, .2), -rn(1.5, 3), -rn(1.5, 4), 1, 1.4); } }

  /* ══════════ Короткие заставки 2–5: ~5,8 с ══════════ */
  function introN(i, L) {
    const cues = [], shots = [], d = atDoor ? DOOR : 0, dr = atDoor ? door(cues) : null; if (dr) shots.push(dr.shot); atDoor = false; const T = (t, f) => cues.push([d + t, f]), K = (...ks) => ks.map(k => [k[0] + d, ...k.slice(1)]);
    newPool(); core = api.core; propsVis(false); duck.root.visible = true; hatOn(); T(0, () => playSet(false)); const X = api.core.b.x, Z = Math.min(api.core.b.z, 6.6), open = [0, 0, 0, 0, 0], G = GAGS[(i - 1) % GAGS.length]({ T, K, shots, X, Z, open, L }), end = landing(d + G.end, G.from, L, 3.1); shots.push(end.shot); cues.push(...end.cues); T(0, () => sound.music('cinema_calm'));
    return start({ shots, cues, rate: t => G.rate ? G.rate(t - d) : 1, tick: (t, dt) => { dr && dr.tick(t); t -= d; lbWant = 1; if (t < 0) return; grade({ exposure: 1, bloom: .32, warm: .3, vignette: .46 }); if (t < G.end + .3) { G.tick(t, dt); for (let q = 0; q < 5; q++) if (open[q]) pour(q, dt, 130, .8); if (open.some(Boolean)) setFlow('avalanche', .7); } end.tick(t + d, dt); } });
  }
  const bang = (i, open, lens = 8) => { burst(i); open[i] = 1; const p = vault.pipes.points[i]; sound.play('pipe_burst', { pan: Math.sign(p.x) * .5 }); fx.burst(p.x, p.y - .2, p.z, WHITE, 26, 3.4, .2); shake(.6); if (lens) atLens(p.x, p.y, p.z, lens, any, .5, .9, 3); };
  const alarm = t => { sound.music('cinema_alarm'); };
  const topShot = (t0, t1, X, Z, K) => ({ free: true, lod: .48, keys: K([t0, X + .55, 4.5, Z + 2.3, X, 1.3, Z, 46, .10], [t1 + .3, X + .3, 3.8, Z + 2.5, X, 1.2, Z, 50, .02]) }), topFrom = (X, Z) => [[X + .32, 3.9, Z + 2.45], [X, 1.2, Z], 49];
  const GAGS = [
    /* 2. Кролем наперегонки с волной: сзади растёт золотой вал */
    ({ T, K, shots, X, Z, open }) => {
      let wz = -7.2, go = 1, foam = 0; place(.2, -3.4, 0, 0, 3.2); P.up = .12; T(0, () => act('swim', { loop: true, fade: 0, speed: 1.25 })); T(.05, () => duck.face('happy')); T(.5, () => sound.play('quack_happy'));
      shots.push({ rel: () => V3B.set(P.x, 0, P.z), twinkle: 24, keys: K([0, 1.0, 1.7, 2.5, 0, 1.2, -.2, 48, .05], [1.0, -.35, 1.75, 3.1, 0, 1.5, -.6, 52, -.03], [1.75, -.6, 1.6, 3.0, 0, 1.9, -.6, 56, -.06]) });
      T(1.05, () => { duck.look(V.set(P.x, 2, P.z - 4)); duck.face('shock'); sound.play('quack_shock'); alarm(); }); T(1.72, () => { shake(1); atLens(P.x, 2.0, P.z, 34, () => GOLD, .25, .6, 4); sound.play('splash'); });
      shots.push(topShot(1.9, 3.0, X, Z, K)); T(1.9, () => { go = 0; sea.tilt = null; for (const p of flies) p.on = false; place(X, Z, .15); duck.stop && duck.stop(); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); duck.look(V.set(X + .5, 5.2, Z + 2.4)); bang(1, open, 0); bang(3, open, 0); }); for (let i = 0; i < 9; i++) T(1.95 + i * .11, () => rain(X, Z, 11, i < 5));
      return { end: 2.95, from: topFrom(X, Z), tick: (t, dt) => { if (go) { wz += (3.7 + t * 1.3) * dt; const A = .45 + ss(0, 1.5, t) * 1.35; sea.tilt = (x, z) => { const u = (z - wz) / (z > wz ? .62 : 1.25); return A * Math.exp(-u * u) * (1 - x * x * .015); }; P.vz = 3.0; foam += dt * 150; while (foam > 1) { foam--; const x = P.x + rn(-2.6, 2.6), z = wz + rn(0, .3); spill(GOLD, x, seaAt(x, z) + .08, z, rn(-.4, .4), rn(1.4, 3.2), rn(4, 6)); } floatOn(dt); setFlow('swim', 1); setFlow('rumble', ss(.2, 1.6, t)); } else { setFlow('swim', 0); P.vx = P.vz = 0; floatOn(dt, 0); sea.shiver = .6; } } };
    },
    /* 3. Ночь: дремлет, цилиндр на лице. Дзынь — одна монета, вторая… */
    ({ T, K, shots, X, Z, open }) => {
      let nap = 1; const drop1 = () => { const h = duck.hat.getWorldPosition(V3A); spill(SILVER, h.x, h.y + 2.2, h.z, rn(-.05, .05), -5, 0); }; place(0, 1.2, 1.3); P.up = .14; T(0, () => { act('float', { loop: true, fade: 0 }); if (!stub) { duck.wearHat(false); hatFly = { t: 0, at: napHat }; } });
      shots.push({ rel: () => V3B.set(P.x, 0, P.z), twinkle: 14, keys: K([0, .3, 2.45, 3.0, -.12, .95, 0, 46, .04], [2.1, -.4, 2.3, 2.6, -.28, 1.0, 0, 44, -.02]) });
      T(.75, () => { duck.root.updateMatrixWorld(true); drop1(); }); T(1.02, () => { sound.play('coin', { type: 'silver', pitch: 7, v: 1 }); }); T(1.35, drop1); T(1.62, () => { sound.play('coin', { type: 'emerald', pitch: 9, v: 1 }); shake(.2); }); T(1.85, () => { hatOn(); alarm(); duck.face('shock'); duck.look(V.set(0, 9, -3)); sound.play('quack_shock'); shake(.5); });
      shots.push(topShot(2.25, 3.3, X, Z, K)); T(2.25, () => { nap = 0; hatOn(); for (const p of flies) p.on = false; place(X, Z, .15); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); duck.look(V.set(X + .5, 5.2, Z + 2.4)); [0, 2, 4].forEach(q => bang(q, open, 0)); }); for (let i = 0; i < 9; i++) T(2.3 + i * .11, () => rain(X, Z, 11, i < 5));
      return { end: 3.3, from: topFrom(X, Z), tick: (t, dt) => { if (nap) { P.vx = -.12; P.vz = -.05; } else { P.vx = P.vz = 0; sea.shiver = .6; } floatOn(dt, 0); setFlow('rumble', nap ? ss(1.4, 2.2, t) * .6 : .9); } };
    },
    /* 4. Бомбочка с доски — и трубы лопаются от его же удара */
    ({ T, K, shots, X, Z, open }) => {
      const tip = vault.board.tip, by = tip.y; let tau = 0, hit = false, top = false; const F = 1.18; put(0, by, tip.z - .1, 0);
      T(0, () => act('bomb', { fade: 0, speed: .42, hold: true })); T(.05, () => { sound.play('board'); sound.play('quack_happy'); });
      shots.push({ keys: K([0, 1.7, 1.25, 1.9, 0, by + .5, -5.4, 56, .05], [.85, 1.15, 1.2, 2.2, 0, 4.6, -3.6, 58, 0], [1.25, .8, 1.2, 2.6, 0, 1.7, -2.0, 60, -.03], [2.1, .5, 1.5, 3.2, 0, 4.2, -2.4, 62, .03]) });
      T(1.62, () => { alarm(); sound.play('quack_shock'); }); [2, 1, 3, 0, 4].forEach((q, n) => T(1.5 + n * .12, () => bang(q, open, n ? 6 : 0)));
      shots.push(topShot(2.35, 3.35, X, Z, K)); T(2.35, () => { top = true; for (const p of flies) p.on = false; place(X, Z, .15); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); duck.look(V.set(X + .5, 5.2, Z + 2.4)); }); for (let i = 0; i < 9; i++) T(2.4 + i * .11, () => rain(X, Z, 11, i < 5));
      return { end: 3.35, from: topFrom(X, Z), rate: t => hit && t < 1.6 ? .6 : 1, tick: (t, dt) => { tau += dt; if (top) { P.vx = P.vz = 0; floatOn(dt, 0); sea.shiver = .6; } else { const k = Math.min(1, tau / F); tilt(-.3 * Math.sin(tau * 20) * Math.exp(-tau * 3)); if (!hit) put(0, by + 4.2 * tau - .5 * 14 * tau * tau, mix(tip.z, -1.6, k), 0); if (!hit && tau >= F) { hit = true; duck.root.position.y = -4; sound.play('bomb'); sound.play('splash', { v: 1.2 }); shake(1.5); pool.splash(0, -1.6, 2, 380, 6.6, 1.9); ripple(0, -1.6, .5, 3.6, .5, 1.6); atLens(0, 1.1, -1.6, 30, () => GOLD, .3, .9, 4); fx.burst(0, 1.1, -1.6, GLOWS[GOLD], 60, 5, .2); fx.ring(0, 1, -1.6, 3.4, GOLDC, .6, .6); } } setFlow('rumble', hit ? .9 : 0); if (hit) try { vault.pipes.shake(1); } catch {} } };
    },
    /* 5. Кружит на спине в собственном водовороте; лопаются все трубы разом */
    ({ T, K, shots, X, Z, open }) => {
      let spin = 1, a = -.6; const R = .95, cz = .6; place(Math.cos(a) * R, cz + Math.sin(a) * R, 0); P.up = .12; T(0, () => act('backstroke', { loop: true, fade: 0, speed: 1.3 })); T(.05, () => duck.face('bliss')); T(.4, () => sound.play('quack_happy'));
      shots.push({ rel: () => V3B.set(P.x * .8, 0, (P.z - cz) * .7), keys: K([0, 1.0, 4.4, cz + 2.6, 0, .8, cz, 58, -.2], [1.3, -.3, 3.5, cz + 2.9, 0, .85, cz, 56, .04], [2.25, -.8, 2.5, cz + 3.0, 0, 1.3, cz, 56, .16]), twinkle: 26 });
      T(1.5, () => { alarm(); sound.play('quack_shock'); duck.face('shock'); shake(.7); }); T(1.7, () => { for (let q = 0; q < 5; q++) bang(q, open, 7); });
      shots.push(topShot(2.25, 3.3, X, Z, K)); T(2.25, () => { spin = 0; sea.tilt = null; for (const p of flies) p.on = false; place(X, Z, .15); duck.face('shock'); act('shock', { fade: 0, speed: 1.25 }); duck.look(V.set(X + .5, 5.2, Z + 2.4)); }); for (let i = 0; i < 9; i++) T(2.3 + i * .11, () => rain(X, Z, 11, i < 5));
      return { end: 3.3, from: topFrom(X, Z), tick: (t, dt) => { if (spin) { const w = 2.0 + t * .6; a += w * dt; const nx = Math.cos(a) * R, nz = cz + Math.sin(a) * R; P.vx = (nx - P.x) / Math.max(dt, .004); P.vz = (nz - P.z) / Math.max(dt, .004); P.r = Math.atan2(-P.vx, -P.vz); const l = Math.hypot(P.vx, P.vz); if (l > 6) { P.vx *= 6 / l; P.vz *= 6 / l; } sea.tilt = (x, z) => { const D = Math.hypot(x, z - cz); return -.6 * Math.exp(-D * D / .8) + .16 * Math.exp(-(D - 1.9) * (D - 1.9) * 1.2) * Math.sin(3 * Math.atan2(z - cz, x) - D * 2.4 + t * 6); }; floatOn(dt); setFlow('swim', .9); setFlow('rumble', ss(1.2, 1.9, t)); } else { P.vx = P.vz = 0; floatOn(dt, 0); setFlow('swim', 0); sea.shiver = .6; } } };
    },
  ];
  /* цилиндр лежит на лице и поднимается от дыхания; от монеты вздрагивает */
  function napHat(h) { const hd = duck.bones ? duck.bones.head : duck.root; duck.root.updateMatrixWorld(true); hd.getWorldPosition(HP); hd.getWorldQuaternion(Q); V.set(0, .02, .22).applyQuaternion(Q); h.position.copy(HP).add(V); h.position.y += .10 + .018 * Math.sin(run.t * 2.4); Q2.setFromAxisAngle(AX.set(1, 0, 0), PI / 2 - .2); h.quaternion.copy(Q).multiply(Q2); }

  /* ══════════ Финал: золото возвращается ══════════ */
  function outro(i) {
    const cues = [], shots = [], T = (t, f) => cues.push([t, f]); core = api.core; const b = core.b, bx = b.x, bz = b.z, gp = cam.position.clone(), gl = cam.getWorldDirection(new V3()).multiplyScalar(9.8).add(gp), gf = cam.fov, silos = api.silos, Ng = silos.find(s => s.type === GOLD), RX = Math.max(-2.2, Math.min(2.2, bx)), RZ = Math.max(-1.5, Math.min(3.2, bz));
    newPool({ depth: -.5, spare: [[GOLD, 1500], [COPPER, 1], [SILVER, 1], [EMERALD, 1], [RUBY, 1]] }); sea.level = -.5; sea.swell = 0; propsVis(false); hatOn(); duck.look(null); let mode = 'cheer', tau = 0, lidK = 0, front = 0, jet = 0, flash = false; const rot0 = duck.root.rotation.y, mx = Ng ? Ng.root.position.x : 0, mz = Ng ? Ng.root.position.z : -9; for (const s of silos) s.full = 0;
    P.x = bx; P.z = bz; P.y = 0; P.r = rot0; const E2 = 2.15, E3 = 3.75, F = 1.02, S3 = { x: 0, z: -1.2 };
    shots.push({ free: true, soft: true, lod: .48, keyR: 2.5, keys: [[0, gp.x, gp.y, gp.z, gl.x, gl.y, gl.z, gf, 0], [1.2, bx + .5, 2.6, bz + 4.0, bx, 1.1, bz - .4, 46, .01], [E2, bx + .3, 1.55, bz + 3.3, bx, 1.6, bz - 1.2, 50, 0]] });
    T(0, () => { playSet(true); act('cheer', { fade: .2 }); sound.play('quack_happy'); }); T(.55, () => { for (const s of silos) { fx.burst(s.root.position.x, 2.9, s.root.position.z, GLOWS[s.type], 24, 3, .15); } sound.play('silo_full', { v: .6 }); shake(.3); }); T(.8, () => { sound.play('whoosh'); act('dance', { loop: true, fade: .25 }); });
    shots.push({ free: true, lod: .48, twinkle: 30, keys: [[E2, 2.0, 1.75, 5.6, .1, 2.3, -5, 58, -.03], [E3, .55, 1.6, 4.9, 0, 2.0, -3, 54, .02]] });
    T(E2, () => { playSet(false); mode = 'rise'; place(S3.x, S3.z, 0); act('cheer', { fade: 0 }); sound.play('quack_happy', { pitch: 2 }); });
    shots.push({ free: true, lod: .48, twinkle: 30, keys: [[E3, .3, 1.75, 4.2, 0, 1.5, -1, 54, .03], [E3 + 1.0, .1, 2.5, 4.5, 0, 2.1, .5, 58, -.02], [E3 + 1.9, 0, 2.7, 4.8, 0, 2.3, 0, 60, 0]] });
    T(E3, () => { mode = 'runup'; tau = 0; act('swim', { loop: true, fade: 0, speed: 1.3 }); }); T(E3 + .5, () => { mode = 'leap'; tau = 0; act('bomb', { fade: .06, speed: .62, hold: true }); sound.play('jump'); sound.play('whoosh'); });
    const hit = E3 + .5 + F * .86; T(hit, () => { flash = true; sound.play('splash', { v: 1.2 }); sound.play('win'); atLens(0, 1.2, 3.2, 70, () => GOLD, .15, .5, 3); shake(1.2); api.buzz && api.buzz([30, 40, 60]); });
    const dur = hit + .42; let t1 = 0;
    const def = { shots, cues, dur, hold: true, tick: (t, dt) => {
      lbWant = Math.min(ss(0, .6, t), 1 - ss(dur - .3, dur, t)); lidK = 1 - ss(.45, .7, t); for (const s of silos) { try { s.lid(lidK); } catch {} } { const e = ss(0, 1.1, t); grade({ exposure: mix(G0.exposure, 1, e), bloom: mix(G0.bloom, .34, e), warm: mix(G0.warm, .5, e), vignette: mix(G0.vignette, .4, e), sat: mix(G0.sat, 1.08, e) }); }
      // золото бьёт из северной колбы и дождём падает в зал
      if (t > .7 && t < E3 + 1.2) { jet += dt * 200; const o = core.siloOf(GOLD); while (jet > 1) { jet--; const a = rn(0, 6.28), q = Math.sqrt(Math.random()), T1 = rn(.9, 1.35), ex = Math.cos(a) * q * 5.2, ez = -1.2 + Math.sin(a) * q * 6.2; spill(GOLD, mx + rn(-.4, .4), 3.1, Math.max(mz, -7.8) + rn(-.2, .3), (ex - mx) / T1, rn(6.5, 9.5), (ez - mz) / T1 * .8); } if (o && Ng) Ng.setFill(Math.round(o.total * (1 - ss(.7, E3 + .6, t))), o.total); setFlow('pour', .9); setFlow('avalanche', ss(1, 2, t) * .7); }
      const lv = mix(-.5, DEPTH, ss(.9, E3 - .2, t)); front = 2 + 16 * ss(.8, 3.0, t); sea.level = lv; sea.swell = ss(2.4, 3.6, t); sea.tilt = t < E3 ? (x, z) => { const D = Math.hypot(x, z + 8) - front; return D > 0 ? -.7 : .32 * Math.exp(-D * D / 2.2) * (1 - ss(2.6, 3.5, t)); } : null; setSkirt(lv > -.25 ? lv + SEA_N * C.DH - .02 : -9);
      if (mode === 'cheer') { const h = Math.max(0, seaAt(bx, bz) - .3); P.r = mix(rot0, rot0 > 0 ? 2 * PI * 0 + .2 : .2, ss(.05, .5, t)); put(bx, damp(duck.root.position.y, h, 6, dt), bz, P.r); }
      else if (mode === 'rise') { P.vx = P.vz = 0; P.y = damp(P.y, Math.max(0, seaAt(P.x, P.z) - .45), 7, dt); put(P.x, P.y, P.z, .1); }
      else if (mode === 'runup') { P.vz = 2.8; floatOn(dt); setFlow('swim', 1); tau = 0; t1 = P.y; }
      else { tau += dt; const k = tau / F; if (!flash) put(0, t1 + 4.9 * tau - .5 * 9.6 * tau * tau, P.z + 3.3 * k, 0); else { duck.root.position.y = -5; setFlow('swim', 0); setFlow('pour', 0); setFlow('avalanche', .4 * (1 - ss(hit, dur, t))); } }
      stage.grade.fade = ss(hit - .06, hit + .1, t) * (t > hit + .3 ? 1 - .0 * t : 1);
    } };
    return start(def).then(r => r);
  }
  /* итог: спокойный пруд, барон дрейфует, камера дышит */
  function rest() {
    quiet(); sea.level = DEPTH; sea.swell = 1; sea.tilt = null; hatOn(); place(-.3, .6, .6); act('float', { loop: true, fade: 0 }); duck.face('bliss');
    const a0 = run ? run.t : 0; start({ dur: 1e9, lb: 0, shots: [{ t0: 0, t1: 1e9, free: true, breath: 3, twinkle: 26, rel: t => V3B.set(Math.sin(t * .11) * .7, Math.sin(t * .17) * .16, Math.cos(t * .09) * .5), keys: [[0, .7, 3.1, 5.3, 0, 1.5, 0, 52, 0], [1e9, .7, 3.1, 5.3, 0, 1.5, 0, 52, 0]] }], tick: (t, dt) => { lbWant = 0; stage.grade.fade = 1 - ss(0, .8, t); grade({ exposure: .96, bloom: .32, warm: .4, vignette: .5, sat: 1.06 }); P.vx = -.1 * Math.cos(t * .3); P.vz = .1 * Math.sin(t * .3); floatOn(dt, 0); setSkirt(SEA - .02); } });
  }

  /* ══ внешний вызов ══ */
  const O = {
    active: false,
    title, intro(level) { const L = LEVELS[level].film; if (vault.exterior && !atDoor) vault.exterior.open(0); return level === 0 ? intro1(L) : introN(level, L); }, outro,
    skip() { if (!run || skipT >= 0 || !run.resolve || run.dur > 1e8) return; skipT = 0; sound.play('whoosh', { v: .5 }); },
    stop() { if (!run) return; skipT = 0; atDoor = false; stage.grade.fade = 0; settle(); skipT = -1; O.active = false; run = null; },
    get time() { return run ? run.t : -1; }, get info() { return run ? { t: +run.t.toFixed(3), dur: run.dur, shots: run.shots.map(s => +s.t0.toFixed(2)), pool: !!pool } : null; },
    update(dt, real) {
      if (!run) return 1; const R = run;
      if (skipT >= 0) { // пропуск: 0,12 с золото закрывает кадр, под ним — игровой кадр, 0,2 с открывается
        const was = skipT; skipT += real; stage.grade.fade = Math.max(stage.grade.fade, ss(0, .12, skipT)); if (was < .12 && skipT >= .12) { stage.grade.fade = 1; if (R.hold) { skipT = -1; const r = R.resolve; R.resolve = null; rest(); if (r) r(true); return 1; } settle(); R.done = true; } if (R.done) { stage.grade.fade = 1 - ss(.13, .33, skipT); if (skipT >= .33) { stage.grade.fade = 0; skipT = -1; const r = R.resolve; R.resolve = null; O.active = false; run = null; if (r) r(true); } return 1; }
      }
      const rate = R.rate ? R.rate(R.t) : 1, sd = dt * rate; R.t += dt; while (R.ci < R.cues.length && R.cues[R.ci][0] <= R.t) R.cues[R.ci++][1](); if (run !== R) return rate;
      if (R.t >= R.dur) { if (R.hold) { const r = R.resolve; R.resolve = null; rest(); if (r) r(true); return 1; } finish(); return 1; }
      R.tick && R.tick(R.t, sd, real); stepPool(sd); if (pool && R.dur < 1e8 && !R.hold) setSkirt(SEA - .02); hatStep(sd); capStep(sd);
      let S = R.shots[0]; for (const s of R.shots) if (R.t >= s.t0) S = s; coins.near = Math.min(near0, S.lod ?? .62); shoot(S, R.t, real); keyLight(S, real); applyGrade(); drawNear(sd); twinkle(sd, S);
      lbNow = damp(lbNow, lbWant, 9, real); if (lbWant <= .001 && lbNow < .02) lbNow = 0; ui.letterbox(lbNow); for (const n of FLOWS) if (flow[n] !== undefined) sound.flow(n, flow[n]);
      return rate;
    },
  };
  warm();
  return O;
}
