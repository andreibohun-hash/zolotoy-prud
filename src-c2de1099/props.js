/* Находки под завалом: сундук, копилка-гусь, корона, граммофон, сейф, статуэтка селезня и поднос под башню монет.
   Модели — assets/props (ноль — центр дна, лицо +Z), сборка — tools/props. Масштаб уже запечён по FINDS. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const KINDS = ['chest', 'piggy', 'crown', 'gramophone', 'safe', 'statue'];
const OPENS = { chest: true, safe: true };          // открываются и остаются на полу
const ENV = { chest: .9, piggy: .7, crown: .95, gramophone: .85, safe: .85, statue: .85 };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const span = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = k => k * k * (3 - 2 * k);
const outCubic = k => 1 - Math.pow(1 - k, 3);
const outBack = (k, s = 1.9) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);

/* Окно зала в отражении очень яркое: мягко срезаем, чтобы металл не выгорал в белое и был виден рельеф */
const soft = (sh, k) => sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>',
  `#include <lights_fragment_maps>
  #ifdef USE_ENVMAP
    radiance *= ${k.toFixed(2)} / (${k.toFixed(2)} + max(radiance.r, max(radiance.g, radiance.b)));
  #endif`);
function calm(mat, k = 1.2) {
  mat.onBeforeCompile = sh => soft(sh, k);
  mat.customProgramCacheKey = () => 'prop-calm' + k;
  return mat;
}

