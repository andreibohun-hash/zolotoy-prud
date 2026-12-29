/* Сборка: загрузка, экраны, кадр, отклик на события ядра. */
import * as THREE from 'three';
import { CFG as C, LEVELS, TYPES, UPGRADES, GOLD } from './cfg.js';
import { createCore, createPool, DT, TOWER } from './core.js';
import { createStage } from './stage.js';
import { loadCoins, createCoins, GLOWS } from './coins.js';
import { createInput } from './input.js';
import { createFx } from './fx.js';
import * as stub from './stub.js';

const $ = id => document.getElementById(id), app = $('app'), canvas = $('c'), Q = new URLSearchParams(location.search), HASH = location.hash.slice(1);
const KEY = 'zolotoy-prud.v1', fresh0 = () => ({ level: 0, stars: [], best: [], up: { magnet: 0, tower: 0, fins: 0, bomb: 0 }, unlockAll: false, muted: false, seen: 0, bombs: 0, picks: 0 });
let save = fresh0(); try { const s = JSON.parse(localStorage.getItem(KEY)) || {}, int = (v, m) => Number.isInteger(v) ? Math.min(m, Math.max(0, v)) : 0; Object.assign(save, s); save.level = int(s.level, LEVELS.length - 1); for (const k of ['stars', 'best']) if (!Array.isArray(save[k])) save[k] = []; const u = s.up || {}; save.up = Object.fromEntries(UPGRADES.map(k => [k, int(u[k], C.UP_MAX)])); } catch { save = fresh0(); }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
const log = (kind, name, info = '') => console.log('[game] ' + JSON.stringify({ t: +(performance.now() / 1000).toFixed(3), kind, name, info: String(info) }));
/* Не доехал важный файл (слабая сеть, свежая выкладка) — один раз перезагрузиться; заглушка только если и это не помогло */
const RT = 'zolotoy-prud.retry', again = async why => { let n = 1; try { n = +sessionStorage.getItem(RT) || 0; sessionStorage.setItem(RT, n + 1); } catch {} if (n) return; log('event', 'retry', why); await new Promise(r => setTimeout(r, 900)); location.reload(); await new Promise(() => {}); };
const mod = async (path, names, alt) => { if (Q.has('stub')) return alt; try { const m = await import(path); for (const n of names) if (!m[n]) throw new Error('нет ' + n); return m; } catch (e) { await again(path); console.warn('заглушка вместо ' + path + ': ' + e.message); return alt; } };

let stage; try { stage = createStage(canvas, app); } catch (e) { $('load').textContent = 'Не удалось включить 3D-графику. Обнови страницу.'; throw e; }
const { scene, cam } = stage;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); store(); if (screen === 'play') go('pause'); }); canvas.addEventListener('webglcontextrestored', () => location.reload());   // запечённые текстуры пропали вместе с контекстом — проще начать заново
let core, coins, duck, vault, sound, ui, fx, input, cinema = null, props = null, silos = [], screen = 'boot', level = 0, scale = 1, want = 1, freeze = 0, acc = 0, last = 0, stars = 3, runUp = null, ftue = null, hot = false;
const prev = { x: 0, y: 0, z: 0, dir: 0, jump: 0 }, cur = { x: 0, y: 0, z: 0, dir: 0 }, V = new THREE.Vector3(), white = new THREE.Color('#fff2cf');

