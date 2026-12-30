/* Ядро разборки: ковёр монет, лоток на несколько штук, колбы у стен. Без three.js — его же гоняют sim.mjs и test.mjs.
   Каждая монета настоящая: лежит на соседках, её берут по одной, несут на лотке и кладут в свою колбу. Проиграть нельзя. */
import { HALL as H, TYPES, SPOTS, FINDS } from './cfg.js';

export const DT = 1 / 60;
export const FLOOR = 0, LIFT = 1, TRAY = 2, POUR = 3, DONE = 4;           // лежит, летит на лоток, на лотке, летит в колбу, в колбе
const TAU = Math.PI * 2, R = H.R, SX = [0], SZ = [0]; for (let k = 0; k < 8; k++) { SX.push(Math.cos(k / 8 * TAU) * R * .94); SZ.push(Math.sin(k / 8 * TAU) * R * .94); }
const LS = 4 * (R * .94) ** 2;                                           // Σx² по восьми точкам кромки
export const thick = t => t > 2 ? H.T * 1.5 : H.T;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ang = a => Math.atan2(Math.sin(a), Math.cos(a));
export function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* Плавный шум −1…1: сорта ложатся пятнами, а не ровной крупой */
function patches(rnd, cell) { const n = 24, g = Float32Array.from({ length: n * n }, () => rnd() * 2 - 1), at = (i, j) => g[((j % n + n) % n) * n + (i % n + n) % n]; return (x, z) => { x /= cell; z /= cell; const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }; }