/* Блик: светлая полоса, пробегающая по вещи, и тихий контровой кант — чтобы латунь не терялась на золоте */
function shine(mat, U) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); soft(sh, 1.2);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;\nuniform float uSweep, uGlint, uRim;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float band = vLoc.y + vLoc.x * .55 - uSweep; float g = exp(-band * band * 260.) * uGlint;
          float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.) * uRim;
          totalEmissiveRadiance += (diffuseColor.rgb * 2.2 + .25) * g + vec3(1., .86, .62) * rim; }`);
  };
  mat.customProgramCacheKey = () => 'prop-shine';
  return mat;
}

function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const haloTex = () => canvasTex(128, (c, s) => {
  const r = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,240,200,.5)'); r.addColorStop(1, 'rgba(255,220,150,0)'); c.fillStyle = r; c.fillRect(0, 0, s, s);
});
const raysTex = () => canvasTex(256, (c, s) => {
  c.translate(s / 2, s / 2);
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + (i % 2) * .13, w = .07 + (i % 3) * .035, g = c.createRadialGradient(0, 0, 4, 0, 0, s / 2);
    g.addColorStop(0, 'rgba(255,236,180,.95)'); g.addColorStop(1, 'rgba(255,200,90,0)'); c.fillStyle = g;
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, s / 2, a - w, a + w); c.closePath(); c.fill();
  }
});
const starTex = () => canvasTex(64, (c, s) => {
  c.translate(s / 2, s / 2); c.fillStyle = '#fff';
  for (let q = 0; q < 2; q++) { c.beginPath(); c.moveTo(-30, 0); c.quadraticCurveTo(0, -3, 30, 0); c.quadraticCurveTo(0, 3, -30, 0); c.fill(); c.rotate(Math.PI / 2); }
  const r = c.createRadialGradient(0, 0, 0, 0, 0, 10); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(-12, -12, 24, 24);
});

export async function loadProps({ base = 'assets/props/', renderer } = {}) {
  const gl = new GLTFLoader(), tl = new THREE.TextureLoader(), aniso = renderer ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
  const tex = async (file, srgb) => {
    const t = await tl.loadAsync(base + file); t.flipY = false; t.anisotropy = aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    renderer && renderer.initTexture(t); return t;
  };
  const [models, coinMap, trayGl] = await Promise.all([
    Promise.all(KINDS.map(async id => {
      const [g, map, orm] = await Promise.all([gl.loadAsync(base + id + '.glb'), tex(id + '.webp', true), tex(id + '-m.webp', false)]);
      return [id, { scene: g.scene, map, orm }];
    })).then(Object.fromEntries),
    tex('coin.webp', true), gl.loadAsync(base + 'tray.glb'),
  ]);
  const HALO = haloTex(), RAYS = raysTex(), STAR = starTex();

  /* ── поднос ── */
  const tray = new THREE.Group(); tray.name = 'tray';
  {
    let geo = null; trayGl.scene.traverse(o => { if (o.isMesh) geo = o.geometry; });
    const silver = new THREE.MeshStandardMaterial({ color: '#8d97a8', metalness: .85, roughness: .56, envMapIntensity: .75 });
    silver.onBeforeCompile = sh => {   // точёные круги на дне: серебро не превращается в белый блин под солнцем
      soft(sh, .8);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = length(position.xz);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vR;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float groove = smoothstep(.009, .003, abs(vR - .4)) + smoothstep(.007, .002, abs(vR - .2));
          diffuseColor.rgb *= (.93 + .07 * sin(vR * 190.)) * (1. - .34 * groove) * mix(.72, 1.18, smoothstep(.0, .5, vR));`);
    };
    silver.customProgramCacheKey = () => 'prop-tray';
    const m = new THREE.Mesh(geo, silver);
    m.castShadow = true; m.receiveShadow = true; tray.add(m);
  }

  const sprite = (map, color, k = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.renderOrder = 9; s.visible = false; return s;
  };
  const show = (s, a, size) => { s.visible = a > .004; if (s.visible) { s.material.opacity = Math.min(1, a); s.scale.setScalar(size); } };

  function make(f) {
    const src = models[f.id], U = { uSweep: { value: -2 }, uGlint: { value: 0 }, uRim: { value: .12 } };
    const skin = shine(new THREE.MeshStandardMaterial({ map: src.map, roughnessMap: src.orm, metalnessMap: src.orm, roughness: 1, metalness: 1, envMapIntensity: ENV[f.id] }), U);
    const velvet = new THREE.MeshStandardMaterial({ color: '#5c0f25', roughness: .95, metalness: 0, envMapIntensity: .35, emissive: new THREE.Color('#ff9a3a'), emissiveIntensity: 0 });
    const gold = calm(new THREE.MeshStandardMaterial({ map: coinMap, color: '#a86c14', roughness: .62, metalness: .66, envMapIntensity: .8, emissive: new THREE.Color('#ffb22e'), emissiveIntensity: 0 }));
    const paint = new THREE.MeshStandardMaterial({ color: '#1b3b2a', roughness: .62, metalness: 0, envMapIntensity: .7 });
    const brass = calm(new THREE.MeshStandardMaterial({ color: '#8c5d20', roughness: .56, metalness: .85, envMapIntensity: .7 }));
    const root = new THREE.Group(), body = src.scene.clone(true), part = {};
    root.name = 'find-' + f.id; root.add(body);
    body.traverse(o => {
      if (o.name === 'lid' || o.name === 'door') part.hinge = o;
      if (!o.isMesh) return;
      o.material = o.name.startsWith('velvet') ? velvet : /^(coins|gold)/.test(o.name) ? gold : o.name.startsWith('paint') ? paint : o.name.startsWith('brass') ? brass : skin;
      o.castShadow = o.material === skin; o.receiveShadow = true;
    });
    const box = new THREE.Box3().setFromObject(body);
    const star = sprite(STAR, '#fff4d6', 2.2); root.add(star);
    const halo = sprite(HALO, '#ffb948', 1), rays = sprite(RAYS, '#ffc45a', .9); root.add(halo, rays);
    const trail = Array.from({ length: 7 }, () => sprite(STAR, '#ffe3a0', 2));
    const it = { f, id: f.id, root, body, part, U, velvet, gold, mats: [skin, velvet, gold, paint, brass], star, halo, rays, trail, box, t: -1, k: 0, phase: (f.x * 1.7 + f.z * .9) % 6.283, done: false };
    root.position.set(f.x, 0, f.z); it.yaw = root.rotation.y = -f.x * .045;   // чуть довёрнуты лицом к середине зала
    return it;
  }

  let items = [], host = null;
  const clear = () => {
    for (const it of items) {
      host.remove(it.root); for (const s of it.trail) host.remove(s);
      for (const m of it.mats) m.dispose(); for (const s of [it.star, it.halo, it.rays, ...it.trail]) s.material.dispose();
    }
    items = [];
  };

  /* карта отражений — прямо в материал: только так действует envMapIntensity */
  const reflect = (m, env) => { if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; } };
  function setLevel(finds, scene) {
    if (host) clear(); host = scene;
    const env = scene.environment || null; reflect(tray.children[0].material, env);
    items = finds.map(f => { const it = make(f); for (const m of it.mats) reflect(m, env); scene.add(it.root); for (const s of it.trail) scene.add(s); if (f.got) finish(it); return it; });
  }

  /* взятая раньше: сундук стоит открытым, прочие убраны */
  function finish(it) {
    it.done = true;
    if (OPENS[it.id]) { pose(it, 9); } else it.root.visible = false;
  }

  /* Разборка: вещь в руках (hold), на постаменте (place); root двигает ведущий, здесь только блик и открывание */
  const item = n => items.find(i => i.f.n === n);
  function free(n, b) { const it = item(n); if (it) it.free = b; }
  function hold(n) { const it = item(n); if (it) { it.held = true; it.star.visible = false; } return it ? it.root : null; }
  function place(n, x, y, z, yaw, now) { const it = item(n); if (!it) return; it.held = false; it.placed = true; it.root.position.set(x, y, z); it.root.rotation.set(0, yaw, 0); it.root.scale.setScalar(1); it.t = now ? 9 : 0; }
  function shine1(it, t, k) { const c = ((t + it.phase) % 3.2) / 3.2, sw = span(c, 0, .3); it.U.uSweep.value = -.7 + sw * 2.1; it.U.uGlint.value = Math.sin(Math.PI * sw) * .5 * k; it.U.uRim.value = .12 + k * .08; }

  function collect(n) {
    const it = items.find(i => i.f.n === n) || items[n]; if (!it || it.t >= 0 || it.done) return;
    it.t = 0; it.k = 0; it.body.scale.set(1, 1, 1); it.star.visible = false; it.U.uGlint.value = 0;
  }

  /* открытое всплывает на кучу: за первые RISE секунд рывком с перехлёстом, дальше мягко следом за высотой */
  const RISE = .25;
  /* насколько сидит в монетах и куда клонится: у сундука проём сверху — клонится на камеру (10°),
     у сейфа спереди — запрокидывается (12°), чтобы смотреть проёмом вверх, и сидит мельче */
  const SEAT = { chest: { sink: .3, tilt: .175 }, safe: { sink: .12, tilt: -.21 } };
  /* поверхность кучи под вещью: середина или, если там воронка, средняя по краю — чтобы не тонуть в кратере */
  const heap = (core, f) => {
    if (!core || !core.height) return 0;
    const d = f.r; return Math.max(core.height(f.x, f.z), (core.height(f.x - d, f.z) + core.height(f.x + d, f.z) + core.height(f.x, f.z - d) + core.height(f.x, f.z + d)) / 4);
  };
  function ride(it, dt, core) {
    const seat = SEAT[it.id], y = Math.max(0, heap(core, it.f) - seat.sink), r = it.root;
    if (it.t >= 0 && it.t < RISE) r.position.y = y * outBack(it.t / RISE, 1.9);
    else { const d = (y - r.position.y) * (1 - Math.exp(-dt * 7)); r.position.y += Math.max(d, -1.5 * dt); }
    const k = it.t >= 0 && !it.done ? smooth(span(it.t, 0, RISE)) : 1;
    r.rotation.set(seat.tilt * k, it.yaw * (1 - k), 0, 'YXZ');
  }

  /* сундук и сейф: сжался и задрожал, всплывая → крышка отлетела с перехлёстом → вспышка изнутри → тихое свечение */
  function pose(it, t) {
    const b = it.body, safe = it.id === 'safe';
    t = t < .12 ? t : Math.max(.12, t - .1);   // крышка ждёт, пока вещь всплывёт
    const squash = Math.sin(Math.PI * span(t, 0, .17)), pop = Math.sin(Math.PI * span(t, .15, .42)), settle = Math.sin(span(t, .42, .7) * Math.PI) * .35;
    b.scale.set(1 + squash * .07 - pop * .04, 1 - squash * .1 + pop * .09 - settle * .06, 1 + squash * .07 - pop * .04);
    b.position.y = pop * .1;
    b.rotation.z = t < .2 ? Math.sin(t * 95) * .045 * span(t, 0, .2) : 0;
    const open = t < .15 ? -.05 * squash : outBack(span(t, .15, .62), safe ? 1.3 : 1.9);
    if (it.part.hinge) { if (safe) it.part.hinge.rotation.y = open * 1.9; else it.part.hinge.rotation.x = -open * 1.92; }
    const flash = smooth(span(t, .15, .27)) * (1 - smooth(span(t, .3, 1.25))), stay = smooth(span(t, .2, .8));
    it.velvet.emissiveIntensity = flash * .35 + stay * .02;
    it.gold.emissiveIntensity = flash * .55 + stay * .025;
    const cy = safe ? .5 : .55, cz = safe ? .36 : 0;
    it.halo.position.set(0, cy + flash * .25, cz); it.rays.position.set(0, cy + flash * .35, cz);
    show(it.halo, flash * .42 + stay * .07 * (1 - span(t, 1.6, 2.6) * .5), .9 + flash);
    it.rays.material.rotation = t * .7; show(it.rays, flash * .5, 1.2 + outCubic(span(t, .15, .9)) * 2.2);
  }

  /* остальное: присело → прыжок с оборотом → замерло на миг → улетело вверх к камере */
  const tmp = new THREE.Vector3();
  function fly(it, t) {
    const b = it.body, T = .9;
    const crouch = Math.sin(Math.PI * span(t, 0, .2)), jump = span(t, .15, .52), go = span(t, .58, T);
    const up = outBack(jump, 1.6) * 1.25, away = go * go * go;
    const stretch = Math.sin(Math.PI * span(t, .15, .42)), peak = Math.sin(Math.PI * span(t, .45, .66));
    const size = (1 + outCubic(jump) * .2 + peak * .1) * (1 - smooth(span(t, .66, T)) * .96);
    b.scale.set(size * (1 + crouch * .14 - stretch * .1), size * (1 - crouch * .22 + stretch * .2), size * (1 + crouch * .14 - stretch * .1));
    b.position.set(0, up + away * 2.6 - Math.sin(Math.PI * span(t, .58, .7)) * .14, away * 2.5);
    b.rotation.y = smooth(span(t, .12, .6)) * Math.PI * 2 + away * Math.PI * 1.5;
    b.rotation.z = Math.sin(jump * Math.PI * 2) * .13 * (1 - go);
    b.rotation.x = away * .5;
    const mid = (it.box.max.y - it.box.min.y) * .5 * size;
    const flare = Math.sin(Math.PI * span(t, .3, .8));
    it.halo.position.set(0, b.position.y + mid, b.position.z - .25); show(it.halo, flare * .7, 1.6 + flare * .7);
    it.rays.position.copy(it.halo.position); it.rays.material.rotation = t * 1.4; show(it.rays, flare * .85, 1.5 + outCubic(span(t, .3, .8)) * 1.6);
    it.U.uSweep.value = -.6 + span(t, .3, .62) * 1.9; it.U.uGlint.value = Math.sin(Math.PI * span(t, .3, .62));
    // шлейф искр вслед улетающей
    for (let i = 0; i < it.trail.length; i++) {
      const s = it.trail[i], born = .6 + i * .042, age = span(t, born, born + .34);
      if (t < born || age >= 1) { s.visible = false; continue; }
      const q = span(born, .58, T), w = q * q * q, a = i * 2.4;
      tmp.set(Math.sin(a) * .22, 1.25 + w * 2.6 + mid * .5 - age * .25 + Math.cos(a) * .15, w * 2.5).applyQuaternion(it.root.quaternion);
      s.position.copy(it.root.position).add(tmp); show(s, Math.sin(Math.PI * age), .34 * (1 - age * .5)); s.material.rotation = a + age * 2;
    }
    if (t >= T) b.visible = false;
  }

  function update(dt, t, core) {
    for (const it of items) {
      if (it.placed) { if (it.t < 9) it.t += dt; if (OPENS[it.id]) pose(it, it.t); else { const q = Math.sin(Math.PI * span(it.t, 0, .3)); it.body.scale.set(1 + q * .1, 1 - q * .14, 1 + q * .1); } shine1(it, t, 1); continue; }
      if (it.held) { it.body.scale.set(1, 1, 1); shine1(it, t, .6); continue; }
      if (it.done) { if (OPENS[it.id]) ride(it, dt, core), it.halo.material.opacity = .05 + Math.sin(t * 2.1 + it.phase) * .015; continue; }
      if (it.t >= 0) {
        it.t += dt;
        if (OPENS[it.id]) { ride(it, dt, core); pose(it, it.t); if (it.t > 2.7) { it.done = true; it.rays.visible = false; } }
        else { fly(it, it.t); if (it.t > 1.35) { it.done = true; it.root.visible = false; for (const s of it.trail) s.visible = false; } }
        continue;
      }
      // пока не взята: из-под монет видно — дышит и ловит блик; засыпана — стоит как влитая
      const f = it.f, out = core && core.height ? core.height(f.x, f.z) < f.h * .82 : !!it.free;
      it.k += ((out ? 1 : 0) - it.k) * (1 - Math.exp(-dt * 5)); if (it.k < .002) it.k = 0;
      const k = it.k, br = Math.sin(t * 2.6 + it.phase) * k;
      it.body.scale.set(1 - br * .012, 1 + br * .024, 1 - br * .012);
      const c = ((t + it.phase) % 2.4) / 2.4, sw = span(c, 0, .36);
      it.U.uSweep.value = -.7 + sw * 2.1; it.U.uGlint.value = Math.sin(Math.PI * sw) * .55 * k; it.U.uRim.value = .12 + k * (.1 + .06 * br);
      const tw = Math.sin(Math.PI * span(c, .3, .56)) * k, side = Math.floor((t + it.phase) / 2.4) % 2 ? -1 : 1;
      it.star.position.set(side * it.box.max.x * .55, it.box.max.y * (side > 0 ? .9 : .72), it.box.max.z * .8);
      it.star.material.rotation = c * 2.5; show(it.star, tw, .42 * (.5 + tw * .5));
    }
  }

  return { setLevel, collect, update, tray, item, free, hold, place };
}