async function boot() {
  const [D, W, SN, UI, CN, PR] = await Promise.all([mod('./duck.js', ['loadDuck'], stub), mod('./vault.js', ['loadVault'], stub), mod('./sound.js', ['createSound'], stub), mod('./ui.js', ['createUI'], stub), mod('./cinema.js', ['createCinema'], null), mod('./props.js', ['loadProps'], null)]);
  const safe = async (f, alt) => { try { return await f(); } catch (e) { await again(e.message); console.warn(e); return alt(); } };
  sound = SN.createSound(); ui = UI.createUI($('ui'), cb);
  const [kit, v, d, p] = await Promise.all([loadCoins(stage.R), safe(() => W.loadVault({ renderer: stage.R }), () => stub.loadVault({ renderer: stage.R })), safe(() => D.loadDuck({ renderer: stage.R }), () => stub.loadDuck()), PR ? safe(() => PR.loadProps({ renderer: stage.R }), () => null) : null]);
  vault = v; duck = d; props = p; scene.add(vault.root); if (vault.exterior && !vault.exterior.root.parent) scene.add(vault.exterior.root); scene.add(duck.root); scene.environment = vault.envMap;
  const s = vault.sun; if (s) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); const c = s.shadow.camera; c.left = -7; c.right = 7; c.top = 8; c.bottom = -8; c.near = 1; c.far = 40; s.shadow.bias = -.0006; s.shadow.normalBias = .05; s.shadow.radius = 4; c.updateProjectionMatrix(); }
  coins = createCoins(stage, kit); fx = createFx(stage); input = createInput(canvas, app, { any: () => { sound.unlock(); if (screen === 'cinema' && cinema) cinema.skip && ui.skipTap && ui.skipTap(); }, bomb: () => { if (screen === 'play') core.in.bomb = true; }, pick, medal: (x, y) => { const m = ui.hitMedal(x, y); return m === undefined ? null : m; } });
  sound.setMuted(save.muted); addEventListener('resize', () => stage.resize()); addEventListener('orientationchange', () => setTimeout(() => stage.resize(), 140)); setInterval(() => stage.resize(), 800);
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') { store(); go('pause'); } });
  load(Math.min(save.level, LEVELS.length - 1)); if (CN) cinema = CN.createCinema({ THREE, stage, duck, vault, coins, sound, ui, fx, api: { get core() { return core; }, get silos() { return silos; }, get props() { return props; }, createPool, show: c => coins.attach(c || core), DT, buzz } });
  warm(); $('load').remove(); try { sessionStorage.removeItem(RT); } catch {} const m = HASH.match(/^(play|level)=?(\d)?/); if (/unlock/.test(HASH)) save.unlockAll = true; progress(); if (m) { if (m[2]) load(+m[2] - 1); go('play'); } else if (HASH && HASH !== 'unlock') go(HASH); else go(cinema ? 'title' : 'play'); requestAnimationFrame(frame); setInterval(() => { if (performance.now() - last > 200) tick(performance.now()); }, 100);
}
/* Первая отрисовка всего, что появится позже: рывок остаётся под экраном загрузки */
function warm() { for (let k = 0; k < 5; k++) fx.glint(0, 1, 0, GLOWS[k], .01); fx.ring(0, .1, 0, .01, white); fx.update(.01); cam.position.set(0, 9, 9); cam.lookAt(0, 0, 0); coins.update(.016, cam); stage.render(.016); }