export function createHall(L, saved = null) {
  const N = L.n, rnd = mulberry32(L.seed), S = { L, N, ev: [], time: 0, sorted: 0, trips: 0, done: false };
  const x = S.x = new Float32Array(N), z = S.z = new Float32Array(N), y = S.y = new Float32Array(N), gx = S.gx = new Float32Array(N), gz = S.gz = new Float32Array(N), a = S.a = new Float32Array(N), type = S.type = new Uint8Array(N), st = S.st = new Uint8Array(N), t = S.t = new Float32Array(N), cover = S.cover = new Float32Array(N), slot = S.slot = new Int16Array(N).fill(-1);
  S.fresh = new Uint8Array(N).fill(1);                                    // у монеты новое место — художнику пора догнать
  const [X0, X1, Z0, Z1] = H.AREA, C = R * 2, GX = Math.ceil((X1 - X0) / C) + 2, GZ = Math.ceil((Z1 - Z0) / C) + 2, grid = Array.from({ length: GX * GZ }, () => []), cell = (px, pz) => clamp(((pz - Z0) / C | 0) + 1, 0, GZ - 1) * GX + clamp(((px - X0) / C | 0) + 1, 0, GX - 1);
  const giant = S.giant = L.giant ? { ...L.giant, h: H.GIANT_T, open: false } : null;
  S.finds = (L.finds || []).map((f, n) => { const q = FINDS[f.id]; return { ...f, n, r: q.r, h: q.h, st: 0, shelf: H.SHELVES[n] }; });   // 0 — засыпан, 1 — в руках, 2 — на постаменте
  S.silos = Object.entries(L.silos).map(([k, s]) => ({ type: +k, x: SPOTS[s][0], z: SPOTS[s][1], total: 0, got: 0, coming: 0, full: false })); const siloOf = S.siloOf = k => S.silos.find(s => s.type === k);

  /* ── укладка: монета ложится на то, что под ней, по девяти точкам; порядок укладки — порядок слоёв ── */
  const HK = new Float32Array(9);
  function near(px, pz, f) { const c = cell(px, pz), i0 = c % GX, j0 = c / GX | 0; for (let j = Math.max(0, j0 - 1); j <= Math.min(GZ - 1, j0 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(GX - 1, i0 + 1); i++) for (const id of grid[j * GX + i]) f(id); }
  function rest(i, px, pz, out) {
    HK.fill(0); if (giant && Math.hypot(px - giant.x, pz - giant.z) < giant.r + R) for (let k = 0; k < 9; k++) if (Math.hypot(px + SX[k] - giant.x, pz + SZ[k] - giant.z) < giant.r) HK[k] = giant.h;
    near(px, pz, b => { if (b >= i || st[b] !== FLOOR) return; const dx = px - x[b], dz = pz - z[b]; if (dx * dx + dz * dz > 4 * R * R) return; const top = y[b] + thick(type[b]) / 2; for (let k = 0; k < 9; k++) { const ux = dx + SX[k], uz = dz + SZ[k]; if (ux * ux + uz * uz < R * R) { const h = top + gx[b] * ux + gz[b] * uz; if (h > HK[k]) HK[k] = h; } } });
    let mx = 0, mz = 0; for (let k = 1; k < 9; k++) { mx += HK[k] * SX[k]; mz += HK[k] * SZ[k]; } mx /= LS; mz /= LS; const s = Math.hypot(mx, mz); if (s > H.SLOPE) { mx *= H.SLOPE / s; mz *= H.SLOPE / s; }
    let h = 0; for (let k = 0; k < 9; k++) h = Math.max(h, HK[k] - mx * SX[k] - mz * SZ[k]); out.y = h; out.gx = mx; out.gz = mz; return out;
  }
  const O = { y: 0, gx: 0, gz: 0 };
  function lay(i) { rest(i, x[i], z[i], O); const ny = O.y + thick(type[i]) / 2, d = Math.abs(ny - y[i]) + Math.abs(O.gx - gx[i]) * R + Math.abs(O.gz - gz[i]) * R; y[i] = ny; gx[i] = O.gx; gz[i] = O.gz; return d; }
  function shade(i) { let m = 0; near(x[i], z[i], b => { if (b <= i || st[b] !== FLOOR) return; const dx = x[i] - x[b], dz = z[i] - z[b]; if (dx * dx + dz * dz > 4 * R * R) return; for (let k = 0; k < 9; k++) { const ux = dx + SX[k], uz = dz + SZ[k]; if (ux * ux + uz * uz < R * R) m |= 1 << k; } }); let n = 0; for (let k = 0; k < 9; k++) n += m >> k & 1; cover[i] = n / 9; }
  /* сняли монету — всё, что на ней лежало, оседает по цепочке */
  const Q = new Set(); function settle(from) { Q.clear(); const push = i => near(x[i], z[i], b => { if (b > i && st[b] === FLOOR && Math.hypot(x[b] - x[i], z[b] - z[i]) < 2 * R) Q.add(b); }); near(x[from], z[from], b => { if (st[b] === FLOOR) shade(b), S.fresh[b] = 1; }); push(from); let g = 0; while (Q.size && g++ < 400) { let i = N; for (const q of Q) if (q < i) i = q; Q.delete(i); const d = lay(i); S.fresh[i] = 1; if (d > .002) push(i); } }

  /* ── раскладка зала ── */
  const blocked = (px, pz, m = 0) => { for (const s of S.silos) if (Math.hypot(px - s.x, pz - s.z) < H.SILO_R + R + m) return true; for (const f of S.finds) if (Math.hypot(px - f.x, pz - f.z) < f.r + R * .8) return true; return Math.hypot(px - L.start[0], pz - L.start[1]) < .5; };
  { const w = L.mix, pt = w.map(() => patches(rnd, 2.6)), dn = L.dunes || [], sum = dn.reduce((q, d) => q + d.n, 0), dc = { x: 0, z: 0 }; let di = 0, dl = dn.length ? dn[0].n : 0;
    for (let i = 0; i < N; i++) {
      let bx = 0, bz = 0, bh = 1e9; const dune = i >= N - sum;
      for (let k = 0, m = 0; k < (dune ? 3 : 8) && m < 200; m++) {
        if (dune) { const d = dn[di], q = Math.sqrt(rnd()) * (.35 + .65 * rnd()) * d.r, v = rnd() * TAU; dc.x = clamp(d.x + Math.cos(v) * q, X0, X1); dc.z = clamp(d.z + Math.sin(v) * q, Z0, Z1); } else { dc.x = X0 + rnd() * (X1 - X0); dc.z = Z0 + rnd() * (Z1 - Z0); }
        if (blocked(dc.x, dc.z)) continue; k++; const h = rest(i, dc.x, dc.z, O).y + Math.hypot(O.gx, O.gz) * .12 - (giant && Math.hypot(dc.x - giant.x, dc.z - giant.z) < giant.r + R ? giant.h + .012 : 0); if (h < bh) { bh = h; bx = dc.x; bz = dc.z; } }
      if (dune && --dl <= 0 && di < dn.length - 1) dl = dn[++di].n;
      x[i] = bx; z[i] = bz; a[i] = rnd() * TAU; let s = 0; const p = w.map((v, k) => { const q = v ? v * Math.exp(2.1 * pt[k](bx, bz)) : 0; s += q; return q; }); let r = rnd() * s, k = 0; while (k < 4 && (r -= p[k]) > 0) k++; while (!w[k]) k = (k + 1) % 5; type[i] = k; siloOf(k).total++; lay(i); grid[cell(bx, bz)].push(i);
    } for (let i = 0; i < N; i++) shade(i); }

  /* ── барон, лоток ── */
  const P = S.p = { x: L.start[0], z: L.start[1], y: 0, yaw: 0, vx: 0, vz: 0, v: 0, walked: 0 }, IN = S.in = { f: 0, s: 0, turn: 0 };
  S.tray = []; S.carry = -1; S.goal = null; let nextTake = 0, nextPour = 0, run = 0, pure = -1, pureN = 0, pouring = null, idle = 0;
  const capAt = n => { let c = L.cap; for (const m of H.STEPS) if (n >= m) c++; return Math.min(H.CAP_MAX, c); }; S.ad = false; S.cap = () => capAt(S.sorted) + (S.ad ? H.CAP_AD : 0); /* гнёзда 0…11 открываются за монеты, 12…15 — за рекламу */ S.open = k => k < H.CAP_MAX ? k < capAt(S.sorted) : S.ad; S.need = k => k < H.CAP_MAX && k >= L.cap ? H.STEPS[k - L.cap] : 0;
  S.addSlots = () => { if (S.ad) return false; S.ad = true; ev('cap', { cap: S.cap(), ad: true }); return true; }; S.nextStep = () => { for (const m of H.STEPS) if (S.sorted < m && L.cap + H.STEPS.indexOf(m) < H.CAP_MAX) return m; return 0; };
  S.left = k => { const s = siloOf(k); return s ? s.total - s.got : 0; }; S.onTray = k => S.tray.reduce((n, i) => n + (type[i] === k), 0);
  const ev = (k, o) => S.ev.push({ k, ...o }), freeSlot = () => { for (let k = 0; k < H.CAP_MAX + H.CAP_AD; k++) if (S.open(k) && !S.tray.some(i => slot[i] === k)) return k; return 0; };
  S.dist = (px, pz) => Math.hypot(px - P.x, pz - P.z);
  S.full = () => S.tray.length >= S.cap();

  /* взять одну монету: ближе вытянутой руки и пока на лотке есть место */
  S.take = i => {
    if (S.done || S.carry >= 0 || st[i] !== FLOOR || S.time < nextTake) return 0; if (S.dist(x[i], z[i]) > H.REACH) return 0; if (S.full()) { ev('nospace'); nextTake = S.time + .4; return -1; }
    nextTake = S.time + H.TAKE_DT; st[i] = LIFT; t[i] = 0; slot[i] = freeSlot(); const same = S.tray.length === 0 || S.tray.every(q => type[q] === type[i]); S.tray.push(i); settle(i); run = same ? S.tray.length : 0; ev('take', { i, type: type[i], n: S.tray.length, same }); if (S.full()) ev('full'); return 1;
  };
  /* что возьмёт кнопка: монета ближе всех к точке, куда смотрим, — в пределах руки и перед глазами; k ≥ 0 — только этот сорт, keep — прошлая цель, чтобы не прыгала */
  S.aim = (pitch, k = -1, keep = -1) => {
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), l = clamp(H.EYE / Math.tan(Math.max(.05, -pitch)), .9, H.REACH - .9), ax = P.x + fx * l, az = P.z + fz * l; let b = -1, bv = 1e9; const on = new Set(S.tray.map(i => type[i]));
    for (let i = 0; i < N; i++) { if (st[i] !== FLOOR || (k >= 0 && type[i] !== k) || cover[i] > .6) continue; const dx = x[i] - P.x, dz = z[i] - P.z, d = Math.hypot(dx, dz); if (d > H.REACH - .02 || dx * fx + dz * fz < d * .62) continue; const v = Math.hypot(x[i] - ax, z[i] - az) - (on.has(type[i]) ? .3 : 0) - (i === keep ? .12 : 0); if (v < bv) { bv = v; b = i; } } return b;
  };
  /* находка: сначала разобрать монеты вокруг, потом нести двумя руками на свой постамент */
  S.around = f => { let n = 0; near2(f.x, f.z, f.r + H.FIND_CLEAR, () => { n++; }); return n; };
  function near2(px, pz, r, fn) { for (let i = 0; i < N; i++) if (st[i] === FLOOR && Math.hypot(x[i] - px, z[i] - pz) < r) fn(i); } S.near = near2;
  S.takeFind = n => { const f = S.finds[n]; if (!f || f.st || S.carry >= 0 || S.dist(f.x, f.z) > H.REACH + f.r) return 0; const m = S.around(f); if (m) { ev('buried', { n, m }); return -1; } f.st = 1; S.carry = n; ev('lift', { n, id: f.id }); return 1; };

  /* ── куда идти самому: монета, колба, находка, постамент, точка; любое движение игрока отменяет ── */
  S.go = g => { S.goal = g ? { t: 0, stuck: 0, ...g } : null; };
  function target(g) { if (g.kind === 'coin') return st[g.i] === FLOOR ? [x[g.i], z[g.i], H.REACH - .75] : null; if (g.kind === 'silo') { const s = S.silos[g.n]; return [s.x, s.z, H.POUR_R - .35]; } if (g.kind === 'find') { const f = S.finds[g.n]; return f.st ? null : [f.x, f.z, f.r + 1.15]; } if (g.kind === 'shelf') { const f = S.finds[g.n]; return f.st !== 1 ? null : [f.shelf[0], f.shelf[1], H.SHELF_R - .3]; } if (g.kind === 'look') return [g.x, g.z, 99]; return [g.x, g.z, .25]; }
  /* на прямой до цели стоит находка или колба — целимся по касательной и обходим её с одной стороны */
  function around(g, dx, dz, d) {
    let hit = null, hp = d; const see = (ox, oz, r0) => { const ex = ox - P.x, ez = oz - P.z, p = (ex * dx + ez * dz) / d, l = (ex * dz - ez * dx) / d, rr = r0 + .14; if (p > 0 && p < hp && Math.abs(l) < rr) { hp = p; hit = { ex, ez, rr, l, ox, oz }; } };
    for (const q of S.silos) if (g.kind !== 'silo' || S.silos[g.n] !== q) see(q.x, q.z, H.SILO_R + .62); for (const q of S.finds) if (!q.st && !(g.kind === 'find' && g.n === q.n)) see(q.x, q.z, q.r + .4); if (!hit) { g.by = null; return Math.atan2(-dx, -dz); }
    if (!g.by || g.by[0] !== hit.ox || g.by[1] !== hit.oz) { const wall = Math.abs(hit.ox) > 4.5 ? (Math.sign(hit.ox) * dz > 0 ? 1 : -1) : 0; g.by = [hit.ox, hit.oz, wall || (hit.l > 0 ? 1 : -1)]; } return Math.atan2(-hit.ex, -hit.ez) - g.by[2] * Math.asin(Math.min(1, hit.rr / Math.hypot(hit.ex, hit.ez)));
  }
  function pilot() {
    const g = S.goal, q = target(g); if (!q) { S.goal = null; return; } const dx = q[0] - P.x, dz = q[1] - P.z, d = Math.hypot(dx, dz), far = d > q[2], e = ang((far ? around(g, dx, dz, d) : Math.atan2(-dx, -dz)) - P.yaw); g.t += DT;
    const w = clamp(e * 5.5, -H.TURN, H.TURN); P.yaw += w * DT; IN.f = far ? clamp(Math.cos(e) * 1.25, 0, 1) * clamp((d - q[2]) * 2.2 + .25, 0, 1) : 0; if (far && P.v < .3 && Math.abs(e) < .5) g.stuck += DT; else g.stuck = 0;
    if ((!far && Math.abs(e) < .16) || g.stuck > .5 || g.t > 9) { S.goal = null; IN.f = 0; if (!far) { if (g.kind === 'coin') S.take(g.i); if (g.kind === 'find') S.takeFind(g.n); } ev('arrive', { kind: g.kind, ok: !far }); }
  }
  function walk() {
    const auto = !!S.goal; if (auto && (Math.abs(IN.f) > .15 || Math.abs(IN.s) > .15 || Math.abs(IN.turn) > .15)) S.goal = null; let f = IN.f, s = IN.s; if (S.goal) { pilot(); f = IN.f; s = 0; IN.f = 0; } else P.yaw += IN.turn * H.TURN * DT;
    const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const c = Math.cos(P.yaw), n = Math.sin(P.yaw), sp = H.WALK * (S.carry >= 0 ? .8 : 1), k = 1 - Math.exp(-DT * (l > .05 ? 9 : 13)); P.vx += ((-n * f + c * s) * sp - P.vx) * k; P.vz += ((-c * f - n * s) * sp - P.vz) * k; const x0 = P.x, z0 = P.z; P.x += P.vx * DT; P.z += P.vz * DT;
    const push = (ox, oz, r) => { const dx = P.x - ox, dz = P.z - oz, d = Math.hypot(dx, dz) || .001; if (d < r) { P.x = ox + dx / d * r; P.z = oz + dz / d * r; } }; for (const q of S.silos) push(q.x, q.z, H.SILO_R + .62); for (const q of S.finds) if (!q.st) push(q.x, q.z, q.r + .4);
    P.x = clamp(P.x, H.WALK_AREA[0], H.WALK_AREA[1]); P.z = clamp(P.z, H.WALK_AREA[2], H.WALK_AREA[3]); P.v = Math.hypot(P.x - x0, P.z - z0) / DT; P.walked += P.v * DT;
    const gh = giant && Math.hypot(P.x - giant.x, P.z - giant.z) < giant.r + .1 ? giant.h : 0; let hh = gh; near(P.x, P.z, i => { if (st[i] === FLOOR && Math.hypot(x[i] - P.x, z[i] - P.z) < R) hh = Math.max(hh, y[i]); }); P.y += (hh - P.y) * (1 - Math.exp(-DT * 9));
  }
  const facing = (px, pz, lim) => Math.abs(ang(Math.atan2(-(px - P.x), -(pz - P.z)) - P.yaw)) < lim; S.facing = facing;
  /* подошёл к колбе лицом — монеты её сорта сами прыгают с лотка по одной */
  function pour() {
    let s = null; if (S.carry < 0) for (const q of S.silos) if (S.dist(q.x, q.z) < H.POUR_R && facing(q.x, q.z, H.POUR_A) && S.tray.some(i => type[i] === q.type && st[i] === TRAY)) s = q;
    if (!s) { if (pouring && S.time > nextPour + .25) { ev('poured', { type: pouring.type, n: pureN, pure: pure === 1 && pureN >= H.PURE, left: S.tray.length }); pouring = null; } return; }
    if (pouring !== s) { pouring = s; pureN = 0; pure = S.tray.every(i => type[i] === s.type) ? 1 : 0; nextPour = Math.max(nextPour, S.time + .12); S.trips++; ev('pour', { type: s.type }); }
    if (S.time < nextPour) return; let b = -1; for (const i of S.tray) if (type[i] === s.type && st[i] === TRAY && (b < 0 || slot[i] > slot[b])) b = i; if (b < 0) return; S.tray.splice(S.tray.indexOf(b), 1); st[b] = POUR; t[b] = 0; s.coming++; pureN++; nextPour = S.time + Math.max(H.POUR_DT * .55, H.POUR_DT * (1 - pureN * .035)); ev('toss', { i: b, type: s.type, n: pureN });
  }
  function land(i) {
    const s = siloOf(type[i]), c0 = S.cap(); st[i] = DONE; s.coming--; s.got++; S.sorted++; ev('drop', { i, type: s.type, got: s.got, total: s.total }); if (S.cap() > c0) ev('cap', { cap: S.cap() });
    if (s.got >= s.total && !s.full) { s.full = true; ev('silo', { type: s.type }); } if (S.sorted >= N) { ev('allcoins'); if (!giant) finish(); } check();
  }
  const check = () => { if (!S.done && S.sorted >= N && S.finds.every(f => f.st === 2) && giant && !giant.open) { giant.open = true; ev('giant'); } };
  const finish = () => { if (!S.done) { S.done = true; ev('win'); } }; S.finish = finish;
  function shelf() { if (S.carry < 0) return; const f = S.finds[S.carry]; if (S.dist(f.shelf[0], f.shelf[1]) < H.SHELF_R && facing(f.shelf[0], f.shelf[1], .7)) { f.st = 2; S.carry = -1; S.goal = null; ev('placed', { n: f.n, id: f.id }); check(); } }

  S.fly = new Set(); const T = H;
  S.step = () => {
    S.time += DT; walk(); shelf(); pour();
    for (const i of S.tray) if (st[i] === LIFT && (t[i] += DT / T.LIFT_T) >= 1) { st[i] = TRAY; ev('seat', { i, type: type[i], n: S.tray.length }); }
    if (S.silos.some(s => s.coming)) for (let i = 0; i < N; i++) if (st[i] === POUR && (t[i] += DT / T.POUR_T) >= 1) land(i);
    idle = P.v < .1 ? idle + DT : 0; S.idle = idle;
  };
  /* где гуще всего лежит несобранное — туда и посмотреть после колбы; k ≥ 0 — только этот сорт */
  S.thick = (k = -1) => { let best = null, bs = -1; for (let q = 0; q < 40; q++) { const px = X0 + (q % 5 + .5) / 5 * (X1 - X0), pz = Z0 + ((q / 5 | 0) + .5) / 8 * (Z1 - Z0); let n = 0; near2(px, pz, 1.3, i => { if (k < 0 || type[i] === k) n++; }); if (!n) continue; const v = Math.min(n, 16) / (3 + S.dist(px, pz)); if (v > bs) { bs = v; best = { x: px, z: pz, n }; } } return best; };
  /* луч из глаз: какая монета под пальцем. tol — промах, который прощаем */
  S.pick = (ox, oy, oz, dx, dy, dz, tol = .1, maxD = H.REACH, k = -1) => {   // k ≥ 0 — только этот сорт и только не заваленные
    let b = -1, bt = 1e9, m = -1, md = tol; for (let i = 0; i < N; i++) { if (st[i] !== FLOOR || (k >= 0 && (type[i] !== k || cover[i] > .6))) continue; const cx = x[i] - P.x, cz = z[i] - P.z; if (cx * cx + cz * cz > maxD * maxD) continue;
      const rx = x[i] - ox, ry = y[i] + thick(type[i]) / 2 - oy, rz = z[i] - oz, nx = -gx[i], nz = -gz[i], q = nx * dx + dy + nz * dz; if (q > -.02) continue; const w = (nx * rx + ry + nz * rz) / q; if (w <= 0) continue; const e = Math.hypot(ox + dx * w - x[i], oz + dz * w - z[i]); if (e < R) { if (w < bt) { bt = w; b = i; } } else if (b < 0 && e - R < md) { md = e - R; m = i; } }
    return b >= 0 ? b : m; };

  /* ── сохранение долгой уборки ── */
  S.save = () => { const b = new Uint8Array(Math.ceil(N / 8)); for (let i = 0; i < N; i++) if (st[i] === DONE || st[i] === POUR) b[i >> 3] |= 1 << (i & 7); let s = ''; for (const v of b) s += String.fromCharCode(v); return { v: 2, seed: L.seed, n: N, b: btoa(s), tray: [...S.tray], finds: S.finds.map(f => f.st === 2 ? 2 : 0), time: Math.round(S.time), trips: S.trips, p: [+P.x.toFixed(2), +P.z.toFixed(2), +P.yaw.toFixed(2)], g: giant && giant.open ? 1 : 0, ad: S.ad ? 1 : 0 }; };
  function restore(d) {
    if (!d || d.v !== 2 || d.seed !== L.seed || d.n !== N || typeof d.b !== 'string') return false; let s; try { s = atob(d.b); } catch { return false; } if (s.length !== Math.ceil(N / 8)) return false;
    for (let i = 0; i < N; i++) if (s.charCodeAt(i >> 3) >> (i & 7) & 1) { st[i] = DONE; siloOf(type[i]).got++; S.sorted++; } S.ad = d.ad === 1; const c = S.cap(); for (const i of Array.isArray(d.tray) ? d.tray : []) if (Number.isInteger(i) && i >= 0 && i < N && st[i] === FLOOR && S.tray.length < c) { st[i] = TRAY; slot[i] = freeSlot(); S.tray.push(i); }
    for (let i = 0; i < N; i++) if (st[i] === FLOOR) lay(i); for (let i = 0; i < N; i++) if (st[i] === FLOOR) shade(i); S.finds.forEach((f, n) => { if (Array.isArray(d.finds) && d.finds[n] === 2) f.st = 2; }); for (const q of S.silos) q.full = q.got >= q.total; const num = (v, k) => Number.isFinite(v) ? v : k; S.time = Math.max(0, num(d.time, 0)); S.trips = Math.max(0, num(d.trips, 0) | 0); if (Array.isArray(d.p)) { P.x = clamp(num(d.p[0], P.x), H.WALK_AREA[0], H.WALK_AREA[1]); P.z = clamp(num(d.p[1], P.z), H.WALK_AREA[2], H.WALK_AREA[3]); P.yaw = num(d.p[2], 0); } nextTake = nextPour = S.time; check(); S.ev.length = 0; return true;
  }
  S.restored = restore(saved); return S;
}
