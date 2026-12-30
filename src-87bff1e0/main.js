/* Сборка: загрузка, экраны, кадр, отклик на события ядра. */
import * as THREE from 'three';
import { HALL as H, LEVELS, TYPES, GOLD } from './cfg.js';
import { createHall, DT } from './sort.js';
import { createCore, createPool } from './core.js';   // куча для заставки, титула и финала
import { createStage } from './stage.js';
import { loadCoins, createCoins, GLOWS } from './coins.js';
import { createCarpet } from './carpet.js';
import { createHands } from './hands.js';
import { createShelves } from './shelves.js';
import { createBot } from './bot.js';
import { createInput } from './input.js';
import { createFx } from './fx.js';
import { createAds } from './ads.js';
import * as stub from './stub.js';

const $ = id => document.getElementById(id), app = $('app'), canvas = $('c'), Q = new URLSearchParams(location.search), HASH = location.hash.slice(1);
const KEY = 'zolotoy-prud.v2', fresh0 = () => ({ level: 0, runs: {}, done: [], unlockAll: false, muted: false, taught: 0 });
let save = fresh0(); try { const s = JSON.parse(localStorage.getItem(KEY)) || {}, int = (v, m) => Number.isInteger(v) ? Math.min(m, Math.max(0, v)) : 0; Object.assign(save, s); save.level = int(s.level, LEVELS.length - 1); save.taught = int(s.taught, 3); if (!save.runs || typeof save.runs !== 'object' || Array.isArray(save.runs)) save.runs = {}; if (!Array.isArray(save.done)) save.done = []; } catch { save = fresh0(); }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
const log = (kind, name, info = '') => console.log('[game] ' + JSON.stringify({ t: +(performance.now() / 1000).toFixed(3), kind, name, info: String(info) }));
/* Не доехал важный файл (слабая сеть, свежая выкладка) — один раз перезагрузиться; заглушка только если и это не помогло */
const RT = 'zolotoy-prud.retry', again = async why => { let n = 1; try { n = +sessionStorage.getItem(RT) || 0; sessionStorage.setItem(RT, n + 1); } catch {} if (n) return; log('event', 'retry', why); await new Promise(r => setTimeout(r, 900)); location.reload(); await new Promise(() => {}); };
const mod = async (path, names, alt) => { if (Q.has('stub')) return alt; try { const m = await import(path); for (const n of names) if (!m[n]) throw new Error('нет ' + n); return m; } catch (e) { await again(path); console.warn('заглушка вместо ' + path + ': ' + e.message); return alt; } };

let stage; try { stage = createStage(canvas, app); } catch (e) { $('load').textContent = 'Не удалось включить 3D-графику. Обнови страницу.'; throw e; }
const { scene, cam } = stage;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); keep(); if (screen === 'play') go('pause'); }); canvas.addEventListener('webglcontextrestored', () => location.reload());   // запечённые текстуры пропали вместе с контекстом — проще начать заново
let S, ads, film, coins, carpet, hands, shelves, duck, vault, sound, ui, fx, input, cinema = null, props = null, silos = [], screen = 'boot', level = 0, acc = 0, last = 0, ftue = null, bot = null;
const V = new THREE.Vector3(), W3 = new THREE.Vector3(), white = new THREE.Color('#fff2cf'), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ang = a => Math.atan2(Math.sin(a), Math.cos(a)), mix = (a, b, k) => a + (b - a) * k, smooth = k => k * k * (3 - 2 * k);
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

async function boot() {
  const [D, W, SN, UI, CN, PR] = await Promise.all([mod('./duck.js', ['loadDuck'], stub), mod('./vault.js', ['loadVault'], stub), mod('./sound.js', ['createSound'], stub), mod('./ui.js', ['createUI'], stub), mod('./cinema.js', ['createCinema'], null), mod('./props.js', ['loadProps'], null)]);
  const safe = async (f, alt) => { try { return await f(); } catch (e) { await again(e.message); console.warn(e); return alt(); } };
  sound = SN.createSound(); ui = UI.createUI($('ui'), cb);
  const [kit, v, d, p] = await Promise.all([loadCoins(stage.R), safe(() => W.loadVault({ renderer: stage.R }), () => stub.loadVault({ renderer: stage.R })), safe(() => D.loadDuck({ renderer: stage.R }), () => stub.loadDuck()), PR ? safe(() => PR.loadProps({ renderer: stage.R }), () => null) : null]);
  vault = v; duck = d; props = p; scene.add(vault.root); if (vault.exterior && !vault.exterior.root.parent) scene.add(vault.exterior.root); scene.add(duck.root); scene.environment = vault.envMap;
  const s = vault.sun; if (s) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); const c = s.shadow.camera; c.left = -7; c.right = 7; c.top = 8; c.bottom = -8; c.near = 1; c.far = 40; s.shadow.bias = -.0006; s.shadow.normalBias = .05; s.shadow.radius = 4; c.updateProjectionMatrix(); }
  coins = createCoins(stage, kit); carpet = createCarpet(stage, kit); hands = await createHands(stage, kit, vault.envMap); shelves = await createShelves(scene, vault.envMap, vault); fx = createFx(stage);
  ads = createAds(ui.el, ui.icons && ui.icons.play);
  input = createInput(canvas, stage, ui.take, { any: () => { sound.unlock(); if (screen === 'cinema' && cinema) cinema.skip && ui.skipTap && ui.skipTap(); }, down, rake, grab, tap, look, hover }); fit();
  sound.setMuted(save.muted); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 140)); setInterval(() => { fit(); keep(); }, 4000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keep(); if (screen === 'play') go('pause'); } }); addEventListener('pagehide', keep);
  load(Math.min(save.level, LEVELS.length - 1)); if (CN) cinema = CN.createCinema({ THREE, stage, duck, vault, coins, sound, ui, fx, api: { get core() { return film; }, get silos() { return silos; }, get props() { return props; }, createPool, show: c => coins.attach(c || film), DT, buzz } });
  warm(); $('load').remove(); try { sessionStorage.removeItem(RT); } catch {} const m = HASH.match(/^(play|level)=?(\d)?/); if (/unlock/.test(HASH)) save.unlockAll = true; progress(); if (m) { if (m[2]) load(+m[2] - 1); go('play'); } else if (HASH && HASH !== 'unlock') go(HASH); else go(cinema ? 'title' : 'play'); requestAnimationFrame(frame); setInterval(() => { if (performance.now() - last > 200) tick(performance.now()); }, 100);
}
/* Первая отрисовка всего, что появится позже: рывок остаётся под экраном загрузки */
function warm() { for (let k = 0; k < 5; k++) fx.glint(0, 1, 0, GLOWS[k], .01); fx.ring(0, .1, 0, .01, white); fx.update(.01); cam.position.set(0, 9, 9); cam.lookAt(0, 0, 0); coins.update(.016, cam); show(true); cam.rotation.set(-.5, 0, 0, 'YXZ'); cam.position.set(0, 1.4, 6); cam.updateMatrixWorld(); carpet.update(.016, cam, 0); hands.update(.016, cam, { yaw: 0, pitch: 0, bob: 0, v: 0, show: true }); stage.render(.016); show(false); }