function attach(c) { core = c; coins.attach(c); coins.setActive(c.active); }
function load(i) {
  level = i; const L = LEVELS[i]; later = { offers: 0, win: false, t: 0 }; for (const s of silos) { scene.remove(s.root); if (s.dispose) s.dispose(); } runUp = { ...save.up }; attach(createCore(L, runUp)); coins.pulse(0, -99);
  silos = core.silos.map(s => { const m = vault.makeSilo(s.type); m.root.position.set(s.x, 0, s.z); m.root.rotation.y = s.x < -5 ? Math.PI / 2 : s.x > 5 ? -Math.PI / 2 : 0; m.setFill(0, s.total); m.type = s.type; scene.add(m.root); return m; });
  if (vault.setMood) vault.setMood(L.mood, 1); coins.setMood(L.mood); if (props) props.setLevel(core.finds, scene); hot = false; stars = 3; acc = 0; scale = want = 1; const b = core.b; Object.assign(prev, { x: b.x, y: b.y, z: b.z, dir: b.dir, jump: 0 });
  ui.setLevel({ index: i, name: L.name, types: core.silos.map(s => ({ id: s.type, total: s.total })), best: save.best[i] || null }); stage.follow({ x: b.x, z: b.z, y: b.y, vx: 0, vz: 0, dist: C.CAM_DIST }, 0, true);
  ftue = { step: i === 0 && !save.bombs ? 'drag' : i === 1 && !save.picks ? 'pick' : null, t: 0, d: 0 };
}
/* Отложенное внутри попытки: пауза его останавливает, рестарт отменяет */
let later = { offers: 0, win: false, t: 0 };
function due(real) { if (screen !== 'play' || !(later.win || later.offers)) return; later.t -= real; if (later.t > 0) return; if (later.win) { later.win = false; later.offers = 0; go('outro'); } else { later.offers--; later.t = .5; offer(); } }
/* ── экраны ── */
function go(s) {
  const from = screen; screen = s; log('screen', s, 'level ' + (level + 1)); input.on = s === 'play'; input.release(); ui.hand({ mode: null }); want = s === 'choice' ? .06 : s === 'pause' ? 0 : 1;
  if (s === 'play' && cinema && cinema.stop) cinema.stop();
  if (vault.setPlay && s !== 'result') vault.setPlay(s === 'play' || s === 'choice' || s === 'pause');
  if (s === 'title') { ui.screen('title'); ui.hud(0); sound.music('title'); if (cinema) cinema.title(); }
  else if (s === 'cinema') { ui.screen('cinema'); ui.hud(0); (cinema ? cinema.intro(level) : Promise.resolve()).then(() => { if (screen === 'cinema') go('play'); }); }
  else if (s === 'play') { ui.screen('play'); ui.hud(1); sound.music(hot ? 'play_hot' : 'play'); duck.root.visible = true; }
  else if (s === 'outro') { ui.hud(0); (cinema ? cinema.outro(level) : new Promise(r => setTimeout(r, 1600))).then(() => { if (screen === 'outro') go('result'); }); }
  else if (s === 'result') { ui.screen('result'); ui.result(res); }
  else ui.screen(s); sound.duck(s === 'pause' ? 1 : 0);
}
let res = null, choice = [];
const cb = {
  onStart() { sound.unlock(); go(cinema ? 'cinema' : 'play'); }, onPick: id => pick(id), onNext() { load(Math.min(level + 1, LEVELS.length - 1)); go(cinema ? 'cinema' : 'play'); }, onRestart() { load(level); go('play'); },
  onPause(b) { go(b ? 'pause' : 'play'); }, onMute(b) { save.muted = b; sound.setMuted(b); store(); }, onSkip() { cinema && cinema.skip(); }, onUnlockAll(b) { save.unlockAll = b; store(); progress(); }, onReset() { const m = save.muted; save = fresh0(); save.muted = m; store(); progress(); load(0); go('title'); }, onLevel(i) { load(i); go(cinema ? 'cinema' : 'play'); }, onShop() {},
  onUpgrade(id) { if (screen !== 'choice' || !choice.includes(id)) return; core.setUp(id); sound.play('pick'); log('event', 'upgrade', id + ' ' + core.up[id]); go('play'); coins.pulse(core.b.x, core.b.z); },
  onSound: n => sound.play(n), log: (k, n) => log(k, n),
};
const progress = () => ui.setProgress && ui.setProgress({ levels: LEVELS.map((L, i) => ({ name: L.name, stars: save.stars[i] || 0, open: save.unlockAll || i <= save.level })), unlockAll: save.unlockAll, muted: save.muted });
function pick(id) { if (screen !== 'play') return; if (id < 0) id = core.silos[-id - 1] ? core.silos[-id - 1].type : -1; if (id < 0) return; save.picks++; if (core.select(id)) { if (ftue && ftue.step === 'pick') { ftue.step = null; ui.hand({ mode: null }); } } }

