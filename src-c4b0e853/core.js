/* ЯДРО: завал, барон, магнит, башня, колбы, бомбочка. Без three.js и DOM — его же исполняют sim.mjs и test.mjs.
   Каждая монета настоящая: id 0…N−1, сорт type[id], состояние st[id], место px/py/pz. Шаг фиксированный, 1/60 с. */
import { CFG as C, SPOTS, FINDS, GOLD, SILVER, COPPER, EMERALD, RUBY } from './cfg.js';

export const PILE = 0, LOOSE = 1, SUCK = 2, TOWER = 3, DEP = 4, DONE = 5, HID = 6;   // HID — ещё в сундуке
export const DT = 1 / 60;
const NC = C.NX * C.NZ, X1 = C.X0 + C.NX * C.CELL, Z1 = C.Z0 + C.NZ * C.CELL;

export function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

/* Постоянная «неровность» места монеты в столбике: зависит от клетки и уровня, поэтому лежащие не дёргаются, когда сняли верхнюю */
const JN = 4096, JX = new Float32Array(JN), JZ = new Float32Array(JN), JA = new Float32Array(JN), JB = new Float32Array(JN);
{ const r = mulberry32(5); for (let i = 0; i < JN; i++) { JX[i] = (r() - .5) * C.CELL * 1.08; JZ[i] = (r() - .5) * C.CELL * 1.08; JA[i] = r() * 6.283; JB[i] = r(); } }
export const jit = (cell, lev) => (cell * 37 + lev * 101 + (cell >> 5) * 13) & (JN - 1);
export { JA, JB };

/* Места монет в слое башни: одна в центре и шесть вокруг; слои повёрнуты через один */
export function towerSlot(i, out) {
  const l = (i / C.PER_LAYER) | 0, k = i % C.PER_LAYER; out.y = l * (C.T + .002);
  if (!k) { out.x = out.z = 0; } else { const a = (k - 1) * Math.PI / 3 + (l & 1) * .5236, r = C.R * 2.02; out.x = Math.cos(a) * r; out.z = Math.sin(a) * r; }
  return out;
}

/* Высоты столбиков по описанию куч: холм с плоской вершиной и рваным краем */
function heapHeights(L, rnd) {
  const h = new Float32Array(NC), who = new Int8Array(NC).fill(-1), ph = L.heaps.map(() => [rnd() * 6.28, rnd() * 6.28]);
  for (let j = 0; j < C.NZ; j++) for (let i = 0; i < C.NX; i++) {
    const x = C.X0 + (i + .5) * C.CELL, z = C.Z0 + (j + .5) * C.CELL, c = j * C.NX + i;
    L.heaps.forEach((q, n) => {
      const dx = x - q.x, dz = z - q.z, a = Math.atan2(dz, dx), R = q.r * (1 + .13 * Math.sin(a * 3 + ph[n][0]) + .08 * Math.sin(a * 5 + ph[n][1])), d = Math.hypot(dx, dz) / R;
      if (d < 1.15) { const v = q.h * Math.pow(Math.max(0, 1 - d / 1.15), .85) * 1.12; if (v > h[c]) { h[c] = Math.min(v, q.h); who[c] = n; } }
    });
  }
  return { h, who };
}