/* ── зал ── */
const runKey = i => String(LEVELS[i].seed);
function keep() { if (!S || S.done || (!S.sorted && !S.tray.length)) return; save.runs[runKey(level)] = S.save(); store(); }
function load(i, anew) {
  level = i; const L = LEVELS[i]; if (anew) { delete save.runs[runKey(i)]; store(); } later = null; spin = null; lid.t = 1; for (const s of silos) { scene.remove(s.root); if (s.dispose) s.dispose(); }
  S = createHall(L, save.runs[runKey(i)]); film = createCore(L.film, { magnet: 0, tower: 0, fins: 0, bomb: 0 }); coins.attach(film); coins.setActive(-1); bot = null;
  silos = S.silos.map(s => { const m = vault.makeSilo(s.type); m.root.position.set(s.x, 0, s.z); m.root.rotation.y = s.x < -5 ? Math.PI / 2 : s.x > 5 ? -Math.PI / 2 : 0; m.setFill(s.got, s.total); m.type = s.type; if (s.full) m.lid(1); scene.add(m.root); return m; });
  moodN = moodAt(); moodK = 1; const md = S.restored ? L.moods[moodN] : L.mood; if (vault.setMood) vault.setMood(md, 1); if (vault.sun) sunI = vault.sun.intensity; coins.setMood(md); carpet.attach(S); carpet.setEnv(coins.env); hands.attach(S); hands.setEnv(coins.env); if (props) { props.setLevel(S.finds, scene); for (const f of S.finds) if (f.st === 2) props.place(f.n, f.shelf[0], shelves.top, f.shelf[1], Math.PI, true); }
  eye.pitch = -.37; eye.hold = 0; aimI = aimF = -1; acc = 0; stats(true); ui.setLevel({ index: i, name: L.name, types: S.silos.map(s => ({ id: s.type, total: s.total, got: s.got })), best: null }); ui.setCount(S.sorted, S.N); ftue = save.taught ? null : { step: 'take', t: 0, n: 0 };
}
/* что видно: разборка глазами барона (ковёр, руки) или кино (куча, сам барон) */
/* экран повернули или изменили — кадр, отступы от выреза и место джойстика заново */
let safe = { l: 0, r: 0, t: 0, b: 0 }, was = false; function fit() { stage.resize(); safe = ui.safe(); input.place(safe); if (was !== stage.rot) { was = stage.rot; input.release(); } }
/* Android: полный экран и замок горизонтали; где нельзя — играем повёрнутым кадром */
function full() { const d = document, e = d.documentElement; if (!/Android/i.test(navigator.userAgent) || d.fullscreenElement || !e.requestFullscreen) return; e.requestFullscreen({ navigationUI: 'hide' }).then(() => screen_.lock && screen_.lock('landscape')).catch(() => {}); }
const screen_ = window.screen.orientation || {};
function show(play) { if (vault.sun) vault.sun.intensity = sunI * (play ? .5 : 1); carpet.group.visible = play; coins.group.visible = !play; duck.root.visible = !play; shelves.root.visible = true; if (shelves.door) shelves.door.visible = play;   /* в кино камера отъезжает сквозь эту стену */ if (!play) { hands.hide(); carpet.release(); } if (props) for (const f of S.finds) { const it = props.item(f.n); if (it) it.root.visible = play || f.st === 2; } }