/* ── отклик на события ядра ── */
const snd = { coin: 0, drop: 0, clink: 0, run: 0, lastPick: 0, dropRun: 0 };
function events(now) {
  const b = core.b;
  for (const e of core.ev) switch (e.k) {
    case 'pick': { if (now - snd.lastPick > .5) snd.run = 0; snd.lastPick = now; snd.run++; if (now > snd.coin) { snd.coin = now + .034; sound.play('coin', { type: TYPES[e.type].key, pitch: Math.min(24, (snd.run / 7) | 0), v: .55 }); } if (Math.random() < .12) fx.glint(b.x + core.lean.x, core.towerTop(), b.z + core.lean.z, GLOWS[e.type], .45); break; }
    case 'drop': { const s = silos.find(x => x.type === e.type), o = core.siloOf(e.type); s.setFill(e.got, o.total); if (now > snd.drop) { snd.drop = now + .03; snd.dropRun++; sound.play('coin', { type: TYPES[e.type].key, pitch: Math.min(28, (snd.dropRun / 4) | 0), v: .7, pan: Math.sign(o.x) * .4 }); } if (Math.random() < .25) fx.emit(o.x + (Math.random() - .5) * .8, 1.75, o.z + (Math.random() - .5) * .8, 0, 1 + Math.random(), 0, .5, .12, GLOWS[e.type], 1.2, 3); break; }
    case 'clink': if (now > snd.clink) { snd.clink = now + .022; sound.play('coin', { type: TYPES[e.type].key, pitch: 4 + (Math.random() * 6 | 0), v: .28 }); } break;
    case 'pour': snd.dropRun = 0; silos.find(x => x.type === e.type).flash('ok'); buzz(8); break;
    case 'jump': sound.play('jump'); duck.play('bomb'); save.bombs++; buzz(8); break;
    case 'boom': { const y = core.height(e.x, e.z) + .15, big = Math.min(1, e.n / 120); sound.play('bomb', { v: .5 + big * .5 }); if (e.n > 20) sound.play('splash', { v: big }); stage.shake(.35 + big * .75); stage.kick(1); freeze = .045 + big * .03; fx.ring(e.x, y, e.z, e.r * 1.5, white, .42); fx.ring(e.x, y, e.z, e.r * 1.1, GLOWS[core.active], .55, .5); fx.burst(e.x, y, e.z, GLOWS[GOLD], 26 + big * 40, 3.4, .13); buzz(e.n > 20 ? [18, 30, 24] : 16); break; }
    case 'denied': sound.play('denied', { v: .4 }); break;
    case 'full': sound.play('tower_full'); buzz([10, 40, 10]); break;
    case 'switch': sound.play('switch'); coins.setActive(e.type); coins.pulse(b.x, b.z); fx.ring(b.x, core.height(b.x, b.z) + .1, b.z, 2.6, GLOWS[e.type], .5); break;
    case 'silo': { const m = silos.find(x => x.type === e.type), o = core.siloOf(e.type); m.flash('full'); m.full = now; sound.play('silo_full'); setTimeout(() => sound.play('quack_happy', { v: .7 }), 420); if (!core.done && duck.play) duck.play('cheer'); ui.siloFull(e.type); stage.shake(.4); buzz([20, 50, 30]); fx.burst(o.x, 2.2, o.z, GLOWS[e.type], 60, 4, .16); log('event', 'silo', TYPES[e.type].key); if (!core.done) { later.offers++; later.t = .62; } break; }
    case 'seen': sound.play('treasure', { v: .4 }); fx.burst(e.x, .8, e.z, white, 14, 1.8, .12); break;
    case 'find': { sound.play(e.id === 'chest' || e.id === 'safe' ? 'chest' : 'treasure'); ui.treasure(e.id); setTimeout(() => sound.play('quack_happy', { v: .55 }), 260); if (props) props.collect(e.n); fx.burst(e.x, .7, e.z, white, 40, 4, .16); fx.ring(e.x, .5, e.z, 2.2, GLOWS[GOLD], .6); stage.shake(.45); stage.kick(.9); freeze = .07; buzz([12, 30, 12]); log('event', 'find', e.id); break; }
    case 'avalanche': aval = Math.min(1, aval + e.n / 500); break;
    case 'win': win(); break;
  }
  core.ev.length = 0;
}
const tray = { k: 0 }; let aval = 0; const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
function offer() { const o = UPGRADES.filter(u => core.up[u] < C.UP_MAX); if (!o.length) return; const k = core.silos.filter(s => s.full).length + level * 2; choice = [o[k % o.length], o[(k + 1 + (level & 1)) % o.length]].filter((v, i, a) => a.indexOf(v) === i); go('choice'); sound.play('card'); ui.choice(choice.map(id => ({ id, level: core.up[id], from: upVal(id, core.up[id]), to: upVal(id, core.up[id] + 1) }))); }
const upVal = (id, n) => id === 'magnet' ? +(C.MAG_R + C.UP.magnet.r * n).toFixed(1) : id === 'tower' ? C.CAP + C.UP.tower.cap * n : id === 'fins' ? Math.round(100 + C.UP.fins.k * 100 * n) : +(C.BOMB_R + C.UP.bomb.r * n).toFixed(1);
function win() {
  const t = core.time, L = LEVELS[level], s = t <= L.star[0] ? 3 : t <= L.star[1] ? 2 : 1; const best = save.best[level] || null; res = { index: level, time: t, stars: s, best, coins: core.N, dives: core.stat.bombs, finds: core.finds.filter(f => f.got).map(f => f.id), last: level === LEVELS.length - 1 };
  save.stars[level] = Math.max(save.stars[level] || 0, s); save.best[level] = best ? Math.min(best, t) : t; save.up = { ...core.up }; save.level = Math.max(save.level, Math.min(level + 1, LEVELS.length - 1)); store(); progress(); log('event', 'win', 'level ' + (level + 1) + ' time ' + t.toFixed(1) + ' stars ' + s);
  freeze = .1; sound.play('win'); later.win = true; later.t = .7;
}
/* ── обучение: рука показывает жест на месте, пока игрок не сделал его сам ── */
function teach(dt) {
  if (!ftue || !ftue.step || screen !== 'play') return; const b = core.b; ftue.t += dt;
  if (ftue.step === 'drag') { if (b.speed > 1) ftue.d += b.speed * dt; if (ftue.d > 2.2) { ftue.step = 'dive'; ftue.t = 0; ui.hand({ mode: null }); } else if (ftue.t > .5 && !input.down) ui.hand({ mode: 'drag', x: stage.W * .5, y: stage.H * .72, x2: stage.W * .5, y2: stage.H * .52 }); else if (input.moved) ui.hand({ mode: null }); }
  else if (ftue.step === 'dive') { if (core.stat.bombs) { ftue.step = null; ui.hand({ mode: null }); } else if (ftue.t > 7 && b.deep > .6 && b.cd <= 0) { want = .25; ui.hand({ mode: 'tap', x: stage.W * .5, y: stage.H * .66 }); } else { want = 1; ui.hand({ mode: null }); } if (!ftue.step) want = 1; }
  else if (ftue.step === 'pick' && ftue.t > 9) { const o = core.silos.find(s => s.type !== core.active && !s.full && s.type !== GOLD); if (o) ui.hand({ mode: 'pick', ...(ui.medalPos(o.type) || {}) }); if (ftue.t > 16) { ftue.step = null; ui.hand({ mode: null }); } }
}
/* ── указатели на колбы за краем экрана ── */
const near = new Array(5).fill(0), ptr = [];
function hud(dt) {
  core.near(near); ui.setTypes(core.silos.map(s => ({ id: s.type, got: s.got, total: s.total, near: near[s.type], full: s.full })), core.active); ui.setTower(core.tower.length, core.cap()); ui.setDive(1 - core.b.cd / core.bombCd());
  const L = LEVELS[level]; stars = core.time <= L.star[0] ? 3 : core.time <= L.star[1] ? 2 : 1; ui.setTime(core.time, stars); ptr.length = 0;
  for (const s of core.silos) { let have = 0; for (const id of core.tower) if (core.type[id] === s.type) have++; V.set(s.x, 1.6, s.z).project(cam); const mx = 34 / stage.W * 2, off = Math.abs(V.x) > .9 || Math.abs(V.y) > .86 || V.z > 1, k = Math.min((1 - mx) / Math.abs(V.x), .62 / Math.abs(V.y)); const x = V.x * (off ? Math.min(1, k) : 1), y = V.y * (off ? Math.min(1, k) : 1); ptr.push({ type: s.type, x: (x * .5 + .5) * stage.W, y: (.5 - y * .5) * stage.H, angle: Math.atan2(-V.y, V.x), on: off && have > 0 && !s.full, hot: core.full || core.left[s.type] === 0 }); }
  ui.pointers(ptr);
}
/* ── кадр ── */
const T = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }, MT = new THREE.Vector3(); let slow = 0, fast = 0, avgF = 16;
function frame(t) { requestAnimationFrame(frame); tick(t); }
function tick(t) {
  const real = Math.min(.1, (t - last) / 1000 || .016); last = t; if (real < .09) { avgF += (real * 1000 - avgF) * .03; if (avgF > 24 && stage.q > 0) { slow += real; if (slow > 2.5) { slow = 0; avgF = 16; stage.setQuality(stage.q - 1); coins.near = stage.q ? .8 : .6; log('event', 'quality', stage.q); } } else slow = 0; }
  step(real);
}
function step(real) {
  due(real); if (freeze > 0) { freeze -= real; real *= .06; } scale += (want - scale) * (1 - Math.exp(-real * 14)); const dt = real * scale, now = performance.now() / 1000, b = core.b;
  if (screen === 'cinema' || screen === 'outro' || screen === 'title' || screen === 'result') { if (cinema && cinema.active) { const k = cinema.update(dt, real); finish(dt * (k ?? 1), real, true); return; } }
  if (screen === 'play' || screen === 'choice') input.read(core.in); else core.in.x = core.in.z = 0; teach(real);
  if (screen !== 'title') { acc = Math.min(acc + dt, .12); while (acc >= DT) { acc -= DT; prev.x = b.x; prev.y = b.y; prev.z = b.z; prev.dir = b.dir; prev.jump = b.jump; core.step(); events(now); } }
  const k = acc / DT, l = (a, c) => a + (c - a) * k; let dd = b.dir - prev.dir; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); cur.x = l(prev.x, b.x); cur.y = l(prev.y + prev.jump, b.y + b.jump); cur.z = l(prev.z, b.z); duck.root.position.set(cur.x, cur.y, cur.z); duck.root.rotation.y = prev.dir + dd * k;
  duck.locomote({ speed: b.speed, deep: b.deep, load: Math.min(1, core.tower.length / core.cap()), air: b.air > 0, turn: b.turn });
  let px = 0, pz = 0; for (const s of core.silos) if (s.on) { px = (s.x - b.x) * .34; pz = (s.z - b.z) * .3; } Object.assign(T, { x: cur.x, y: b.y, z: cur.z, vx: b.vx, vz: b.vz, px, pz, dist: C.CAM_DIST + core.tower.length / C.PER_LAYER * C.T * .5 + b.jump * .5 }); stage.follow(T, dt); stage.applyGame(); hud(real);
  if (b.speed > 1 && b.deep < .25 && b.air <= 0) { snd.step = (snd.step || 0) + b.speed * dt; if (snd.step > .62) { snd.step = 0; sound.play('step', { v: .5 }); } }
  if (!hot && core.silos.length && core.left.reduce((a, v) => a + v, 0) < core.N * .33) { hot = true; if (screen === 'play') sound.music('play_hot'); }
  sound.flow('swim', b.air > 0 ? 0 : Math.min(1, b.speed / 4) * b.deep); sound.flow('suck', Math.min(1, core.flying / 26)); let pour = 0; for (const s of core.silos) pour += s.coming; sound.flow('pour', Math.min(1, pour / 40)); aval *= Math.exp(-real * 5); sound.flow('avalanche', aval);
  finish(dt, real, false);
}
function finish(dt, real, cine) {
  const b = core.b; duck.update(dt); if (!cine) { duck.root.updateMatrixWorld(true); duck.mount.getWorldPosition(MT); MT.x = MT.x * .5 + cur.x * .5; MT.z = MT.z * .5 + cur.z * .5; coins.mount = MT; } else coins.mount = null;
  if (props && props.tray) { const on = !cine && core.tower.length > 0, k = tray.k += ((on ? 1 : 0) - tray.k) * (1 - Math.exp(-dt * 16)); if (!props.tray.parent) duck.mount.add(props.tray); props.tray.visible = k > .02; props.tray.scale.setScalar(Math.max(.01, k)); }
  const act = !cine && screen === 'play' && core.left[core.active] > 0 && !core.full; coins.fxUpdate(dt, b.x, b.z, core.magR() * 1.05, act); if (!cine) fx.magnet(dt, b, core.magR(), GLOWS[core.active], core.height, act && near[core.active] > 0);
  for (const s of silos) { if (s.full) s.lid(Math.min(1, (performance.now() / 1000 - s.full) / .35)); s.select(core.active === s.type && !s.full); s.update(dt); } vault.update(dt, stage.time); if (props) props.update(dt, stage.time, core); coins.update(dt, cam); if (!cine) twinkle(dt); fx.update(dt); sound.update(real); stage.render(real);
}
/* редкие искры на верхних монетах в кадре */
let tw = 0; function twinkle(dt) { tw += dt * 9; while (tw > 1) { tw--; for (let q = 0; q < 6; q++) { const x = stage.rig.x + (Math.random() - .5) * 8, z = stage.rig.z + (Math.random() - .6) * 12, c = core.cellAt(x, z), n = core.n[c]; if (!n || Math.abs(x) > 6 || Math.abs(z) > 8) continue; const id = core.stack[c * C.MAXH + n - 1]; fx.glint(core.px[id], core.py[id] + .06, core.pz[id], GLOWS[core.type[id]], .38 + Math.random() * .3); break; } } }

