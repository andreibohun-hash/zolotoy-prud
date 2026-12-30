// Интерфейс «Золотого пруда»: DOM поверх 3D, всё живёт внутри root (#app). Картинки — assets/ui/*.svg.
// Данные приходят из main.js, наверх уходят только вызовы cb. DOM трогаем только при изменении значения.
import { CFG } from './cfg.js';
const BASE = new URL('../assets/ui/', import.meta.url).href;
const SHAPES = ['gold', 'silver', 'copper', 'emerald', 'ruby'];   // порядок = номера сортов в cfg.js
const key = (id) => (typeof id === 'number' ? SHAPES[id] : id);     // сорт приходит номером или именем; наверх возвращаем то, что пришло
const TREASURES = ['chest', 'crown', 'safe', 'piggy', 'gramophone', 'statue', 'watch', 'treasure'];
const UPGRADES = { magnet: 'Магнит', tower: 'Башня', fins: 'Ласты', bomb: 'Бомбочка' };
// Числа на эмали карты: что было и что станет на ступени l — из CFG
const EFFECT = {
  magnet: (l) => CFG.MAG_RATE + CFG.UP.magnet.rate * l, tower: (l) => CFG.CAP + CFG.UP.tower.cap * l,
  fins: (l) => Math.round(100 * (1 + CFG.UP.fins.k * l)), bomb: (l) => CFG.BOMB_MAX + CFG.UP.bomb.max * l,
};
const LEVEL_COUNT = 5;                  // дверок на карте, пока setProgress не сказал другое
const SKIP_MS = 3000;                   // сколько ждём второй тап для пропуска заставки
const CHOICE_GUARD_MS = 350;            // карты усиления не слышат палец сразу: игрок только что вёл барона
const RESET_MS = 2600;                  // «Точно?» на сбросе прогресса
const RING_STEPS = 240;                 // точность колец: чаще DOM не трогаем
const STAR_MS = 420;                    // шаг между звёздами итога
const PTR_PAD = 44;                     // указатель не ближе к боковому краю: стрелка не режется
const COUNT_MS = 1100;                  // набегание числа монет

const RASTER = /^(up-|logo|star-big|lock)/;            // нарезано из art/, остальное — наши SVG
const src = (n) => `${BASE}${n}${RASTER.test(n) ? '.webp' : '.svg'}`;
const img = (n, cls = '') => `<img class="${cls}" src="${src(n)}" alt="" draggable="false">`;
const icon = (d, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  pause: icon('<path d="M7 4h3.600v16H7zM13.400 4H17v16h-3.600z"/>'),
  play: icon('<path d="M7 3.500L20 12L7 20.500z"/>'),
  skip: icon('<path d="M3 4.500L12 12L3 19.500zM12 4.500L21 12L12 19.500z"/>'),
  again: icon('<path class="ln" d="M18.800 8.200A8 8 0 1 0 20 12.600"/><path d="M20.800 2.800v7.400h-7.400z"/>'),
  sound: icon('<path d="M3 9h4l6-5v16l-6-5H3z"/><path class="ln" d="M16 8.500c2 2 2 5 0 7M18.600 5.600c3.700 3.600 3.700 9.200 0 12.800"/>'),
  mute: icon('<path d="M3 9h4l6-5v16l-6-5H3z"/><path class="ln" d="M16 9l5.500 6M21.500 9L16 15"/>'),
  doors: icon('<path class="ln" d="M4 21V9a8 8 0 0 1 16 0v12zM12 1.500V21"/><circle cx="9" cy="13" r="1.400"/><circle cx="15" cy="13" r="1.400"/>'),
  close: icon('<path class="ln" d="M5 5l14 14M19 5L5 19"/>'),
  arrow: icon('<path class="ln" d="M3 12h15"/><path d="M14 5.500L22 12l-8 6.500z"/>'),
};
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u2009');
const clamp = (v) => Math.max(0, Math.min(1, +v || 0));
const ring = (r, cls) => `<circle class="${cls}" r="${r}" pathLength="${RING_STEPS}" stroke-dasharray="0 ${RING_STEPS * 2}" transform="rotate(-90)"/>`;