/* ── экраны ── */
let later = null, sunI = 1; const lid = { t: 1, dir: 0, then: null, d: .3 };         // веки: моргнул — и мы внутри; ещё раз — и смотрим кино
function blink(then, d = .22) { lid.dir = -1; lid.then = then; lid.d = d; }
function lids(dt) { if (lid.dir) { lid.t = clamp(lid.t + lid.dir * dt / lid.d, 0, 1); if (lid.dir < 0 && lid.t <= 0) { const f = lid.then; lid.then = null; lid.dir = 1; lid.d = .42; if (f) f(); } else if (lid.dir > 0 && lid.t >= 1) lid.dir = 0; } ui.lids(1 - smooth(lid.t)); }
let dolly = null;
function go(s) {
  const from = screen; screen = s; log('screen', s, 'level ' + (level + 1)); input.on = s === 'play'; input.release(); ui.hand({ mode: null });
  if (s === 'play' && cinema && cinema.stop) cinema.stop();
  if (s === 'title') { show(false); ui.screen('title'); ui.hud(0); sound.music('title'); if (cinema) cinema.title(); }
  else if (s === 'cinema') { show(false); ui.screen('cinema'); ui.hud(0); (cinema ? cinema.intro(level) : Promise.resolve()).then(() => { if (screen === 'cinema') go('play'); }); }
  else if (s === 'play') { ui.screen('play'); sound.music('play'); if (from === 'cinema') { dolly = { t: 0, p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov }; ui.hud(0); } else if (from !== 'pause' && from !== 'ad') { show(true); if (vault.setPlay) vault.setPlay(false); lid.t = 0; lid.dir = 1; lid.d = .6; ui.hud(1); } }
  else if (s === 'outro') { ui.hud(0); empty(); show(false); (cinema ? cinema.outro(level) : new Promise(r => setTimeout(r, 1600))).then(() => { if (screen === 'outro') go('result'); }); }
  else if (s === 'result') { ui.screen('result'); ui.result(res); }
  else ui.screen(s); sound.duck(s === 'pause' || s === 'ad' ? 1 : 0);
}
/* для финала: куча кино пуста, колбы полны, барон стоит там же, где мы */
function empty() { film.n.fill(0); film.hv.fill(0); film.fresh.fill(1); if (film.finds) film.finds.length = 0; for (const s of film.silos) { s.got = s.total; s.full = true; } film.b.x = clamp(S.p.x, -3, 3); film.b.z = clamp(S.p.z, -2, 4); film.b.y = 0; film.b.dir = 0; coins.attach(film); for (const m of silos) { const s = S.siloOf(m.type); m.setFill(s.total, s.total); } }
let res = null;
const cb = {
  onStart() { sound.unlock(); full(); go(cinema && !(S.sorted || S.tray.length) ? 'cinema' : 'play'); }, onNext() { load(Math.min(level + 1, LEVELS.length - 1)); go(cinema && !S.restored ? 'cinema' : 'play'); }, onRestart() { load(level, true); go('play'); },
  onPause(b) { if (b) keep(); go(b ? 'pause' : 'play'); }, onMute(b) { save.muted = b; sound.setMuted(b); store(); }, onSkip() { cinema && cinema.skip(); }, onUnlockAll(b) { save.unlockAll = b; store(); progress(); }, onReset() { const m = save.muted; save = fresh0(); save.muted = m; store(); progress(); load(0); go('title'); }, onLevel(i) { keep(); load(i); progress(); go(cinema && !S.restored ? 'cinema' : 'play'); }, onShop() {}, onUpgrade() {}, onPick() {},
  onSound: n => sound.play(n), log: (k, n) => log(k, n),
};
const progress = () => ui.setProgress && ui.setProgress({ levels: LEVELS.map((L, i) => { const r = save.runs[runKey(i)]; let n = 0; if (save.done[i]) n = 1; else if (r && typeof r.b === 'string') try { for (const c of atob(r.b)) for (let v = c.charCodeAt(0); v; v >>= 1) n += v & 1; n /= L.n; } catch {} return { name: L.name, pct: n, open: save.unlockAll || i <= save.level }; }), unlockAll: save.unlockAll, muted: save.muted });