export function createCore(L, up = {}, opt = {}) {
  const rnd = mulberry32(L.seed), lv = k => up[k] || 0, U = C.UP;
  const S = {
    L, t: 0, time: 0, up: { magnet: lv('magnet'), tower: lv('tower'), fins: lv('fins'), bomb: lv('bomb') },
    N: 0, type: null, st: null, px: null, py: null, pz: null,
    n: new Uint8Array(NC), stack: new Int16Array(NC * C.MAXH), base: new Float32Array(NC), hv: new Float32Array(NC),
    fresh: new Uint8Array(NC).fill(1),                      // клетки, которым надо пересчитать места монет (читает картинка)
    active: L.order[0], silos: [], tower: [], flying: 0, finds: [], ev: [], done: false, left: [0, 0, 0, 0, 0], tot: [0, 0, 0, 0, 0],
    b: { x: L.start[0], z: L.start[1], y: 0, vx: 0, vz: 0, dir: Math.PI, turn: 0, speed: 0, h: 0, deep: 0, gx: 0, gz: 0, air: 0, jump: 0, cd: 0, x0: 0, z0: 0 },
    lean: { x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 },
    in: { x: 0, z: 0, bomb: false }, stat: { bombs: 0, trips: 0, max: 0 }, full: false, auto: 0,
  };
  const b = S.b, n = S.n, stack = S.stack, hv = S.hv, air = new Set(), inq = new Uint8Array(NC), HO = { h: 0, gx: 0, gz: 0 }, RA = { x: 0, y: 0, z: 0, q: 0 }; let queue = [];
  S.airborne = air;
  const emit = (k, o) => { if (S.ev.length < 400) S.ev.push(Object.assign({ k }, o)); };
  const magR = () => C.MAG_R + U.magnet.r * S.up.magnet, magRate = () => C.MAG_RATE + U.magnet.rate * S.up.magnet, magDepth = () => C.MAG_DEPTH + U.magnet.depth * S.up.magnet;
  const cap = () => C.CAP + U.tower.cap * S.up.tower, bombR = () => C.BOMB_R + U.bomb.r * S.up.bomb, bombCd = () => C.BOMB_CD + U.bomb.cd * S.up.bomb;
  Object.assign(S, { cap, magR, bombR, bombCd });

  /* ── раскладка завала ── */
  const { h, who } = heapHeights(L, rnd), list = [], where = [];
  const vein = (x, z, k) => Math.sin(x * 1.7 + k * 2.1 + L.seed) * Math.cos(z * 1.5 - k * 1.3) + .5 * Math.sin(x * .8 - z * 1.1 + k * 4.2);   // жилы: сорта лежат пятнами, а не поровну
  const pick = (mix, x, z, y) => { let best = 0, bv = -1; for (let k = 0; k < 5; k++) if (mix[k] > 0) { const v = mix[k] * Math.exp(.85 * vein(x, z + y * 1.3, k)) * (.25 + rnd()); if (v > bv) { bv = v; best = k; } } return best; };
  for (let c = 0; c < NC; c++) { const i = c % C.NX, j = (c / C.NX) | 0, x = C.X0 + (i + .5) * C.CELL, z = C.Z0 + (j + .5) * C.CELL, m = Math.round(h[c] / C.DH * (.93 + rnd() * .14)), q = who[c] >= 0 ? L.heaps[who[c]].mix || L.mix : L.mix; for (let k = 0; k < m; k++) { list.push(pick(q, x, z, k * C.DH)); where.push(c); } }
  for (let k = 0; k < L.scatter; k++) {                      // россыпь вокруг куч: гуще у края, реже вдали
    const q = L.heaps[(rnd() * L.heaps.length) | 0], a = rnd() * 6.283, r = q.r * (1 + rnd() * rnd() * 1.5), x = clamp(q.x + Math.cos(a) * r, C.X0 + .3, X1 - .3), z = clamp(q.z + Math.sin(a) * r, C.Z0 + .3, Z1 - .3);
    const c = cellAt(x, z); list.push(pick(q.mix || L.mix, x, z, 0)); where.push(c);
  }
  if (L.pool) for (let c = 0; c < NC; c++) { S.base[c] = L.pool.depth; for (let k = 0; k < L.pool.n; k++) { list.push(GOLD); where.push(c); } }
  const spare = L.spare || [], hidden = L.finds.reduce((s, f) => s + (f.gold || 0), 0) + spare.reduce((s, q) => s + q[1], 0), N = S.N = list.length + hidden;
  S.type = new Uint8Array(N); S.st = new Uint8Array(N); S.px = new Float32Array(N); S.py = new Float32Array(N); S.pz = new Float32Array(N);
  const { type, st, px, py, pz } = S;
  S.vx = new Float32Array(N); S.vy = new Float32Array(N); S.vz = new Float32Array(N);       // полёт
  S.a0 = new Float32Array(N); S.a1 = new Float32Array(N); S.a2 = new Float32Array(N); S.ft = new Float32Array(N); S.fd = new Float32Array(N); S.fi = new Uint8Array(N); // начало пути, время, цель
  S.hop = new Float32Array(N);                                                             // подскок при осыпи (читает картинка)
  const { vx, vy, vz, a0, a1, a2, ft, fd, fi } = S;
  list.forEach((k, id) => { type[id] = k; st[id] = PILE; push(where[id], id, true); });
  let hid = list.length;
  for (const f of L.finds) { const F = { ...FINDS[f.id], id: f.id, x: f.x, z: f.z, y: 0, got: false, seen: false, coins: [], n: S.finds.length }; for (let k = 0; k < (f.gold || 0); k++) { type[hid] = GOLD; st[hid] = HID; F.coins.push(hid++); } S.finds.push(F); }
  S.spare = []; for (const [k, m] of spare) for (let q = 0; q < m; q++) { type[hid] = k; st[hid] = HID; S.spare.push(hid++); }
  for (let i = 0; i < N; i++) { S.tot[type[i]]++; S.left[type[i]]++; }
  for (const k of L.order) { const p = SPOTS[L.silos[k]]; S.silos.push({ type: k, x: p[0], z: p[1], got: 0, coming: 0, total: S.tot[k], full: false, on: false }); }
  S.siloOf = k => S.silos.find(s => s.type === k);
  for (let q = 0; q < 60; q++) slide(100000, true);
  for (let c = 0; c < NC; c++) hv[c] = S.base[c] + n[c] * C.DH;
  settleAll();

  /* ── столбики ── */
  function cellAt(x, z) { return clamp(((z - C.Z0) / C.CELL) | 0, 0, C.NZ - 1) * C.NX + clamp(((x - C.X0) / C.CELL) | 0, 0, C.NX - 1); }
  function push(c, id, quiet) {
    if (n[c] >= C.MAXH - 1) { const i = c % C.NX, j = (c / C.NX) | 0; for (const [a, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + a, J = j + d; if (I >= 0 && I < C.NX && J >= 0 && J < C.NZ && n[J * C.NX + I] < C.MAXH - 1) { c = J * C.NX + I; break; } } }
    stack[c * C.MAXH + n[c]] = id; n[c]++; st[id] = PILE; mark(c); if (!quiet) wake(c);
  }
  function takeAt(c, lev) { const o = c * C.MAXH, id = stack[o + lev]; for (let k = lev; k < n[c] - 1; k++) stack[o + k] = stack[o + k + 1]; n[c]--; mark(c); wake(c); return id; }
  function mark(c) { const i = c % C.NX, j = (c / C.NX) | 0; for (let J = Math.max(0, j - 1); J <= Math.min(C.NZ - 1, j + 1); J++) for (let I = Math.max(0, i - 1); I <= Math.min(C.NX - 1, i + 1); I++) S.fresh[J * C.NX + I] = 1; }

  /* ── осыпь: столбик выше соседа больше чем на SLOPE монет роняет верхнюю на самого низкого ── */
  function wake(c) { if (!inq[c]) { inq[c] = 1; queue.push(c); } }
  function slide(limit, all) {
    if (all) for (let c = 0; c < NC; c++) if (n[c]) wake(c);
    if (!queue.length) return 0; let moved = 0; const q = queue; queue = []; let i0 = 0;
    for (; i0 < q.length && moved < limit; i0++) {
      const c = q[i0]; inq[c] = 0; const hc = S.base[c] / C.DH + n[c]; if (!n[c]) continue; const i = c % C.NX, j = (c / C.NX) | 0; let to = -1, bd = 0;
      for (let J = j - 1; J <= j + 1; J++) for (let I = i - 1; I <= i + 1; I++) { if (I < 0 || J < 0 || I >= C.NX || J >= C.NZ || I === i && J === j) continue; const e = J * C.NX + I, d = hc - S.base[e] / C.DH - n[e] - (I !== i && J !== j ? C.SLOPE_D : C.SLOPE); if (d > bd || d === bd && d > 0 && (c + S.N + moved & 1)) { bd = d; to = e; } }
      if (to < 0) continue;
      const id = takeAt(c, n[c] - 1); S.hop[id] = .05 + JB[(id * 7) & (JN - 1)] * .09; push(to, id); moved++;
      for (let J = Math.max(0, j - 1); J <= Math.min(C.NZ - 1, j + 1); J++) for (let I = Math.max(0, i - 1); I <= Math.min(C.NX - 1, i + 1); I++) wake(J * C.NX + I);
    }
    for (; i0 < q.length; i0++) queue.push(q[i0]);
    return moved;
  }

  /* ── гладкая высота завала в точке (квадратичный сплайн по девяти клеткам) ── */
  function height(x, z, grad) {
    const gx = clamp((x - C.X0) / C.CELL - .5, 0, C.NX - 1), gz = clamp((z - C.Z0) / C.CELL - .5, 0, C.NZ - 1), i = Math.round(gx), j = Math.round(gz), u = gx - i, v = gz - j;
    const wa = .5 * (.5 - u) * (.5 - u), wb = .75 - u * u, wc = .5 * (.5 + u) * (.5 + u), za = .5 * (.5 - v) * (.5 - v), zb = .75 - v * v, zc = .5 * (.5 + v) * (.5 + v);
    const i0 = i > 0 ? i - 1 : 0, i2 = i < C.NX - 1 ? i + 1 : i, r0 = (j > 0 ? j - 1 : 0) * C.NX, r1 = j * C.NX, r2 = (j < C.NZ - 1 ? j + 1 : j) * C.NX;
    const A = hv[r0 + i0], B = hv[r0 + i], D = hv[r0 + i2], E = hv[r1 + i0], F = hv[r1 + i], G = hv[r1 + i2], H = hv[r2 + i0], I = hv[r2 + i], K = hv[r2 + i2];
    const p0 = A * wa + B * wb + D * wc, p1 = E * wa + F * wb + G * wc, p2 = H * wa + I * wb + K * wc, r = p0 * za + p1 * zb + p2 * zc;
    if (grad) { const da = u - .5, db = -2 * u, dc = .5 + u; HO.h = r; HO.gx = ((A * da + B * db + D * dc) * za + (E * da + F * db + G * dc) * zb + (H * da + I * db + K * dc) * zc) / C.CELL; HO.gz = (p0 * (v - .5) + p1 * (-2 * v) + p2 * (.5 + v)) / C.CELL; return HO; }
    return r;
  }
  S.height = height; S.cellAt = cellAt;
  /* Где лежит монета уровня lev в клетке c */
  function restAt(c, lev, out) {
    const i = c % C.NX, j = (c / C.NX) | 0, q = jit(c, lev), x = clamp(C.X0 + (i + .5) * C.CELL + JX[q], C.X0 + .12, X1 - .12), z = clamp(C.Z0 + (j + .5) * C.CELL + JZ[q], C.Z0 + .12, Z1 - .12), d = n[c] - 1 - lev;
    out.x = x; out.z = z; out.y = Math.max(C.T * .5 + Math.min(lev, 4) * .022 + S.base[c], height(x, z) - d * .03 - .004); out.q = q; return out;
  }
  S.restAt = restAt;
  function settleAll() { for (let c = 0; c < NC; c++) for (let k = 0; k < n[c]; k++) { const id = stack[c * C.MAXH + k]; restAt(c, k, RA); px[id] = RA.x; py[id] = RA.y; pz[id] = RA.z; S.hop[id] = 0; } }

  /* ── полёты ── */
  function toss(id, x, y, z, ux, uy, uz) { st[id] = LOOSE; px[id] = x; py[id] = y; pz[id] = z; vx[id] = ux; vy[id] = uy; vz[id] = uz; ft[id] = 0; fi[id] = 0; air.add(id); }
  function suck(id) { st[id] = SUCK; a0[id] = px[id]; a1[id] = py[id]; a2[id] = pz[id]; const d = Math.hypot(px[id] - b.x, pz[id] - b.z); ft[id] = 0; fd[id] = lerp(C.SUCK_T0, C.SUCK_T1, clamp(d / 3.5, 0, 1)) * (.85 + JB[(id * 13) & (JN - 1)] * .3); S.flying++; air.add(id); }
  S.towerTop = () => b.y + b.jump + C.HEAD + S.lean.y + (S.tower.length / C.PER_LAYER) * (C.T + .002);

  /* ── магнит ── */
  let magAcc = 0; const ring = [];
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) ring.push([i, j, Math.hypot(i, j) * C.CELL]);
  ring.sort((p, q) => p[2] - q[2]);
  const room = () => cap() - S.tower.length - S.flying;
  function magnet(dt) {
    const k = S.active, left = S.left[k]; let R = magR(); if (!left) return;
    const few = left <= C.LAST; R *= 1 + .7 * Math.pow(1 - Math.min(1, left / (S.tot[k] * .25 + 1)), 3);
    magAcc = Math.min(magAcc + magRate() * dt, 6); if (room() <= 0) { magAcc = 0; return; }
    const ci = Math.floor((b.x - C.X0) / C.CELL), cj = Math.floor((b.z - C.Z0) / C.CELL), D = magDepth();
    if (few && b.air <= 0) {                                    // последние монеты сорта: притягиваются издалека, искать по углам не надо
      if (magAcc >= 1) { let bd = 1e9, bc = -1, bl = 0; for (let c = 0; c < NC; c++) for (let l = n[c] - 1; l >= 0; l--) if (type[stack[c * C.MAXH + l]] === k) { const x = C.X0 + (c % C.NX + .5) * C.CELL, z = C.Z0 + (((c / C.NX) | 0) + .5) * C.CELL, d = Math.hypot(x - b.x, z - b.z); if (d < bd) { bd = d; bc = c; bl = l; } }
        if (bc >= 0 && bd < 5.5) { pull(bc, bl); magAcc -= 5; } } return;
    }
    while (magAcc >= 1 && room() > 0) {
      let best = 1e9, bc = -1, bl = 0;
      for (const [i, j, d] of ring) {
        if (d > R || bc >= 0 && d / R > best) break; const I = ci + i, J = cj + j; if (I < 0 || J < 0 || I >= C.NX || J >= C.NZ) continue; const c = J * C.NX + I, m = n[c], o = c * C.MAXH;
        for (let l = m - 1; l >= Math.max(0, m - D); l--) if (type[stack[o + l]] === k) { const v = d / R + (m - 1 - l) / D * .5 + rnd() * .7; if (v < best) { best = v; bc = c; bl = l; } break; }
      }
      if (bc < 0) { magAcc = 0; break; } pull(bc, bl); magAcc--;
    }
  }
  function pull(c, lev) { const vis = lev >= n[c] - C.SHOW, id = stack[c * C.MAXH + lev]; if (!vis) { restAt(c, lev, RA); px[id] = RA.x; py[id] = RA.y; pz[id] = RA.z; } takeAt(c, lev); suck(id); }

  /* ── колбы ── */
  let depAcc = 0;
  function deposit(dt) {
    let any = false;
    for (const s of S.silos) {
      const was = s.on, d = Math.hypot(b.x - s.x, b.z - s.z); s.on = false; if (s.full || d > C.DEP_R) continue;
      let i = -1; for (let q = S.tower.length - 1; q >= 0; q--) if (type[S.tower[q]] === s.type) { i = q; break; } if (i < 0) continue;
      s.on = any = true; if (!was) { S.stat.trips++; emit('pour', { type: s.type }); }
      depAcc = Math.min(depAcc + C.DEP_RATE * dt, 8);
      while (depAcc >= 1 && i >= 0) {
        const id = S.tower[i]; S.tower.splice(i, 1); st[id] = DEP; a0[id] = px[id]; a1[id] = py[id]; a2[id] = pz[id]; ft[id] = 0; fd[id] = C.DEP_T * (.85 + JB[(id * 11) & (JN - 1)] * .35); fi[id] = S.silos.indexOf(s); s.coming++; air.add(id); depAcc--;
        for (i = Math.min(i, S.tower.length) - 1; i >= 0 && type[S.tower[i]] !== s.type; i--);
      }
      if (i < 0) emit('poured', { type: s.type });
    }
    if (!any) depAcc = 0; if (S.tower.length + S.flying < cap()) S.full = false;
  }

  /* ── летящие монеты ── */
  function fly(dt) {
    const catchR = C.BOMB_CATCH, top = S.towerTop();
    for (const id of air) {
      const s = st[id]; ft[id] += dt;
      if (s === LOOSE) {
        vy[id] -= C.G * dt; px[id] += vx[id] * dt; py[id] += vy[id] * dt; pz[id] += vz[id] * dt;
        if (px[id] < C.X0 + .15) { px[id] = C.X0 + .15; vx[id] = Math.abs(vx[id]) * .5; } else if (px[id] > X1 - .15) { px[id] = X1 - .15; vx[id] = -Math.abs(vx[id]) * .5; }
        if (pz[id] < C.Z0 + .15) { pz[id] = C.Z0 + .15; vz[id] = Math.abs(vz[id]) * .5; } else if (pz[id] > Z1 - .15) { pz[id] = Z1 - .15; vz[id] = -Math.abs(vz[id]) * .5; }
        if (type[id] === S.active && ft[id] > .16 && !opt.noMagnet && room() > 0 && Math.hypot(px[id] - b.x, pz[id] - b.z) < catchR && b.air <= 0) { suck(id); emit('snatch', { type: type[id] }); continue; }
        const hh = height(px[id], pz[id]) + .03;
        if (py[id] < hh && vy[id] < 0) {
          if (vy[id] < -2.2 && fi[id] < 2) { py[id] = hh; vy[id] *= -.33; vx[id] *= .6; vz[id] *= .6; fi[id]++; if (fi[id] === 1) emit('clink', { type: type[id], x: px[id], z: pz[id], v: 1 }); }
          else { air.delete(id); push(cellAt(px[id], pz[id]), id); S.hop[id] = .02; }
        }
      } else if (s === SUCK) {
        const k = Math.min(1, ft[id] / fd[id]), e = k * k * (1.6 - .6 * k), q = (id * 17) & (JN - 1), up = .35 + JB[q] * .55, sw = (JB[(q + 9) & (JN - 1)] - .5) * 1.1, arc = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 - k * .5);
        const tx = b.x + S.lean.x * .8, tz = b.z + S.lean.z * .8, dx = tx - a0[id], dz = tz - a2[id];
        px[id] = a0[id] + dx * e - dz * sw * arc * .5; pz[id] = a2[id] + dz * e + dx * sw * arc * .5; py[id] = lerp(a1[id], top, Math.pow(k, 1.25)) + arc * up;
        if (k >= 1) { air.delete(id); S.flying--; st[id] = TOWER; S.tower.push(id); S.left[type[id]]--; S.lean.vy -= .22; emit('pick', { type: type[id], n: S.tower.length }); if (S.tower.length > S.stat.max) S.stat.max = S.tower.length; if (S.tower.length >= cap() && !S.full) { S.full = true; emit('full', {}); } }
      } else if (s === DEP) {
        const o = S.silos[fi[id]], k = Math.min(1, ft[id] / fd[id]), e = k * k * (3 - 2 * k), q = (id * 17) & (JN - 1), H = 1.72;
        px[id] = lerp(a0[id], o.x, e) + (JB[q] - .5) * .3 * (1 - k); pz[id] = lerp(a2[id], o.z, e) + (JB[(q + 5) & (JN - 1)] - .5) * .3 * (1 - k); py[id] = lerp(a1[id], H, e) + Math.sin(Math.PI * k) * (.8 + JB[(q + 3) & (JN - 1)] * .5);
        if (k >= 1) { air.delete(id); st[id] = DONE; o.got++; o.coming--; emit('drop', { type: o.type, got: o.got }); if (o.got === o.total) { o.full = true; emit('silo', { type: o.type }); if (S.silos.every(x => x.full)) { S.done = true; emit('win', {}); } } }
      }
    }
  }

  /* ── барон ── */
  let plowAcc = 0, sprayAcc = 0;
  function hero(dt) {
    const g = height(b.x, b.z, true); b.h = g.h; b.gx = g.gx; b.gz = g.gz; b.deep = smooth(C.DEEP0, C.DEEP1, b.h);
    const fins = 1 + U.fins.k * S.up.fins, V = lerp(C.RUN, C.SWIM, b.deep) * fins * (b.air > 0 ? 1.18 : 1), A = lerp(C.ACC_RUN, C.ACC_SWIM, b.deep) * (b.air > 0 ? .7 : 1), m = Math.hypot(S.in.x, S.in.z), q = m > 1 ? 1 / m : 1;
    const wx = S.in.x * q * V, wz = S.in.z * q * V, ox = b.vx, oz = b.vz; let dx = wx - b.vx, dz = wz - b.vz; const dl = Math.hypot(dx, dz), st1 = A * dt; if (dl > st1) { dx *= st1 / dl; dz *= st1 / dl; } b.vx += dx; b.vz += dz;
    if (b.air <= 0 && m > .05) { b.vx -= clamp(b.gx, -1, 1) * C.SLOPE_PUSH * dt * .6; b.vz -= clamp(b.gz, -1, 1) * C.SLOPE_PUSH * dt * .6; }
    b.x = clamp(b.x + b.vx * dt, C.X0 + C.WALL, X1 - C.WALL); b.z = clamp(b.z + b.vz * dt, C.Z0 + C.WALL, Z1 - C.WALL);
    for (const f of S.finds) if (!f.got && f.boom && b.air <= 0) { const ex = b.x - f.x, ez = b.z - f.z, d = Math.hypot(ex, ez), r = f.r + .35; if (d < r && d > .001) { b.x = f.x + ex / d * r; b.z = f.z + ez / d * r; } }
    b.speed = Math.hypot(b.vx, b.vz);
    if (b.speed > .35) { const d = Math.atan2(b.vx, b.vz), e = Math.atan2(Math.sin(d - b.dir), Math.cos(d - b.dir)), w = e * (1 - Math.exp(-dt * 13)); b.dir += w; b.turn = lerp(b.turn, w / dt, .2); } else b.turn *= .85;
    const feet = Math.max(0, b.h - C.SINK); b.y += (feet - b.y) * (1 - Math.exp(-dt * (feet > b.y ? 13 : 9)));

    if (b.air <= 0) plow(dt, b.x, b.z, b.vx, b.vz, b.y); else plowAcc = sprayAcc = 0;

    // бомбочка
    b.cd = Math.max(0, b.cd - dt);
    if (S.in.bomb) { S.in.bomb = false; if (b.air <= 0 && b.cd <= 0) { b.air = C.JUMP_T; S.lean.vy += 2.6; emit('jump', {}); S.stat.bombs++; } else if (b.air <= 0) emit('denied', {}); }
    if (b.air > 0) { b.air -= dt; const k = 1 - Math.max(0, b.air) / C.JUMP_T, e = k < .55 ? 1 - Math.pow(1 - k / .55, 2) : 1 - Math.pow((k - .55) / .45, 2.4); b.jump = e * C.JUMP_H; if (b.air <= 0) { b.air = 0; b.jump = 0; b.cd = bombCd(); boom(); } }

    // башня качается от рывков
    const l = S.lean, ax = (b.vx - ox) / dt, az = (b.vz - oz) / dt, H = .25 + S.tower.length / C.PER_LAYER * C.T; l.vx += (-ax * .055 * H - l.x * 62 - l.vx * 5.2) * dt; l.vz += (-az * .055 * H - l.z * 62 - l.vz * 5.2) * dt; l.x = clamp(l.x + l.vx * dt, -.42, .42); l.z = clamp(l.z + l.vz * dt, -.42, .42);
    l.vy += (-l.y * 190 - l.vy * 13) * dt; l.y += l.vy * dt; if (l.y < -.05) { l.y = -.05; l.vy = Math.abs(l.vy) * .3; } l.y = Math.min(l.y, .6);
  }
  /* Тело раздвигает монеты: ложбина под телом, валик по бокам и сзади, брызги у груди */
  function plow(dt, x, z, ux, uz, y, spray = 1) {
    const sp = Math.hypot(ux, uz), hh = height(x, z); if (hh < .04 || sp < .3) { plowAcc = sprayAcc = 0; return; }
    const k = sp / C.SWIM, deep = smooth(C.DEEP0, C.DEEP1, hh), fx = ux / sp, fz = uz / sp, lim = y + .24; plowAcc = Math.min(plowAcc + C.PLOW * k * dt, 12); sprayAcc = Math.min(sprayAcc + C.SPRAY * spray * k * deep * dt, 4);
    for (let tr = 0; plowAcc >= 1 && tr < 24; tr++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * C.BODY, c = cellAt(x + fx * .16 + Math.cos(a) * r, z + fz * .16 + Math.sin(a) * r); if (n[c] < 1 || S.base[c] + n[c] * C.DH < lim) continue;
      const side = rnd() < .5 ? -1 : 1, back = rnd() * .55 - .1, out = .62 + rnd() * .3, to = cellAt(x - fx * back - fz * side * out, z - fz * back + fx * side * out); if (to === c) continue; const id = takeAt(c, n[c] - 1); S.hop[id] = .1 + rnd() * .16 * k; push(to, id); plowAcc--; }
    while (sprayAcc >= 1) { sprayAcc--; const side = rnd() < .5 ? -1 : 1, X = x + fx * .45 - fz * side * .25, Z = z + fz * .45 + fx * side * .25, c = cellAt(X, Z); if (!n[c] || air.size > 700) continue; const id = takeAt(c, n[c] - 1); toss(id, X, height(X, Z) + .05, Z, -fz * side * (1 + rnd() * 1.5) + ux * .45, 1.9 + rnd() * 2.1, fx * side * (1 + rnd() * 1.5) + uz * .45); }
  }
  S.plow = plow;
  /* Всплеск для заставки: до max монет из круга R вверх со скоростью up, наружу — out */
  S.splash = (x, z, R, max, up, out = 1) => { let q = 0; for (const [i, j, d] of ring) { if (d > R || q >= max) break; const I = Math.floor((x - C.X0) / C.CELL) + i, J = Math.floor((z - C.Z0) / C.CELL) + j; if (I < 0 || J < 0 || I >= C.NX || J >= C.NZ) continue; const c = J * C.NX + I, w = 1 - d / R; for (let m = Math.min(n[c], Math.ceil(1 + w * 6)); m > 0 && q < max; m--, q++) { const id = takeAt(c, n[c] - 1), X = C.X0 + (I + rnd()) * C.CELL, Z = C.Z0 + (J + rnd()) * C.CELL, dx = X - x, dz = Z - z, l = Math.hypot(dx, dz) + .05, s = out * (.6 + rnd() * 1.8); toss(id, X, height(X, Z) + .06, Z, dx / l * s, up * (.45 + w * .6) * (.6 + rnd() * .6), dz / l * s); } } return q; };
  S.setBase = v => { for (let c = 0; c < NC; c++) { S.base[c] = v; S.fresh[c] = 1; } };          // уровень «моря» под столбиками; высота догоняет плавно
  function boom() {
    const R = bombR(), max = C.BOMB_MAX + U.bomb.max * S.up.bomb, ci = Math.floor((b.x - C.X0) / C.CELL), cj = Math.floor((b.z - C.Z0) / C.CELL); let q = 0, caught = 0;
    for (const [i, j, d] of ring) {
      if (d > R || q >= max) break; const I = ci + i, J = cj + j; if (I < 0 || J < 0 || I >= C.NX || J >= C.NZ) continue; const c = J * C.NX + I, w = 1 - d / R; let m = Math.min(n[c], Math.ceil(1 + w * 6.5));
      while (m-- > 0 && q < max) {
        // монета нужного сорта взлетает первой, даже если лежала чуть глубже
        let lev = n[c] - 1; for (let l = n[c] - 1; l >= Math.max(0, n[c] - 5); l--) if (type[stack[c * C.MAXH + l]] === S.active) { lev = l; break; }
        const id = takeAt(c, lev), x = C.X0 + (I + rnd()) * C.CELL, z = C.Z0 + (J + rnd()) * C.CELL, dx = x - b.x, dz = z - b.z, dd = Math.hypot(dx, dz) + .05, sp = .7 + rnd() * 1.7; if (type[id] === S.active) caught++;
        toss(id, x, height(x, z) + .06, z, dx / dd * sp, 2.6 + w * 3.6 * (.55 + rnd() * .6), dz / dd * sp); q++;
      }
    }
    b.vx *= .25; b.vz *= .25; S.lean.vy -= 3; emit('boom', { n: q, deep: b.deep, x: b.x, z: b.z, r: R, caught });
    for (const f of S.finds) if (!f.got && f.boom && Math.hypot(f.x - b.x, f.z - b.z) < R + f.r * .6) open(f);
  }

  /* ── находки ── */
  function open(f) { f.got = true; emit('find', { id: f.id, x: f.x, z: f.z, n: f.n }); S.splash(f.x, f.z, 1.7, 190, 3.4, 2.4);   // монеты в стороны — вещь на виду
    for (const id of f.coins) { const a = rnd() * 6.283, r = rnd() * .3; toss(id, f.x + Math.cos(a) * r, .7 + rnd() * .3, f.z + Math.sin(a) * r, Math.cos(a) * (.4 + rnd() * 2.2), 4 + rnd() * 4.5, Math.sin(a) * (.4 + rnd() * 2.2)); } }
  function findsStep() {
    for (const f of S.finds) { if (f.got) continue; const hh = height(f.x, f.z); if (!f.seen && hh < f.h * .8) { f.seen = true; emit('seen', { id: f.id, x: f.x, z: f.z, n: f.n }); } if (b.air <= 0 && hh < f.h * .62 && Math.hypot(f.x - b.x, f.z - b.z) < f.r + .55) open(f); /* откопал и подошёл — открылось; бомбочка открывает и под монетами */ }
  }

  /* ── сорт магнита ── */
  S.select = k => { if (k === S.active || !S.siloOf(k) || S.siloOf(k).full) return false; S.active = k; emit('switch', { type: k }); return true; };
  function auto() { if (S.left[S.active] > 0) return; if (S.tower.length + S.flying && S.L.order.every(k => k === S.active || S.left[k] <= 0)) return; const nx = S.L.order.find(k => S.left[k] > 0); if (nx !== undefined && nx !== S.active) { S.active = nx; emit('switch', { type: nx, auto: true }); } }
  S.setUp = k => { S.up[k]++; emit('up', { id: k, level: S.up[k] }); };
  /* Сколько монет каждого сорта у магнита под рукой — подсказка на медальонах */
  S.near = out => { out.fill(0); const ci = Math.floor((b.x - C.X0) / C.CELL), cj = Math.floor((b.z - C.Z0) / C.CELL), R = magR(); for (const [i, j, d] of ring) { if (d > R) break; const I = ci + i, J = cj + j; if (I < 0 || J < 0 || I >= C.NX || J >= C.NZ) continue; const c = J * C.NX + I; for (let l = Math.max(0, n[c] - C.SHOW); l < n[c]; l++) out[type[stack[c * C.MAXH + l]]]++; } return out; };

  /* Служебное для заставки: пруд ровной глубины, дождь монет, взрыв */
  S.toss = (id, ...a) => toss(id, ...a); S.push = push; S.takeAt = takeAt; S.wake = wake; S.settleAll = settleAll; S.mark = mark;

  S.step = () => {
    const dt = DT; S.t += dt; if (!S.done && !opt.idle) S.time += dt;
    if (!opt.idle) hero(dt); if (!opt.idle && !opt.noMagnet) { magnet(dt); deposit(dt); findsStep(); auto(); }
    fly(dt); const m = slide(C.SLIDES); if (m > 25) emit('avalanche', { n: m });
    for (let c = 0; c < NC; c++) { const t = S.base[c] + n[c] * C.DH, d = t - hv[c]; if (d > .0015 || d < -.0015) { hv[c] += d * .2; mark(c); } else if (d) hv[c] = t; }
  };
  return S;
}

/* Пруд для заставки: море чистого золота глубиной depth и запас монет для дождя из труб. Барона ведёт режиссёр, ядро только двигает монеты. */
export const createPool = ({ depth = .55, n = 7, spare = [[COPPER, 420], [SILVER, 320], [EMERALD, 90], [RUBY, 90], [GOLD, 200]], seed = 3 } = {}) =>
  createCore({ seed, start: [0, 0], order: [GOLD], silos: { [GOLD]: 'n' }, mix: [1, 0, 0, 0, 0], heaps: [], scatter: 0, finds: [], pool: { depth, n }, spare }, {}, { idle: true, noMagnet: true });