/* ── хук для проверки: любой экран и уровень вызовом, прогон без rAF ── */
window.ZOLOTOY_PRUD = {
  state: () => ({ screen, level: level + 1, time: +core.time.toFixed(2), tower: core.tower.length, cap: core.cap(), active: TYPES[core.active].key, left: [...core.left], silos: core.silos.map(s => [TYPES[s.type].key, s.got, s.total]), b: { x: +core.b.x.toFixed(2), y: +core.b.y.toFixed(2), z: +core.b.z.toFixed(2), deep: +core.b.deep.toFixed(2), speed: +core.b.speed.toFixed(2) }, coins: coins.count(), up: { ...core.up }, q: stage.q, ms: +avgF.toFixed(1), calls: stage.R.info.render.calls, tris: stage.R.info.render.triangles }),
  play: n => { load(n - 1); go('play'); }, goto: s => { if ((s === 'result' || s === 'outro') && !res) res = { index: level, time: 71, stars: 3, best: 84, coins: core.N, dives: 9, finds: ['chest'], last: false }; if (s === 'choice') { go('play'); offer(); } else go(s); }, drive: (sec, f = 1 / 60) => { for (let t = 0; t < sec; t += f) step(f); }, hold: (x, z) => { input.on = true; input.read = o => { o.x = x; o.z = z; }; }, bomb: () => { core.in.bomb = true; }, pick, unlockAll: (b = true) => { save.unlockAll = b; store(); }, get core() { return core; }, stage, get coins() { return coins; }, get duck() { return duck; }, get vault() { return vault; }, get cinema() { return cinema; }, get ui() { return ui; }, get fx() { return fx; }, THREE,
};
boot().catch(e => { console.error(e); const l = $('load'); if (l) l.textContent = 'Не загрузилось: ' + e.message; });