/* ── глаза: наклон сам опускается к монетам и поднимается к колбе, палец всегда главнее ── */
const eye = { pitch: -.37, hold: 0, bob: 0, shake: 0, fov: 72, y: 0 };
function look(dx, dy) { if (screen !== 'play') return; if (S.goal) S.go(null); S.p.yaw -= dx * .0056; eye.pitch = clamp(eye.pitch - dy * .0044, -1.2, .75); eye.hold = 1.4; if (ftue && ftue.turn !== undefined) { ftue.turn += Math.abs(dx) * .0056; ftue.moved = true; } }
function eyes(dt) {
  const P = S.p, g = S.goal; let want = clamp(eye.pitch, -.8, -.3);   /* сам ходишь — наклон головы твой, поправляем только крайности */ const lookAt = (x, y, z) => Math.atan2(y - H.EYE - P.y, Math.max(.9, S.dist(x, z)));
  let sil = null; if (g && g.kind === 'silo') sil = S.silos[g.n]; else for (const s of S.silos) if ((s.coming || S.onTray(s.type)) && S.dist(s.x, s.z) < H.POUR_R + .5 && S.facing(s.x, s.z, .8)) sil = s;
  if (sil && S.dist(sil.x, sil.z) < 7) want = mix(.1, -.2, clamp((S.dist(sil.x, sil.z) - 4) / 3, 0, 1)); else if (S.carry >= 0) want = -.22; else if (g && g.kind === 'coin') want = clamp(lookAt(S.x[g.i], 0, S.z[g.i]) - .02, -.85, -.4); else if (g && g.kind === 'giant') want = -.4;
  eye.hold -= dt; if (spin) { want = spin.t < 2.6 ? .06 : -.26; eye.hold = 0; } if (eye.hold <= 0 && (P.v > .4 || g || sil || spin)) eye.pitch += (want - eye.pitch) * (1 - Math.exp(-dt * (sil ? 5 : 3.2)));
  eye.bob = P.walked * 2.55; eye.y += (P.y - eye.y) * (1 - Math.exp(-dt * 10)); eye.shake *= Math.exp(-dt * 7); const k = Math.min(1, P.v / 2), a = eye.shake, T = stage.time * 31;
  const f = mix(64, 56, clamp((cam.aspect - 1.3) / .8, 0, 1)); eye.fov += (f - eye.fov) * .2; cam.rotation.order = 'YXZ'; V.set(P.x + Math.sin(T * 1.3) * a * .05, H.EYE + eye.y + Math.sin(eye.bob * 2) * .028 * k + Math.sin(T * 1.7) * a * .05, P.z); cam.up.set(0, 1, 0);
  if (dolly) { const d = dolly; d.t += dt / .95; const e = smooth(clamp(d.t, 0, 1)); cam.position.lerpVectors(d.p, W3.set(film.b.x, 1.15, film.b.z + .5), e); cam.quaternion.copy(d.q); cam.fov = mix(d.f, 48, e); if (d.t > .72 && !d.b) { d.b = true; blink(() => { dolly = null; show(true); if (vault.setPlay) vault.setPlay(false); ui.hud(1); hands.attach(S); }); } }
  else { cam.position.copy(V); cam.rotation.set(eye.pitch + Math.cos(eye.bob) * .002 * k, P.yaw, Math.cos(eye.bob) * .003 * k); cam.fov = eye.fov; } cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

/* ── пальцем по миру ── */
const RO = new THREE.Vector3(), RD = new THREE.Vector3(); function rayAt(x, y) { RD.set(x / stage.W * 2 - 1, 1 - y / stage.H * 2, .5).unproject(cam); RO.copy(cam.position); RD.sub(RO).normalize(); }
const live = () => screen === 'play' && !dolly && !spin && lid.t > .5;
function hitFind() { let b = -1, bd = 1e9; for (const f of S.finds) { if (f.st) continue; const cy = f.h * .5, dx = f.x - RO.x, dy = cy - RO.y, dz = f.z - RO.z, k = dx * RD.x + dy * RD.y + dz * RD.z; if (k < 0) continue; const e = Math.hypot(dx - RD.x * k, dy - RD.y * k, dz - RD.z * k); if (e < Math.max(f.r, f.h * .5) * .95 && k < bd) { bd = k; b = f.n; } } return [b, bd]; }
const coinDist = i => Math.hypot(S.x[i] - RO.x, S.y[i] - RO.y, S.z[i] - RO.z);
/* «+4» на лотке: досмотрел рекламу — четыре гнезда до конца зала. Закрыл раньше — играешь дальше как играл */
const onAd = (x, y) => { const a = live() && hands.adAt(cam); return !!a && Math.hypot(a.x - x, a.y - y) < a.r; };
async function adSlots() { if (!live() || S.ad) return; const s = S; keep(); sound.play('switch'); log('event', 'ad', 'slots'); go('ad'); const ok = await ads.rewarded('slots').catch(() => false); log('event', ok ? 'ad_done' : 'ad_skip', 'slots'); if (S !== s || screen !== 'ad') return; go('play'); if (ok && S.addSlots()) keep(); }
function down(x, y) { if (!live() || S.carry >= 0 || onAd(x, y)) return null; rayAt(x, y); const i = S.pick(RO.x, RO.y, RO.z, RD.x, RD.y, RD.z, .07), [f, fd] = hitFind(); if (i < 0 || (f >= 0 && fd - .4 < coinDist(i))) return null; if (S.full()) return null; if (S.goal) S.go(null); rakeK = S.type[i]; return S.take(i) >= 0 ? 'rake' : null; }
/* мышь над монетой, до которой рука достаёт, — монета чуть светится */
let hov = -1; function hover(x, y) { hov = -1; if (!live() || S.carry >= 0) return; if (onAd(x, y)) { canvas.style.cursor = 'pointer'; return; } rayAt(x, y); hov = S.pick(RO.x, RO.y, RO.z, RD.x, RD.y, RD.z, .03); canvas.style.cursor = hov >= 0 ? 'pointer' : ''; }
/* ведёшь пальцем — прыгают только монеты того сорта, с которого начал: сортировка и есть жест */
let rakeT = 0, rakeK = -1; function rake(x, y, fresh) { if (!live() || S.time < rakeT || S.carry >= 0) return; rayAt(x, y); if (fresh) { const q = S.pick(RO.x, RO.y, RO.z, RD.x, RD.y, RD.z, .07); if (q < 0) return; rakeK = S.type[q]; } const i = S.pick(RO.x, RO.y, RO.z, RD.x, RD.y, RD.z, .085, H.REACH, rakeK); if (i < 0) return; const r = S.take(i); if (r > 0) rakeT = S.time + .13; else if (r < 0) rakeT = S.time + 1.2; }
/* кнопка: монета под взглядом, при удержании — подряд весь этот сорт; лоток полон — к колбе; руки заняты — к постаменту */
let aimI = -1, aimF = -1, grabK = -1, grabT = 0; const siloFor = () => { let b = -1, bd = 1e9; S.silos.forEach((s, n) => { if (!S.onTray(s.type)) return; const d = S.dist(s.x, s.z); if (d < bd) { bd = d; b = n; } }); return b; };
function aim() {
  aimI = aimF = -1; if (!live() || S.carry >= 0 || (S.giant && S.giant.open)) return; for (const f of S.finds) if (!f.st && S.dist(f.x, f.z) < H.REACH + f.r && S.facing(f.x, f.z, .42) && S.around(f) === 0) aimF = f.n;
  if (S.full()) return; aimI = S.aim(eye.pitch, input.hold && grabK >= 0 ? grabK : -1, aimI0); aimI0 = aimI;
}
let aimI0 = -1;
function grab(fresh) {
  if (!live()) return; if (S.carry >= 0) { if (fresh) S.go({ kind: 'shelf', n: S.carry }); return; } if (S.giant && S.giant.open) { if (fresh) startSpin(); return; }
  if (S.full()) { if (fresh) { const n = siloFor(); if (n >= 0) { S.go({ kind: 'silo', n }); sound.play('switch', { v: .35 }); } } return; }
  if (fresh && aimF >= 0) { S.takeFind(aimF); return; } if (S.time < grabT && !fresh) return; if (fresh) { const q = S.aim(eye.pitch, -1, aimI0); grabK = q >= 0 ? S.type[q] : -1; }
  if (grabK < 0) { if (fresh) { let b = -1, bd = 1e9; for (let i = 0; i < S.N; i++) if (S.st[i] === 0) { const d = S.dist(S.x[i], S.z[i]) * (S.facing(S.x[i], S.z[i], .8) ? 1 : 2.5); if (d < bd) { bd = d; b = i; } } if (b >= 0) S.go({ kind: 'coin', i: b }); } return; }
  const i = S.aim(eye.pitch, grabK, aimI0); if (i < 0) return; if (S.goal) S.go(null); if (S.take(i) > 0) grabT = S.time + .2;
}
/* что показать на кнопке */
function face() { if (S.carry >= 0) return ['tr-' + S.finds[S.carry].id, 'go']; if (S.giant && S.giant.open) return ['gold', 'hot']; if (aimF >= 0) return ['tr-' + S.finds[aimF].id, 'hot']; if (S.full()) { const n = siloFor(); return n < 0 ? [null, ''] : [S.silos[n].type, S.goal ? 'go' : 'go hot']; } return aimI >= 0 ? [S.type[aimI], ''] : [null, '']; }
function tap(x, y) {
  if (!live()) return; if (onAd(x, y)) { adSlots(); return; } for (const p of ptr) if (p.on && Math.hypot(p.x - x, p.y - y) < 40) { if (p.goal.kind === 'giant') { startSpin(); return; } S.go(p.goal); sound.play('switch', { v: .35 }); return; } rayAt(x, y);
  if (S.carry >= 0) { S.go({ kind: 'shelf', n: S.carry }); return; }
  if (S.giant && S.giant.open) { const k = -RO.y / RD.y, gx = RO.x + RD.x * k - S.giant.x, gz = RO.z + RD.z * k - S.giant.z; if (k > 0 && Math.hypot(gx, gz) < S.giant.r + .3) { startSpin(); return; } }
  const [f, fd] = hitFind(); let sil = -1, sd = 1e9; S.silos.forEach((s, n) => { const dx = s.x - RO.x, dz = s.z - RO.z, l = Math.hypot(RD.x, RD.z), k = (dx * RD.x + dz * RD.z) / l / l, e = Math.abs(dx * RD.z - dz * RD.x) / l, hy = RO.y + RD.y * k; if (k > 0 && e < 1.05 && hy > -.1 && hy < 3.4 && k < sd) { sd = k; sil = n; } });
  const i = S.pick(RO.x, RO.y, RO.z, RD.x, RD.y, RD.z, .16, 99), cd = i < 0 ? 1e9 : coinDist(i);
  if (f >= 0 && fd - .5 < cd && fd < sd) { if (S.takeFind(f) === 0) S.go({ kind: 'find', n: f }); return; }
  if (sil >= 0 && sd < cd) { const s = S.silos[sil]; S.go({ kind: 'silo', n: sil }); if (!S.onTray(s.type)) silos[sil].flash('ok'); return; }
  if (i >= 0) { if (S.full()) { S.take(i) || (S.ev.push({ k: 'nospace' })); return; } if (S.take(i) === 0) S.go({ kind: 'coin', i }); return; }
  const k = -RO.y / RD.y; if (k > 0 && k < 14) S.go({ kind: 'spot', x: clamp(RO.x + RD.x * k, H.WALK_AREA[0], H.WALK_AREA[1]), z: clamp(RO.z + RD.z * k, H.WALK_AREA[2], H.WALK_AREA[3]) });
}

/* ── отклик на события ядра ── */
const snd = { step: 0, foot: 0 }, SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
function events() {
  const P = S.p, pan = (x, z) => clamp(Math.sin(ang(Math.atan2(-(x - P.x), -(z - P.z)) - P.yaw)) * -.6, -.6, .6);
  for (const e of S.ev) switch (e.k) {
    case 'take': { const i = e.i, y = S.y[i]; hands.grab(i, y); sound.play('coin', { type: TYPES[e.type].key, pitch: e.same ? SCALE[e.n - 1] || 0 : 2, v: .55, pan: pan(S.x[i], S.z[i]) }); carpet.kick(S.x[i], S.z[i], .42, .42); fx.glint(S.x[i], y + .08, S.z[i], GLOWS[e.type], .42); buzz(6); if (ftue && ftue.step === 'take') ftue.n++; break; }
    case 'seat': hands.seat(e.i); sound.play('coin', { type: TYPES[e.type].key, pitch: 5, v: .16 }); break;
    case 'full': hands.full(); sound.play('tower_full', { v: .5 }); buzz([8, 30, 8]); break;
    case 'nospace': hands.full(); sound.play('denied', { v: .35 }); shakeTray = .35; ptrHot = 1; break;
    case 'pour': break;
    case 'toss': hands.toss(e.i, S.siloOf(e.type)); break;
    case 'drop': { const m = silos.find(x => x.type === e.type), s = S.siloOf(e.type); m.setFill(e.got, e.total); m.flash('ok'); dropRun = S.time - dropT < .6 ? dropRun + 1 : 0; dropT = S.time; sound.play('coin', { type: TYPES[e.type].key, pitch: SCALE[Math.min(11, dropRun)], v: .8, pan: pan(s.x, s.z) }); fx.emit(s.x + (Math.random() - .5) * .6, 2.9, s.z + (Math.random() - .5) * .6, 0, 1.2, 0, .5, .16, GLOWS[e.type], 1.4, 3, true); buzz(5); ui.setTypes([{ id: e.type, got: e.got, total: e.total }], null); ui.setCount(S.sorted, S.N); break; }
    case 'poured': if (e.pure) { const s = S.siloOf(e.type); sound.play('treasure', { v: .3 }); fx.burst(s.x, 2.9, s.z, GLOWS[e.type], 16, 2, .13); } if (!S.tray.length && !S.goal) back = .45; if (ftue && ftue.step === 'pour') { ftue.step = 'walk'; ftue.t = 0; ftue.w = P.walked; ui.hand({ mode: null }); } keep(); break;
    case 'cap': sound.play(e.ad ? 'treasure' : 'pick'); if (e.ad) setTimeout(() => sound.play('quack_happy', { v: .6 }), 320); capGlow = 1; buzz([10, 40, 14]); log('event', 'cap', e.cap); break;
    case 'silo': { const m = silos.find(x => x.type === e.type), s = S.siloOf(e.type); m.flash('full'); m.full = performance.now() / 1000; sound.play('silo_full'); setTimeout(() => sound.play('quack_happy', { v: .7 }), 420); ui.siloFull(e.type); eye.shake = .4; buzz([20, 50, 30]); fx.burst(s.x, 2.6, s.z, GLOWS[e.type], 60, 4, .16); log('event', 'silo', TYPES[e.type].key); keep(); break; }
    case 'buried': { const f = S.finds[e.n]; sound.play('denied', { v: .3 }); S.near(f.x, f.z, f.r + H.FIND_CLEAR, i => carpet.glow(i, .9)); carpet.kick(f.x, f.z, f.r + H.FIND_CLEAR, .7); break; }
    case 'lift': { const r = props && props.hold(e.n); if (r) hands.lift(e.n, r); sound.play('treasure', { v: .6 }); setTimeout(() => sound.play('quack_happy', { v: .5 }), 260); const f = S.finds[e.n]; fx.burst(f.x, .6, f.z, white, 24, 2.6, .13); carpet.kick(f.x, f.z, 1.1, .9); eye.shake = .25; buzz([12, 30, 12]); break; }
    case 'placed': { const f = S.finds[e.n], [x, z] = f.shelf, y = shelves.top; hands.put(e.n, x, y, z, Math.PI, () => { if (props) props.place(e.n, x, y, z, Math.PI); sound.play(e.id === 'chest' || e.id === 'safe' ? 'chest' : 'land'); fx.burst(x, y + .3, z - .3, white, 30, 2.6, .13); eye.shake = .3; buzz([12, 30, 12]); setTimeout(() => sound.play('quack_happy', { v: .6 }), 380); }); log('event', 'find', e.id); back = 1.3; keep(); break; }
    case 'arrive': if (!e.ok) break; break;
    case 'giant': sound.play('treasure', { v: .7 }); fx.burst(S.giant.x, .4, S.giant.z, GLOWS[GOLD], 60, 3.4, .16); back = .1; log('event', 'giant'); break;
    case 'win': win(); break;
  }
  S.ev.length = 0;
}
let dropT = 0, dropRun = 0, back = 0, shakeTray = 0, capGlow = 0, ptrHot = 0;
function win() {
  res = { index: level, time: S.time, stars: 3, best: null, coins: S.N, trips: S.trips, finds: S.finds.map(f => f.id), last: level === LEVELS.length - 1 }; save.done[level] = Math.round(S.time); delete save.runs[runKey(level)]; save.level = Math.max(save.level, Math.min(level + 1, LEVELS.length - 1)); store(); progress(); log('event', 'win', 'level ' + (level + 1) + ' time ' + S.time.toFixed(1) + ' trips ' + S.trips); later = { t: .5, f: () => { screen === 'play' && blink(() => go('outro'), .3); } };
}
/* ── монета-великан: встала на ребро, закрутилась, улеглась с гулом ── */
let spin = null; function startSpin() { spin = { t: 0, phi: 0, hit: 0 }; S.go(null); sound.play('whoosh'); eye.shake = .4; buzz(30); }
const Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3();
function spinning(dt) {
  if (!spin) return; const g = S.giant, m = carpet.giant, P = S.p; spin.t += dt; const t = spin.t, rise = smooth(clamp(t / .7, 0, 1)), fall = clamp((t - 1.7) / 2.3, 0, 1), th = (t < 1.7 ? rise : Math.pow(1 - fall, .55)) * 1.5; spin.phi += dt * (3 + 7 * rise + (fall > 0 ? 9 * Math.pow(fall, 2) + 4 * fall : 0)) * (fall >= 1 ? 0 : 1);
  AX.set(Math.cos(spin.phi), 0, Math.sin(spin.phi)); Qa.setFromAxisAngle(AX, th); Qb.setFromAxisAngle(UP, spin.phi * (fall > 0 ? 1 - fall * .4 : 1)); m.quaternion.copy(Qa).multiply(Qb); const s = Math.sin(th); m.position.set(g.x, g.h / 2 * Math.cos(th) + g.r * s + Math.sin(clamp(t / .7, 0, 1) * Math.PI) * .7, g.z); if (S.dist(g.x, g.z) < g.r + 3) { const d = S.dist(g.x, g.z) || .01, k = dt * 2.4 / d; P.x += (P.x - g.x) * k; P.z += (P.z - g.z) * k; if (d < .1) P.z += dt; } P.yaw += clamp(ang(Math.atan2(-(g.x - P.x), -(g.z - P.z)) - P.yaw) * 4, -3, 3) * dt;
  if (fall > 0 && fall < 1) { spin.tick = (spin.tick || 0) - dt; if (spin.tick <= 0) { spin.tick = .2 - fall * .14; sound.play('coin', { type: 'gold', pitch: -12 + Math.round(fall * 14), v: .5 }); eye.shake = Math.max(eye.shake, .12); } }
  if (fall >= 1 && !spin.hit) { spin.hit = 1; sound.play('win'); sound.play('bomb', { v: .5 }); eye.shake = 1; fx.ring(g.x, .2, g.z, 4.5, white, .6); fx.burst(g.x, .5, g.z, GLOWS[GOLD], 80, 4.4, .17); buzz([30, 40, 60]); } if (t > 4.7 && spin.hit === 1) { spin.hit = 2; S.finish(); }
}
/* ── обучение: рука показывает жест на месте, пока игрок не сделал его сам ── */
function toScreen(x, y, z) { V.set(x, y, z).project(cam); return { x: (V.x * .5 + .5) * stage.W, y: (.5 - V.y * .5) * stage.H, in: V.z < 1 && Math.abs(V.x) < .92 && Math.abs(V.y) < .95 }; }
function teach(dt) {
  if (!ftue || screen !== 'play' || dolly) return; ftue.t += dt; const hide = () => ui.hand({ mode: null });
  const b = ui.takeAt(), W = stage.W, HH = stage.H;
  if (ftue.step === 'take') { if (ftue.n >= 3) { ftue.step = 'pour'; ftue.t = 0; hide(); return; } if (input.raking || ftue.t < .8 || aimI < 0) { hide(); return; } ui.hand({ mode: 'tap', x: b.x, y: b.y }); }
  else if (ftue.step === 'pour') { if (!S.full() || S.goal || S.time - dropT < 1) { hide(); return; } ui.hand({ mode: 'tap', x: b.x, y: b.y }); }
  else if (ftue.step === 'walk') { if (S.p.walked - ftue.w > 2.5 && ftue.t > 1.4) { ftue.step = 'look'; ftue.t = 0; ftue.turn = 0; hide(); return; } if (input.stick || S.goal) { hide(); return; } if (ftue.t > 1.2) ui.hand({ mode: 'drag', x: safe.l + 96, y: HH - safe.b - 70, x2: safe.l + 96, y2: HH - safe.b - 150 }); }
  else if (ftue.step === 'look') { if (ftue.turn > .8) { ftue = null; save.taught = 1; store(); hide(); return; } if (ftue.t < .8 || ftue.moved) { hide(); return; } ui.hand({ mode: 'drag', x: W * .58, y: HH * .5, x2: W * .76, y2: HH * .5 }); }
}
/* ── метки колб: те, куда просятся монеты с лотка; тап по метке — барон идёт сам ── */
const ptr = [];
function hud(dt) {
  ptr.length = 0; ptrHot = Math.max(0, ptrHot - dt); if (live()) { const add = (type, x, y, z, goal, hot) => { const q = toScreen(x, y, z), b = ang(Math.atan2(-(x - S.p.x), -(z - S.p.z)) - S.p.yaw), vis = q.in && Math.abs(b) < 1.2; ptr.push({ type, goal, hot, on: true, b, vis, x: vis ? clamp(q.x, 44 + safe.l, stage.W - 44 - safe.r) : b > 0 ? 44 + safe.l : stage.W - 44 - safe.r, y: vis ? clamp(q.y, 92, stage.H * .5) : 0, angle: vis ? Math.PI / 2 : b > 0 ? Math.PI : 0 }); };
    if (S.carry >= 0) { const f = S.finds[S.carry]; add('tr-' + f.id, f.shelf[0], shelves.top + 1, f.shelf[1], { kind: 'shelf', n: S.carry }, true); }
    else if (S.giant && S.giant.open) add('gold', S.giant.x, .5, S.giant.z, { kind: 'giant' }, true);
    else if (S.tray.length) S.silos.forEach((s, n) => { const k = S.onTray(s.type); if (k && !(S.dist(s.x, s.z) < H.POUR_R + .4 && S.facing(s.x, s.z, .9))) add(s.type, s.x, 3.9, s.z, { kind: 'silo', n }, S.full()); });
    const rest = S.N - S.sorted - S.tray.length; if (rest > 0 && rest <= 24 && S.carry < 0 && !S.full()) { let b = -1, bd = 1e9; for (let i = 0; i < S.N; i++) if (S.st[i] === 0) { const d = S.dist(S.x[i], S.z[i]); if (d < bd) { bd = d; b = i; } } if (b >= 0 && !toScreen(S.x[b], .1, S.z[b]).in) add(S.type[b], S.x[b], .3, S.z[b], { kind: 'coin', i: b }, false); }
    for (const L of [-1, 1]) { const q = ptr.filter(p => !p.vis && Math.sign(p.b || 1) === L).sort((a, b) => Math.abs(a.b) - Math.abs(b.b)), gap = Math.min(52, (stage.H - 92 - 150) / Math.max(1, q.length - 1)); q.forEach((p, i) => { p.y = 92 + i * gap; }); } }
  ui.pointers(ptr); const [k, c] = face(); ui.setTake(k, c); carpet.mark(aimF < 0 ? aimI : -1);
}
const stats = () => { dropT = dropRun = back = shakeTray = capGlow = ptrHot = 0; };

/* ── кадр ── */
let slow = 0, avgF = 16;
function frame(t) { requestAnimationFrame(frame); tick(t); }
function tick(t) {
  const real = Math.min(.1, (t - last) / 1000 || .016); last = t; if (real < .09) { avgF += (real * 1000 - avgF) * .03; if (avgF > 24 && stage.q > 0) { slow += real; if (slow > 2.5) { slow = 0; avgF = 16; stage.setQuality(stage.q - 1); coins.near = stage.q ? .8 : .6; carpet.near = stage.q ? .75 : .5; log('event', 'quality', stage.q); } } else slow = 0; }
  step(real);
}
function step(dt) {
  lids(dt); if (later && screen === 'play' && (later.t -= dt) <= 0) { const f = later.f; later = null; f(); }
  if (['cinema', 'outro', 'title', 'result'].includes(screen)) { const k = cinema && cinema.active ? cinema.update(dt, dt) : 1; duck.update(dt * (k ?? 1)); coins.mount = null; coins.fxUpdate(dt, 0, 0, 1, false); coins.update(dt * (k ?? 1), cam); finish(dt, dt * (k ?? 1)); return; }
  const run = screen === 'play'; if (run) {
    const free = !dolly && !spin; if (free) input.read(S.in, dt); else S.in.f = S.in.s = S.in.turn = 0; if (bot) bot.step(dt); spinning(dt); acc = Math.min(acc + dt, .12); while (acc >= DT) { acc -= DT; S.step(); if (S.ev.length) events(); }
    if (back > 0 && (back -= dt) <= 0) { if (!input.stick && !input.raking && !S.goal && !S.tray.length && S.p.v < .4 && S.carry < 0) { const q = S.giant && S.giant.open ? S.giant : S.thick(); if (q) S.go({ kind: 'look', x: q.x, z: q.z }); } }
    const P = S.p; if (P.v > .6) { snd.foot += P.v * dt; if (snd.foot > .62) { snd.foot = 0; let n = 0; S.near(P.x, P.z, .55, () => { n++; }); carpet.kick(P.x, P.z, .75, .5); sound.play('step', { v: .32 }); if (n) sound.play('coin', { type: Math.random() < .5 ? 'copper' : 'gold', pitch: -5 + (Math.random() * 5 | 0), v: .1 + Math.min(.16, n * .03) }); } }
    if (hov >= 0 && S.st[hov] === 0) carpet.glow(hov, .22); twinkle(dt); aim(); hud(dt); teach(dt); daylight(dt);
  }
  if (run || screen === 'pause' || screen === 'ad') { if (run) eyes(dt); if (dolly) { duck.update(dt); coins.update(dt, cam); } else { shakeTray *= Math.exp(-dt * 5); capGlow *= Math.exp(-dt * 2); hands.dx = Math.sin(stage.time * 46) * shakeTray * .03; carpet.update(run ? dt : 0, cam, S.p.yaw); hands.update(run ? dt : 0, cam, { yaw: S.p.yaw + hands.dx * 0, pitch: eye.pitch, bob: eye.bob, v: S.p.v, show: true }); hands.tray.position.x += hands.dx; hands.dx = 0; } }
  finish(dt, run ? dt : 0);
}
function finish(real, dt) {
  const G = stage.grade; if ((screen === 'play' || screen === 'pause' || screen === 'ad') && !dolly) { G.exposure += (.92 - G.exposure) * .2; G.bloom += (.19 - G.bloom) * .2; lit = true; } else if (lit) { lit = false; G.exposure = 1; G.bloom = .27; }   // монеты у самых глаз: свет мягче, чем в кино
  for (const s of silos) { if (s.full) s.lid(Math.min(1, (performance.now() / 1000 - s.full) / .35)); s.select(screen === 'play' && !dolly && S.carry < 0 && S.onTray(s.type) > 0 && !S.siloOf(s.type).full); s.update(dt || real); } vault.update(real, stage.time);
  if (props) { if (screen === 'play') for (const f of S.finds) if (!f.st) { f.tick = (f.tick || 0) - dt; if (f.tick <= 0) { f.tick = .3; props.free(f.n, S.around(f) === 0); } } props.update(dt, stage.time, null); } fx.update(dt); sound.update(real); stage.render(real);
}
/* свет идёт вслед за работой: разложил треть — вечереет, две трети — ночь */
let moodN = 0, moodK = 1; const moodAt = () => Math.min(2, Math.floor(S.sorted / S.N * 3));
function setLight(n, k = 1) { const L = LEVELS[level]; if (vault.setMood) { vault.setMood(L.moods[n], k); if (vault.sun) { sunI = vault.sun.intensity; vault.sun.intensity *= .5; } } }
function daylight(dt) { const n = moodAt(); if (n !== moodN) { moodN = n; moodK = 0; coinMood = false; } if (moodK < 1) { moodK = Math.min(1, moodK + dt / 16); setLight(moodN, smooth(moodK)); if (moodK > .5 && !coinMood) { coinMood = true; coins.setMood(LEVELS[level].moods[moodN]); carpet.setEnv(coins.env); hands.setEnv(coins.env); } } }
let coinMood = true;
/* редкие искры на монетах перед глазами; когда сорта осталось мало — искрят чаще, чтобы последние не искать */
let lit = false, tw = 0; function twinkle(dt) { const left = S.N - S.sorted; tw += dt * 8; while (tw > 1) { tw--; for (let q = 0; q < 8; q++) { const i = Math.random() * S.N | 0; if (S.st[i] !== 0 || S.cover[i] > .4) continue; const d = S.dist(S.x[i], S.z[i]); if (d > 8 && left > 60) continue; if (!S.facing(S.x[i], S.z[i], .7)) continue; fx.glint(S.x[i], S.y[i] + .06, S.z[i], GLOWS[S.type[i]], .3 + Math.random() * .3 + (left < 60 ? .35 : 0)); break; } } }

/* ── хук для проверки: любой экран и зал вызовом, прогон без rAF ── */
window.ZOLOTOY_PRUD = {
  state: () => ({ screen, level: level + 1, time: +S.time.toFixed(1), sorted: S.sorted, n: S.N, tray: S.tray.map(i => TYPES[S.type[i]].key), cap: S.cap(), carry: S.carry, trips: S.trips, silos: S.silos.map(s => [TYPES[s.type].key, s.got, s.total]), finds: S.finds.map(f => [f.id, f.st, S.around(f)]), p: { x: +S.p.x.toFixed(2), z: +S.p.z.toFixed(2), yaw: +S.p.yaw.toFixed(2), v: +S.p.v.toFixed(2), pitch: +eye.pitch.toFixed(2) }, goal: S.goal && S.goal.kind, q: stage.q, ms: +avgF.toFixed(1), calls: stage.R.info.render.calls, tris: stage.R.info.render.triangles }),
  play: (n, anew) => { load(n - 1, anew); go('play'); }, goto: s => { if ((s === 'result' || s === 'outro') && !res) res = { index: level, time: 2471, stars: 3, best: null, coins: S.N, trips: 240, finds: S.finds.map(f => f.id), last: false }; go(s); }, drive: (sec, f = 1 / 60) => { for (let t = 0; t < sec - 1e-6; t += f) step(f); }, at: (x, z, yaw, pitch) => { S.go(null); S.p.x = x; S.p.z = z; S.p.vx = S.p.vz = 0; if (yaw !== undefined) S.p.yaw = yaw; if (pitch !== undefined) { eye.pitch = pitch; eye.hold = 1e9; } }, bot: o => { bot = o === null ? null : createBot(S, o); },
  /* быстро разобрать первые k (0…1) монет — посмотреть любой момент долгой уборки */
  skipTo: k => { const n = Math.round(S.N * k), d = S.save(); d.b = btoa(Array.from({ length: Math.ceil(S.N / 8) }, (_, j) => { let v = 0; for (let b = 0; b < 8; b++) { const i = j * 8 + b; if (i < S.N && (S.N - 1 - i) < n) v |= 1 << b; } return String.fromCharCode(v); }).join('')); d.tray = []; if (k >= .3) d.finds = d.finds.map((f, i) => i < Math.ceil(k * 6) ? 2 : 0); save.runs[runKey(level)] = d; load(level); go('play'); }, unlockAll: (b = true) => { save.unlockAll = b; store(); }, spin: () => startSpin(), tap, get S() { return S; }, stage, get coins() { return coins; }, get carpet() { return carpet; }, get hands() { return hands; }, get props() { return props; }, get shelves() { return shelves; }, get duck() { return duck; }, get vault() { return vault; }, get cinema() { return cinema; }, get ui() { return ui; }, get fx() { return fx; }, get film() { return film; }, eye, lid, THREE, get aim() { return [aimI, aimF]; }, grab, get input() { return input; },
};
boot().catch(e => { console.error(e); const l = $('load'); if (l) l.textContent = 'Не загрузилось: ' + e.message; });