export function createUI(root, cb = {}) {
  if (!document.querySelector('link[href*="ui.css"]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./ui.css', import.meta.url).href; document.head.append(l);
  }
  const call = (n, ...a) => cb[n]?.(...a);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const animate = (el, kf, o) => (calm.matches ? null : el.animate(kf, o));   // кейфреймы всегда начинаются с видимого состояния

  const el = document.createElement('div');
  el.className = 'zui'; el.dataset.screen = 'title'; el.lang = 'ru';
  el.innerHTML = `
  <div class="hud hud-top"><button class="round" data-a="pause" aria-label="Пауза">${I.pause}</button>
    <div class="total"><div class="bar"></div></div>
    <div class="clock"><b>0</b><small></small></div>
    <div class="plaque"></div></div>
  <div class="ptrs"></div><i class="probe"></i>
  <div class="take" role="button" aria-label="Взять"><svg viewBox="-60 -60 120 120"><path d="M0 -58L-15 -40H15Z"/></svg><span></span></div>
  <div class="hud hud-bot"><div class="dive"><svg><circle class="val"/></svg></div><div class="medals"></div></div>
  <div class="find"></div>
  <div class="scr title"><div class="logo">${img('logo')}</div>
    <div class="press"><div class="tapper">${img('hand')}</div><b>Нажми</b></div>
    <div class="tools"><button class="btn ghost" data-a="levels">Залы</button>
      <button class="cheat" data-a="unlock">Открыть все залы</button><button class="cheat" data-a="reset">Сбросить прогресс</button></div></div>
  <div class="scr choice"><div class="cards"></div></div>
  <div class="scr result"><div class="panel"></div></div>
  <div class="scr pause"><div class="panel"><div class="lvl"></div>
    <button class="btn main big" data-a="resume" aria-label="Продолжить">${I.play}</button>
    <div class="trio"><button class="round" data-a="restart" aria-label="Ещё раз">${I.again}</button>
      <button class="round" data-a="mute" aria-label="Звук"></button><button class="round" data-a="levels" aria-label="Залы">${I.doors}</button></div></div></div>
  <div class="scr shop"><div class="cards"></div><button class="round x" data-a="shopclose" aria-label="Закрыть">${I.close}</button></div>
  <div class="scr map"><div class="doors"></div><button class="round x" data-a="mapclose" aria-label="Закрыть">${I.close}</button>
    <div class="tools"><button class="cheat" data-a="unlock">Открыть все залы</button><button class="cheat" data-a="reset">Сбросить прогресс</button></div></div>
  <div class="hand"><div class="track"></div><div class="glove"><i class="ripple"></i>${img('hand')}</div></div>
  <div class="fade"></div><div class="lid up"></div><div class="lid dn"></div><div class="lb lb-t"></div><div class="lb lb-b"></div>
  <div class="scr cinema"><div class="skip">${I.skip}</div></div>
  <div class="toast" role="status"></div>`;
  root.append(el);
  const $ = (s) => el.querySelector(s), $$ = (s) => [...el.querySelectorAll(s)];
  const ui = { el, icons: I };
  const d = { hudTop: $('.hud-top'), hudBot: $('.hud-bot'), bar: $('.bar'), time: $('.clock b'), mini: $$('.mini i'), plaque: $('.plaque'),
    medals: $('.medals'), dive: $('.dive'), diveVal: $('.dive .val'), find: $('.find'), hand: $('.hand'), glove: $('.glove'), track: $('.track'),
    fade: $('.fade'), lidU: $('.lid.up'), lidD: $('.lid.dn'), goal: $('.clock small'), lbT: $('.lb-t'), lbB: $('.lb-b'), skip: $('.skip'), toast: $('.toast'), map: $('.map'), ptrs: $('.ptrs') };

  let screen = 'title', back = 'play', level = { index: 0, name: '', types: [], best: null };
  let muted = false, prog = { levels: [], unlockAll: false }, finds = [];
  let medals = new Map(), segs = new Map(), active = null, tower = '', diveQ = -1, timeS = '', starsN = -1, hudK = 1, spots = null;
  let skipUntil = 0, choiceAt = 0, resetAt = 0;
  let timers = [];                                         // отложенные шаги итога; смена экрана их снимает
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));

  // Картинки карт и находок — заранее, чтобы выбор усиления не мигал пустым
  for (const n of [...Object.keys(UPGRADES).map((k) => 'up-' + k), ...TREASURES.map((k) => 'tr-' + k), 'lid', 'star-big', 'lock', 'frame', 'door']) new Image().src = src(n);
  // ── Экраны ──────────────────────────────────────────────────────────────
  ui.screen = (name) => {
    if (name === 'levels') return openMap();
    const was = screen;
    if (name === 'pause' && was !== 'pause') back = was;
    screen = name; el.dataset.screen = name; closeMap();
    timers.forEach(clearTimeout); timers = [];
    if (name === 'cinema') { skipUntil = 0; d.skip.classList.remove('on'); setHud(0, false); }
    if (name === 'title') setHud(0, false);
    if (name === 'play' && hudK === 0) setHud(1, true);     // сам въедет, если ведущий не ведёт его через hud(k)
    if (name === 'choice') choiceAt = performance.now();
    if (name === 'pause') { $('.pause .lvl').textContent = level.name || ''; paintMute(); }
    if (name !== 'play') ui.hand({ mode: null });
    call('log', 'screen', name);
  };
  Object.defineProperty(ui, 'current', { get: () => screen });

  // ── Уровень и HUD ───────────────────────────────────────────────────────
  ui.setLevel = (l) => {
    level = { ...level, ...l }; finds = []; medals = new Map(); segs = new Map(); active = null; tower = ''; spots = null; starsN = -1;
    const sum = level.types.reduce((a, t) => a + t.total, 0) || 1;
    d.medals.className = 'medals n' + level.types.length;
    d.medals.innerHTML = ''; d.bar.innerHTML = '';
    for (const t of level.types) {
      const m = document.createElement('div'); m.className = 'medal t-' + key(t.id);
      m.innerHTML = `<div class="in"><svg viewBox="-50 -50 100 100"><circle r="50" class="tdk"/><circle r="48.500" class="ttr"/>${ring(48.5, 'tval')}
        <circle r="45" class="dk"/><circle r="38.500" class="tr"/>${ring(38.5, 'val')}<circle r="44" class="rim"/><circle r="33" class="rim face"/></svg>
        ${img(key(t.id), 'tok')}${img('lid', 'lid')}<b class="cnt"></b></div>`;
      d.medals.append(m);
      medals.set(t.id, { m, val: m.querySelector('.val'), tval: m.querySelector('.tval'), cnt: m.querySelector('.cnt'), q: -1, full: false, near: null });
      const s = document.createElement('div'); s.className = 'seg t-' + key(t.id); s.style.flexGrow = Math.max(t.total / sum, .1).toFixed(3); s.innerHTML = '<i></i>';
      d.bar.append(s); segs.set(t.id, { s, i: s.firstChild, q: -1 });
      ui.setTypes([{ id: t.id, got: t.got || 0, total: t.total }], null);
    }
    d.plaque.textContent = level.name || '';
  };
  const setRing = (c, q) => c.setAttribute('stroke-dasharray', `${q} ${RING_STEPS * 2}`);
  ui.setTypes = (list, act) => {
    for (const t of list) {
      const m = medals.get(t.id), s = segs.get(t.id); if (!m) continue;
      const k = t.total ? clamp(t.got / t.total) : 0; let q = Math.floor(k * RING_STEPS); if (t.got > 0 && !q) q = 1;
      if (q !== m.q) { m.q = q; setRing(m.val, q); m.val.style.opacity = q ? 1 : 0; s.q = q; s.i.style.transform = `scaleX(${(q / RING_STEPS).toFixed(4)})`; }
      const full = t.total > 0 && t.got >= t.total;
      if (full && !m.full) stamp(t.id); else if (!full && m.full) { m.full = false; m.m.classList.remove('full'); s.s.classList.remove('full'); }
      const near = t.near === undefined || t.near > 0;
      if (near !== m.near) { m.near = near; m.m.classList.toggle('far', !near); }
    }
    if (act !== null && act !== undefined && act !== active) {
      medals.get(active)?.m.classList.remove('active'); active = act; const m = medals.get(act); tower = '';
      if (m) { m.m.classList.add('active'); animate(m.m.querySelector('.tok'), [{ transform: 'scale(.82)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); }
    }
  };
  ui.setTower = (n, cap) => {
    const tk = active + '|' + n + '/' + cap; if (tk === tower) return; tower = tk;
    const m = medals.get(active); if (!m) return;
    const q = Math.round(clamp(cap ? n / cap : 0) * RING_STEPS);
    setRing(m.tval, q); m.tval.style.opacity = q ? 1 : 0; m.cnt.textContent = n > 0 ? n : ''; m.m.classList.toggle('brim', cap > 0 && n >= cap);
  };
  ui.setDive = (k) => {
    const q = Math.round(clamp(k) * RING_STEPS); if (q === diveQ) return;
    const ready = q === RING_STEPS;
    setRing(d.diveVal, q); d.diveVal.style.opacity = q ? 1 : 0; d.dive.classList.toggle('ready', ready);
    if (ready && diveQ >= 0) animate(d.dive, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'ease-out' });
    diveQ = q;
  };
  ui.setTime = (sec, stars) => {
    const s = clock(sec); if (s !== timeS) { timeS = s; d.time.textContent = s; }
    if (stars !== undefined && stars !== starsN) { d.mini.forEach((e, i) => { const off = i >= stars;
      if (off && !e.classList.contains('off') && starsN >= 0) animate(e, [{ transform: 'scale(1)' }, { transform: 'scale(1.8)' }, { transform: 'scale(1)' }], 420);
      e.classList.toggle('off', off); }); starsN = stars; }
  };
  let countS = '';
  ui.setCount = (n, total) => { const s = num(n) + '|' + num(total); if (s === countS) return; countS = s; d.time.textContent = num(n); d.time.classList.toggle('long', n > 999); d.goal.textContent = num(total); };
  let lidK = -1;
  ui.lids = (k) => { k = +clamp(k).toFixed(3); if (k === lidK) return; lidK = k; d.lidU.style.transform = `translateY(${-101 * (1 - k)}%)`; d.lidD.style.transform = `translateY(${101 * (1 - k)}%)`; d.lidU.style.visibility = d.lidD.style.visibility = k ? 'visible' : 'hidden'; };
  const setHud = (k, auto) => {
    k = clamp(k); hudK = k; el.classList.toggle('hud-auto', !!auto);
    d.hudTop.style.transform = k === 1 ? '' : `translateY(${(-130 * (1 - k)).toFixed(1)}%)`;
    d.hudBot.style.transform = k === 1 ? '' : `translateY(${(130 * (1 - k)).toFixed(1)}%)`;
    el.classList.toggle('hud-off', k === 0 && !auto);
    if (k === 1) { d.plaque.classList.add('show'); clearTimeout(setHud.t); setHud.t = setTimeout(() => d.plaque.classList.remove('show'), 2600); } else d.plaque.classList.remove('show');
  };
  ui.hud = (k) => { if (clamp(k) !== hudK || el.classList.contains('hud-auto')) setHud(k, false); };

  // Медальоны событий не ловят: решает ввод игры. Координаты — px внутри root; полный медальон → null.
  const measure = () => {
    spots = []; const R = d.medals.offsetParent ? d.medals : null; if (!R) return spots;
    for (const [id, m] of medals) { let x = m.m.offsetWidth / 2, y = m.m.offsetHeight / 2, e = m.m; while (e && e !== el) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
      spots.push({ id, x, y, r: m.m.offsetWidth / 2 }); }
    return spots;
  };
  ui.hitMedal = (x, y) => {
    if (screen !== 'play') return null;
    let best = null, bd = 1e9;
    for (const s of spots?.length ? spots : measure()) { const on = s.id === active, dd = Math.hypot(x - s.x, y - (s.y - (on ? 12 : 0))); if (dd < s.r + (on ? 12 : 7) && dd < bd) { bd = dd; best = s.id; } }
    return best !== null && !medals.get(best).full ? best : null;
  };
  ui.medalPos = (id) => { const s = (spots?.length ? spots : measure()).find((p) => p.id === id); return s ? { x: s.x, y: s.y, r: s.r } : null; };
  new ResizeObserver(() => { spots = null; }).observe(el);

  function stamp(id) {
    const m = medals.get(id); if (!m || m.full) return; m.full = true; m.m.classList.add('full'); segs.get(id).s.classList.add('full');
    animate(m.m.querySelector('.lid'), [{ transform: 'translateY(-46px) scale(1.55)' }, { transform: 'translateY(0) scale(1)', offset: .55, easing: 'ease-out' }, { transform: 'scale(1.09,.93)', offset: .7 }, { transform: 'scale(1)' }], { duration: 460, easing: 'cubic-bezier(.6,0,1,.6)' });
    animate(m.m, [{ translate: '0 0' }, { translate: '0 0', offset: .5 }, { translate: '0 7px', offset: .62 }, { translate: '0 0' }], { duration: 520 });
  }
  ui.siloFull = (id) => { stamp(id); call('log', 'fx.start', 'silo_full:' + id); };

  // ── Кнопка «взять»: на ней то, что возьмёт (или куда понесёт); cls: 'go' — стрелка «неси», 'hot' — мигает ──
  ui.take = $('.take'); let takeK = '';
  ui.setTake = (t, cls = '') => { const k = t + '|' + cls; if (k === takeK) return; const same = takeK.split('|')[0] === String(t); takeK = k; const b = ui.take, dn = b.classList.contains('down'); b.className = 'take ' + (t === null ? 'none' : 't-' + key(t)) + ' ' + cls + (dn ? ' down' : ''); if (!same) b.lastChild.innerHTML = t === null ? '' : img(key(t)); };
  ui.takeAt = () => { const b = ui.take; return { x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2 }; };
  ui.safe = () => { const s = getComputedStyle($('.probe')), n = (k) => parseFloat(s[k]) || 0; return { l: n('paddingLeft'), r: n('paddingRight'), t: n('paddingTop'), b: n('paddingBottom') }; };

  // ── Указатели на колбы: angle — рад по экрану, 0 вправо, по часовой ───────
  const ptr = new Map();
  ui.pointers = (list = []) => {
    const seen = new Set();
    for (const p of list) {
      if (!p.on) continue; seen.add(p.type);
      let e = ptr.get(p.type);
      if (!e) { const n = document.createElement('div'); n.className = 'ptr t-' + key(p.type); n.innerHTML = `<svg viewBox="-40 -40 80 80"><path d="M36 0L17 -15V15Z"/></svg><span>${img(key(p.type))}</span>`; d.ptrs.append(n); e = { n, a: n.firstChild, on: false, k: '' }; ptr.set(p.type, e); }
      if (!e.on) { e.on = true; e.n.classList.add('on'); }
      const x = Math.max(PTR_PAD, Math.min(el.clientWidth - PTR_PAD, Math.round(p.x))), y = Math.round(p.y), k = `${x},${y},${(p.angle || 0).toFixed(2)}`;
      if (k !== e.k) { e.k = k; e.n.style.transform = `translate(${x}px,${y}px)`; e.a.style.transform = `rotate(${(p.angle || 0).toFixed(2)}rad)`; }
      if (!!p.hot !== e.hot) { e.hot = !!p.hot; e.n.classList.toggle('hot', e.hot); }
    }
    for (const [t, e] of ptr) if (e.on && !seen.has(t)) { e.on = false; e.n.classList.remove('on'); }
  };

  // ── Обучающая рука: кончик пальца стоит ровно в (x, y) ────────────────────
  let handKey = '', handMode = null, handAnims = [];
  ui.hand = ({ mode = null, x, y, x2, y2 } = {}) => {
    if (mode === 'pick' && x === undefined) { const p = ui.medalPos(active); if (p) ({ x, y } = p); }
    const r = Math.round, hk = mode ? [mode, r(x), r(y), r(x2 ?? x), r(y2 ?? y)].join() : ''; if (hk === handKey) return; handKey = hk;
    const at = handMode === mode ? handAnims[0]?.currentTime || 0 : 0;     // координаты поехали — жест не начинается заново
    handAnims.forEach((a) => a?.cancel()); handAnims = []; handMode = mode;
    d.hand.className = 'hand' + (mode ? ' on ' + mode : ''); if (!mode) return;
    // у нижнего края рука приходит сверху, иначе перчатка окажется под экраном
    const over = y > el.clientHeight - 130 && mode !== 'drag', lift = over ? -16 : 16;
    const P = (px, py, s = 1, rot = -10) => ({ transform: `translate(${r(px)}px,${r(py)}px) rotate(${over ? 180 - rot + 14 : rot}deg) scale(${s})` });
    d.glove.style.transform = P(x, y).transform;
    const ripple = d.glove.firstChild;
    if (mode === 'drag') {
      const dx = x2 - x, dy = y2 - y; d.track.style.width = Math.hypot(dx, dy) + 'px'; d.track.style.transform = `translate(${r(x)}px,${r(y)}px) rotate(${Math.atan2(dy, dx)}rad)`;
      handAnims = [animate(d.glove, [{ ...P(x, y, 1.08), opacity: 1 }, { ...P(x, y, .95), opacity: 1, offset: .14, easing: 'cubic-bezier(.45,0,.25,1)' }, { ...P(x2, y2, .95, -4), opacity: 1, offset: .68 },
        { ...P(x2, y2, 1.08, -4), opacity: 1, offset: .8 }, { ...P(x2, y2, 1.08, -4), opacity: 0, offset: .92 }, { ...P(x, y, 1.08), opacity: 0, offset: .93 }, { ...P(x, y, 1.08), opacity: 1 }], { duration: 2300, iterations: Infinity }),
        animate(ripple, [{ opacity: 1, scale: .3 }, { opacity: 1, scale: 1, offset: .14 }, { opacity: 1, scale: 1, offset: .68 }, { opacity: 0, scale: 1.5, offset: .82 }, { opacity: 0, scale: .3 }], { duration: 2300, iterations: Infinity })];
    } else {
      handAnims = [animate(d.glove, [{ ...P(x, y + lift, 1.1, -14) }, { ...P(x, y, .94, -8), offset: .3, easing: 'ease-out' }, { ...P(x, y, .94, -8), offset: .42 }, { ...P(x, y + lift, 1.1, -14), offset: .78 }, { ...P(x, y + lift, 1.1, -14) }], { duration: 1250, iterations: Infinity, easing: 'ease-in' }),
        animate(ripple, [{ opacity: 1, scale: .2 }, { opacity: 1, scale: .3, offset: .3 }, { opacity: 0, scale: 1.7, offset: .75 }, { opacity: 0, scale: .2 }], { duration: 1250, iterations: Infinity })];
    }
    handAnims = handAnims.filter(Boolean); handAnims.forEach((a) => { a.currentTime = at; });
  };

  // ── Находка: картинка в лучах сверху, запоминается для итога ─────────────
  const trName = (id) => { const n = String(id || '').replace(/^tr[-_]/, '').replace(/[-_]?\d+$/, ''); return TREASURES.includes(n) ? n : 'treasure'; };
  ui.treasure = (id) => {
    finds.push(id); d.plaque.classList.remove('show'); d.find.innerHTML = `<i class="shine"></i>${img('tr-' + trName(id))}`; d.find.classList.add('on');
    animate(d.find.lastChild, [{ transform: 'scale(.6) rotate(-10deg)' }, { transform: 'scale(1.14) rotate(4deg)', offset: .5 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    clearTimeout(ui.treasure.t); ui.treasure.t = setTimeout(() => d.find.classList.remove('on'), 1900); call('log', 'fx.start', 'treasure:' + id);
  };
  ui.toast = (text) => { d.toast.textContent = text; d.toast.classList.add('on'); clearTimeout(ui.toast.t); ui.toast.t = setTimeout(() => d.toast.classList.remove('on'), 1600); };

  // ── Выбор усиления. level — ступень до выбора; числа считаем из CFG, from/to их перебивают ─
  const cards = (list, act) => list.map((c, i) => `<button class="card" data-a="${act}" data-id="${c.id}" style="--i:${i}" ${c.can === false ? 'disabled' : ''}>
    <span class="art">${img('up-' + (UPGRADES[c.id] ? c.id : 'magnet'))}</span>
    <span class="enamel"><b>${c.from ?? EFFECT[c.id]?.(c.level || 0) ?? c.level}</b>${I.arrow}<b class="to">${c.to ?? EFFECT[c.id]?.((c.level || 0) + 1) ?? c.level + 1}</b></span>
    <span class="nm">${c.name || UPGRADES[c.id] || c.id}</span>${c.price !== undefined ? `<span class="price">${img('gold')}${num(c.price)}</span>` : ''}</button>`).join('');
  ui.choice = (list) => {
    $('.choice .cards').innerHTML = cards(list, 'upgrade'); ui.screen('choice');
    $$('.choice .card').forEach((c, i) => animate(c, [{ transform: 'translateY(115%)' }, { transform: 'translateY(-3%)', offset: .75 }, { transform: 'none' }], { duration: 380, delay: i * 60, fill: 'backwards', easing: 'cubic-bezier(.2,.7,.3,1)' }));
  };
  ui.shop = (items = [], coins) => { const box = $('.shop .cards'); box.className = 'cards many'; box.innerHTML = (coins !== undefined ? `<div class="purse">${img('gold')}${num(coins)}</div>` : '') + cards(items, 'shop'); ui.screen('shop'); };

  // ── Итог. best — рекорд до этой попытки (null, если первый раз) ──────────
  ui.result = (r) => {
    const tr = r.finds || finds, box = $('.result .panel');
    box.innerHTML = `<div class="sum"><div class="coins">${img('gold')}<b>${num(r.coins)}</b></div></div>
      <div class="times"><span class="now">${img('tr-watch')}<b>${clock(r.time)}</b></span></div>
      ${tr.length ? `<div class="finds">${tr.slice(0, 6).map((t) => img('tr-' + trName(t))).join('')}</div>` : ''}
      <button class="btn main" data-a="${r.last ? 'levels' : 'next'}">${r.last ? 'Залы' : 'Дальше'}</button><button class="btn text" data-a="levels">Залы</button>`;
    ui.screen('result');
    if (calm.matches) return;
    const on = $$('.result .stars .on'), c = box.querySelector('.coins b'); on.forEach((s) => { s.style.visibility = 'hidden'; });
    on.forEach((s, i) => later(260 + i * STAR_MS, () => { s.style.visibility = ''; call('onSound', 'star', i);
      animate(s, [{ transform: 'scale(2.1) rotate(-24deg)' }, { transform: 'scale(.88)', offset: .6 }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.5,0,.6,1)' }); }));
    const t0 = performance.now() + 200; const step = () => { if (screen !== 'result' || !c.isConnected) return; const k = clamp((performance.now() - t0) / COUNT_MS), e = 1 - (1 - k) ** 3; c.textContent = num(r.coins * e); if (k < 1) requestAnimationFrame(step); };
    c.style.minWidth = c.offsetWidth + 'px'; step(); later(COUNT_MS + 400, () => { c.textContent = num(r.coins); });
  };

  // ── Карта дверок ─────────────────────────────────────────────────────────
  // setProgress({ levels: [{ name, stars, open }], unlockAll, muted }) — звёзды, замки, чит, звук
  ui.setProgress = (p) => { prog = { ...prog, ...p }; if (p.muted !== undefined) { muted = p.muted; paintMute(); } paintProgress(); };
  function paintProgress() {
    const ls = prog.levels.length ? prog.levels : Array.from({ length: LEVEL_COUNT }, (_, i) => ({ stars: 0, open: !i }));
    el.classList.toggle('has-progress', !!prog.unlockAll || ls.some((l, i) => l.pct > 0 || (i && l.open)));
    $('.doors').innerHTML = ls.map((l, i) => { const open = l.open || prog.unlockAll || i === 0;
      return `<button class="door${open ? '' : ' locked'}" data-a="level" data-i="${i}" ${open ? '' : 'disabled'} aria-label="Зал ${i + 1}${l.name ? ': ' + l.name : ''}"><span class="face">${img('door')}${open ? `<b>${i + 1}</b>` : img('lock', 'lock')}</span>
        <span class="done"><i style="width:${Math.round((l.pct || 0) * 100)}%"></i></span></button>`; }).join('');
    $$('[data-a=unlock]').forEach((b) => { b.textContent = prog.unlockAll ? 'Закрыть залы' : 'Открыть все залы'; b.classList.toggle('on', !!prog.unlockAll); });
  }
  function openMap() { paintProgress(); el.classList.add('map-on'); call('log', 'screen', 'levels'); }
  function closeMap() { el.classList.remove('map-on'); }
  function paintMute() { const b = $('.pause [data-a=mute]'); b.innerHTML = muted ? I.mute : I.sound; b.classList.toggle('off', muted); }

  // ── Нажатия ──────────────────────────────────────────────────────────────
  const acts = {
    pause() { ui.screen('pause'); call('onPause', true); },
    resume() { ui.screen(back === 'pause' ? 'play' : back); call('onPause', false); },
    restart(b) { if (performance.now() < resetAt) { resetAt = 0; b.classList.remove('sure'); closeMap(); call('onRestart'); return; } resetAt = performance.now() + RESET_MS; b.classList.add('sure'); setTimeout(() => b.classList.remove('sure'), RESET_MS); ui.toast('Начать зал заново? Нажми ещё раз'); },
    mute() { muted = !muted; paintMute(); call('onMute', muted); },
    levels: openMap, mapclose: closeMap,
    next() { call('onNext'); },
    level(b) { closeMap(); call('onLevel', +b.dataset.i); },
    unlock() { prog.unlockAll = !prog.unlockAll; paintProgress(); call('onUnlockAll', prog.unlockAll); },
    reset(b) {
      if (performance.now() < resetAt) { resetAt = 0; prog = { levels: [], unlockAll: false }; closeMap(); paintProgress(); b.textContent = 'Сбросить прогресс'; call('onReset'); return; }
      resetAt = performance.now() + RESET_MS; b.textContent = 'Точно сбросить?'; setTimeout(() => { b.textContent = 'Сбросить прогресс'; }, RESET_MS);
    },
    upgrade(b) { if (performance.now() - choiceAt < CHOICE_GUARD_MS) return; choiceAt = Infinity; ui.screen('play'); call('onUpgrade', b.dataset.id); },
    shop(b) { call('onShop', b.dataset.id); },
    shopclose() { ui.screen(back); call('onShop', null); },
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) { if (!b.disabled) { call('onSound', b.dataset.a === 'upgrade' ? 'pick' : 'button'); acts[b.dataset.a]?.(b); } return; }
    if (e.target.closest('.map')) { closeMap(); return; }
    if (screen === 'title' && e.target.closest('.title')) call('onStart');
    if (screen === 'cinema' && e.target.closest('.cinema')) {
      const now = performance.now(); if (now < skipUntil) { skipUntil = 0; d.skip.classList.remove('on'); call('onSkip'); return; }
      skipUntil = now + SKIP_MS; d.skip.classList.add('on'); clearTimeout(ui.skipT); ui.skipT = setTimeout(() => d.skip.classList.remove('on'), SKIP_MS);
    }
  });
  // Нажатие, начатое на экране интерфейса, в игру не идёт. pointerup/cancel НЕ глотаем: палец мог начать джойстик до появления карт.
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  // ── Кино ─────────────────────────────────────────────────────────────────
  let fadeK = '', lbK = -1;
  ui.fade = (k, color = '#000') => { k = clamp(k); const s = k.toFixed(3) + color; if (s === fadeK) return; fadeK = s; d.fade.style.background = color; d.fade.style.opacity = k; d.fade.style.display = k ? 'block' : 'none'; };
  ui.letterbox = (k) => { k = +clamp(k).toFixed(3); if (k === lbK) return; lbK = k; d.lbT.style.transform = `translateY(${-100 * (1 - k)}%)`; d.lbB.style.transform = `translateY(${100 * (1 - k)}%)`; };

  ui.fade(0); ui.letterbox(0); setHud(0, false); paintProgress(); paintMute();
  return ui;
}
