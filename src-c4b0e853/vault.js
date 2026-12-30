/* Хранилище: зал, колбы, дверь. Свет запечён в Blender тремя слоями (солнце, небо, лампы), цвет каждому слою даёт настроение.
   Модель и карты — assets/vault/, их делает tools/vault/. Материалы отдают линейный HDR, тонмаппинга здесь нет. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = (r, g, b, k = 1) => new THREE.Color(r * k, g * k, b * k), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };

/* Настроения: множители к слоям света, прямое солнце на героя и вещи, стекло окна, плафоны, лучи, яркость окружения. */
const MOODS = {
  day:    { sun: C(1, .80, .50, 5.4), sky: C(1, .92, .76, 2.35), lamp: C(1, .70, .40, 1.25), key: C(1, .88, .68), keyI: 3.6, glass: C(1.0, .72, .34, 1.55), zenith: C(.86, .84, .78, 1.25), bulb: C(1, .78, .46, 1.9), rays: C(1, .80, .48, .24), env: 1, moon: 0, stars: 0 },
  sunset: { sun: C(1, .50, .20, 4.2), sky: C(1, .74, .62, 2.3), lamp: C(1, .62, .32, 1.9), key: C(1, .62, .34), keyI: 3.6, glass: C(1.0, .46, .16, 2.9), zenith: C(.72, .40, .56, 1.4), bulb: C(1, .68, .35, 2.2), rays: C(1, .52, .20, .28), env: 1, moon: 0, stars: 0 },
  night:  { sun: C(.42, .62, 1, 2.6), sky: C(.36, .60, 1.05, 2.3), lamp: C(1, .64, .32, 2.1), key: C(.62, .78, 1), keyI: 2.3, glass: C(.13, .22, .52, 1.2), zenith: C(.04, .08, .24, 1.2), bulb: C(1, .70, .37, 2.8), rays: C(.40, .60, 1, .18), env: 1, moon: 1, stars: 1 },
  ruby:   { sun: C(1, .30, .24, 3.8), sky: C(1, .56, .62, 2.6), lamp: C(1, .58, .32, 2.1), key: C(1, .56, .46), keyI: 3.1, glass: C(1.0, .20, .13, 2.3), zenith: C(.36, .07, .22, 1.3), bulb: C(1, .62, .32, 2.4), rays: C(1, .28, .20, .24), env: 1, moon: 0, stars: .4 },
};
/* Мелочь без текстур собрана в одну сетку на узел: цвет, металл, шероховатость — в вершинах. */
const PAINT = {
  brass: [.74, .50, .20, 1, .32], brassd: [.50, .32, .13, 1, .42], copper: [.60, .27, .135, 1, .32], gold: [1, .66, .22, 1, .24], goldpile: [1, .62, .18, 1, .3], iron: [.16, .115, .06, 1, .42],
  steel: [.40, .42, .45, 1, .38], steelv: [.40, .44, .50, 1, .30], red: [.42, .018, .014, 0, .35], dark: [.07, .045, .025, 0, .7], greenv: [.030, .125, .082, 0, .24], blackv: [.030, .062, .050, 0, .26], walnutv: [.22, .095, .04, 0, .42], creamv: [.6, .5, .35, 0, .5], boardtop: [.34, .10, .06, 0, .8],
  silobrass: [.95, .70, .33, .86, .26], silodark: [.62, .42, .18, .8, .4],
  apron: [.020, .050, .038, 0, .35], apronb: [.74, .50, .20, 1, .4],
  glowwall: [1, .62, .2, 1, .5],
};
const TEXD = {   // материалы с картой света: картинка, метров на повтор, шероховатость, сила отражения
  floor: ['floor', 0, .30, 1.5], green: ['green', 2.4, .26, 1.1], walnut: ['walnut', 1.7, .46, .8], cream: ['cream', 2.2, .5, .7], plaster: [null, 1, .85, .3, C(.42, .33, .22)], velvet: [null, 1, .95, .1, C(.17, .012, .022)],
  portrait: ['portrait', 0, .5, .4, C(1.7, 1.6, 1.5)], steel: [null, 1, .36, 1.5, C(.33, .37, .43), 1], black: [null, 1, .24, 1.2, C(.034, .058, .048)],
};
const TYPE = [{ c: C(1, .51, .10), glow: C(1, .52, .09, .5), en: C(.80, .42, .04), r: .30 }, { c: C(.84, .88, .95), glow: C(.50, .74, 1, .62), en: C(.30, .44, .66), r: .28 }, { c: C(.92, .38, .17), glow: C(1, .30, .07, .72), en: C(.62, .12, .03), r: .32 }, { c: C(.03, .56, .27), glow: C(.05, .95, .40, .55), en: C(.01, .34, .14), r: .16, gem: 1 }, { c: C(.80, .03, .10), glow: C(1, .06, .16, .72), en: C(.50, .008, .04), r: .16, gem: 1 }];
const KEYS = ['gold', 'silver', 'copper', 'emerald', 'ruby'];

export async function loadVault({ base = 'assets/vault/', renderer }) {
  const TL = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = async (n, srgb = true, rep = true) => { const t = await TL.loadAsync(base + n + '.webp'); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; };
  const [gltf, lmS, lmK, lmL, envT, tFloor, tGreen, tWalnut, tCream, tPort, tTok, tPile] = await Promise.all([new GLTFLoader().loadAsync(base + 'vault.glb'), tex('lm_sun', false, false), tex('lm_sky', false, false), tex('lm_lamp', false, false), tex('env', false, false), tex('floor', true, false), tex('green'), tex('walnut'), tex('cream'), tex('portrait', true, false), tex('tokens', false, false), tex('pile', false)]);
  const T = { floor: tFloor, green: tGreen, walnut: tWalnut, cream: tCream, portrait: tPort }, meta = gltf.scene.userData, rg = meta.range;

  /* ---------- карта света: три серых слоя → один RGB на видеокарте ---------- */
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false;
  const pass = (mat, rt) => { const old = renderer.getRenderTarget(), tm = renderer.toneMapping, xr = renderer.xr.enabled; quad.material = mat; renderer.toneMapping = THREE.NoToneMapping; renderer.xr.enabled = false; renderer.setRenderTarget(rt); renderer.render(quad, qcam); renderer.setRenderTarget(old); renderer.toneMapping = tm; renderer.xr.enabled = xr; };
  const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', lmN = lmS.image.width;
  const lmRT = new THREE.WebGLRenderTarget(lmN, lmN, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, anisotropy: 4 });
  pass(new THREE.ShaderMaterial({ uniforms: { a: { value: lmS }, b: { value: lmK }, c: { value: lmL } }, vertexShader: VS, fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b, c; void main() { gl_FragColor = vec4(texture2D(a, vUv).r, texture2D(b, vUv).r, texture2D(c, vUv).r, 1.); }', depthTest: false }), lmRT); [lmS, lmK, lmL].forEach(t => t.dispose());

  /* ---------- окружение: запечённая панорама зала, те же три слоя ---------- */
  const eqRT = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false }); eqRT.texture.mapping = THREE.EquirectangularReflectionMapping; eqRT.texture.wrapS = THREE.RepeatWrapping;
  const U = { uLm: { value: lmRT.texture }, uC: { value: [C(1, 1, 1), C(1, 1, 1), C(1, 1, 1)] }, uSh: { value: C(1, 1, 1) } }, UX = { uLm: U.uLm, uC: { value: [C(1, .86, .66, 1.75), C(0, 0, 0), C(1, .64, .32, 1.3)] }, uSh: U.uSh }, uTime = { value: 0 }, uPlay = { value: 1 }, uBend = { value: 0 }, uShake = { value: V(0, 0, 0) }, uBulb = { value: C(1, 1, 1) }, uRay = { value: C(1, 1, 1) };
  const eqMat = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: envT }, c: { value: [C(1, 1, 1), C(1, 1, 1), C(1, 1, 1)] } }, vertexShader: VS, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec3 c[3];
    vec3 g(float i) { float y = clamp(vUv.y, .003, .997); vec3 q = texture2D(t, vec2(fract(vUv.x + .25), (y + i) / 3.)).rgb; return q * q * q * 24.; } void main() { gl_FragColor = vec4(g(2.) * c[0] + g(1.) * c[1] + g(0.) * c[2], 1.); }` });
  const pm = new THREE.PMREMGenerator(renderer); let pmRT = null; const bakeEnv = m => { eqMat.uniforms.c.value[0].copy(m.sun).multiplyScalar(.6); eqMat.uniforms.c.value[1].copy(m.sky).multiplyScalar(.95); eqMat.uniforms.c.value[2].copy(m.lamp).multiplyScalar(.9); pass(eqMat, eqRT); pmRT = pm.fromEquirectangular(eqRT.texture, pmRT); };
  const cur = {}; for (const k in MOODS.day) cur[k] = MOODS.day[k].isColor ? MOODS.day[k].clone() : MOODS.day[k]; bakeEnv(cur); const envMap = pmRT.texture;

  /* ---------- материал с запечённым светом: ни одной лампы в шейдере, отражение — комната с поправкой на место ---------- */
  function baked(o, { ext = false, lm = false, paint = false, floor = false, vert = '', uni = {}, occ = 1, soft = 1.6 } = {}) {
    const m = new THREE.MeshStandardMaterial({ envMap, ...o }); if (paint) m.vertexColors = true;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, ext ? UX : U, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${lm ? 'attribute vec2 uv1; varying vec2 vLm;' : 'attribute vec3 _light; varying vec3 vL;'}\n${paint ? 'attribute vec2 aPbr; varying vec2 vPbr;' : ''}\nattribute float aSouth; varying vec3 vWp; ${Object.keys(uni).map(k => `uniform ${uni[k].value.isVector3 ? 'vec3' : 'float'} ${k};`).join(' ')}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${lm ? 'vLm = uv1;' : 'vL = _light;'} ${paint ? 'vPbr = aPbr;' : ''} ${vert}`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz; if (aSouth > .5 && cameraPosition.z > 9.6) gl_Position = vec4(2., 2., 2., 1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uLm; uniform vec3 uC[3]; uniform vec3 uSh; ${lm ? 'varying vec2 vLm;' : 'varying vec3 vL;'} ${paint ? 'varying vec2 vPbr;' : ''} varying vec3 vWp;`)
        .replace('#include <roughnessmap_fragment>', paint ? 'float roughnessFactor = vPbr.y;' : '#include <roughnessmap_fragment>').replace('#include <metalnessmap_fragment>', paint ? 'float metalnessFactor = vPbr.x;' : '#include <metalnessmap_fragment>')
        .replace('#include <lights_fragment_begin>', `
          vec3 geometryPosition = - vViewPosition, geometryNormal = normal, geometryViewDir = normalize( vViewPosition ), geometryClearcoatNormal = vec3( 0. );
          vec3 bk = ${lm ? 'texture2D( uLm, vLm ).rgb' : 'vL'}; float ao = smoothstep( .02, .62, bk.g + bk.b * .6 + bk.r * .5 ); bk *= bk;
          float shd = 1.;
          ${floor ? `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow dls = directionalLightShadows[ 0 ]; shd = receiveShadow ? getShadow( directionalShadowMap[ 0 ], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.;
          #endif` : ''}
          vec3 irradiance = PI * ( bk.r * uC[0] * mix( .12, 1., shd ) + ( bk.g * uC[1] + bk.b * uC[2] ) * mix( .62, 1., shd ) ) , iblIrradiance = vec3( 0. ), radiance = vec3( 0. ), clearcoatRadiance = vec3( 0. ); irradiance /= 1. + max( irradiance.r, max( irradiance.g, irradiance.b ) ) * .045;`)
        .replace('#include <lights_fragment_maps>', `
          vec3 rv = reflect( - geometryViewDir, geometryNormal ); rv = normalize( mix( rv, geometryNormal, pow4( material.roughness ) ) ); rv = transformDirectionByInverseViewMatrix( rv, viewMatrix );
          ${ext ? '' : 'vec3 bA = ( vec3( 7.6, 11., 10.1 ) - vWp ) / rv, bB = ( vec3( -7.6, -.3, -10.1 ) - vWp ) / rv, bM = max( bA, bB ); float bT = max( .5, min( min( bM.x, bM.y ), bM.z ) ); rv = normalize( vWp + rv * bT - vec3( 0., 2.4, 1.5 ) );'}
          radiance = textureCubeUV( envMap, rv, material.roughness ).rgb; { float mx = max( radiance.r, max( radiance.g, radiance.b ) ); radiance *= ${floor ? '.9 / ( .9 + mx )' : `${soft.toFixed(2)} / ( ${soft.toFixed(2)} + mx ) * 1.35`}; } radiance *= envMapIntensity * mix( ${(1 - .85 * occ).toFixed(2)}, 1., ao ) * mix( .75, 1., shd );`);
    };
    m.customProgramCacheKey = () => [ext, lm, paint, floor, vert, occ, soft].join(); return m;
  }

  /* ---------- разбор GLB: узел_материал_свет → группы ---------- */
  const parts = {}; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (!o.isMesh) return; const [nd, mt, lit] = (o.userData.name || o.name).split('_'); (parts[nd] ||= []).push({ mt, lit, g: o.geometry, m: o.matrixWorld, uvs: o.userData.uvs }); });
  function merge(list, { south = [], as = {} } = {}) {      // склейка с распаковкой: координаты в метрах, uv в метрах
    const all = [...list, ...south]; let n = 0, ni = 0; for (const p of all) { n += p.g.attributes.position.count; ni += p.g.index.count; }
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), l = new Uint8Array(n * 4), lm = new Uint16Array(n * 2), col = new Float32Array(n * 3), pbr = new Uint8Array(n * 2), so = new Uint8Array(n), idx = new (n > 65535 ? Uint32Array : Uint16Array)(ni); let v = 0, k = 0; const p3 = new THREE.Vector3();
    for (const p of all) {
      const a = p.g.attributes, c = a.position.count, P = PAINT[as[p.mt] || p.mt] || PAINT.brass, s = south.includes(p) ? 255 : 0, ix = p.g.index;
      for (let i = 0; i < c; i++) {
        p3.fromBufferAttribute(a.position, i).applyMatrix4(p.m).toArray(pos, (v + i) * 3); nor[(v + i) * 4] = a.normal.getX(i) * 127; nor[(v + i) * 4 + 1] = a.normal.getY(i) * 127; nor[(v + i) * 4 + 2] = a.normal.getZ(i) * 127; uv[(v + i) * 2] = a.uv.getX(i) * p.uvs; uv[(v + i) * 2 + 1] = a.uv.getY(i) * p.uvs;
        if (a._light) { l[(v + i) * 4] = a._light.getX(i) * 255; l[(v + i) * 4 + 1] = a._light.getY(i) * 255; l[(v + i) * 4 + 2] = a._light.getZ(i) * 255; } if (a.uv1) { lm[(v + i) * 2] = a.uv1.getX(i) * 65535; lm[(v + i) * 2 + 1] = a.uv1.getY(i) * 65535; }
        col.set(P.slice(0, 3), (v + i) * 3); pbr[(v + i) * 2] = P[3] * 255; pbr[(v + i) * 2 + 1] = P[4] * 255; so[v + i] = s;
      }
      for (let i = 0; i < ix.count; i++) idx[k++] = ix.getX(i) + v; v += c;
    }
    const g = new THREE.BufferGeometry(), A = (nm, arr, s, norm) => g.setAttribute(nm, new THREE.BufferAttribute(arr, s, norm)); A('position', pos, 3); A('normal', nor, 4, true); A('uv', uv, 2); A('aSouth', so, 1, true); if (all[0].lit === 'T') A('uv1', lm, 2, true); else { A('_light', l, 4, true); A('color', col, 3); A('aPbr', pbr, 2, true); } g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  const FREE = ['window', 'glass', 'glow', 'lampglass', 'cove'], mats = {};
  const texMat = (n, ext) => { const k = n + (ext ? 'x' : ''); if (mats[k]) return mats[k]; const [t, rep, rough, env, col, metal = 0] = TEXD[n]; let map = null; if (t) { map = T[t]; if (rep) map.repeat.set(1 / rep, 1 / rep); } return mats[k] = baked({ map, color: col || (ext && (n === 'floor' || n === 'cream') ? n === 'floor' ? C(.8, .8, .8) : C(.42, .40, .37) : 0xffffff), roughness: rough, metalness: metal, envMapIntensity: ext && n === 'floor' ? .45 : env }, { lm: true, ext, floor: n === 'floor', occ: n === 'floor' ? .6 : 1 }); };
  const bulbMat = new THREE.ShaderMaterial({ uniforms: { uBulb }, vertexShader: 'attribute float aSouth; varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; if (aSouth > .5 && cameraPosition.z > 9.6) gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'varying vec3 vN, vV; uniform vec3 uBulb; void main() { float k = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uBulb * (.42 + .75 * k * k), 1.); }' });
  const paintMat = baked({ color: 0xffffff }, { paint: true }), siloMat = baked({ color: 0xffffff }, { paint: true, occ: .45, soft: 2.6 }), paintX = baked({ color: 0xffffff }, { paint: true, ext: true });
  function group(nd, { ext = false, south = null, mat = null } = {}) {
    const g = new THREE.Group(), by = {}, S = {}; g.name = nd; const put = (list, o) => { for (const p of list || []) { const k = FREE.includes(p.mt) ? (p.mt === 'cove' ? 'lampglass' : p.mt) : p.lit === 'T' ? p.mt : 'paint'; ((o[k] ||= [])).push(p); } }; put(parts[nd], by); put(south && parts[south], S);
    for (const k of new Set([...Object.keys(by), ...Object.keys(S)])) { const m = new THREE.Mesh(merge(by[k] || [], { south: S[k] }), k === 'paint' ? mat || (ext ? paintX : paintMat) : k === 'lampglass' ? bulbMat : FREE.includes(k) ? null : texMat(k, ext)); m.name = nd + '.' + k; m.matrixAutoUpdate = false; if (k === 'floor') m.receiveShadow = true; g.add(m); g.userData[k] = m; }
    return g;
  }

  /* ---------- зал ---------- */
  const root = new THREE.Group(); root.name = 'vault'; const hall = group('hall', { south: 'south' }); root.add(hall);
  const [wc, ws, wr] = meta.win, SUN = V(...meta.sun);
  const winU = { uTime, glass: { value: C(1, 1, 1) }, zen: { value: C(1, 1, 1) }, moon: { value: 0 }, stars: { value: 0 } };
  hall.userData.window.material = new THREE.ShaderMaterial({ uniforms: winU, vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 vP; uniform float uTime, moon, stars; uniform vec3 glass, zen;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() { float y = vP.y, r = length(vP), a = atan(vP.y, vP.x) / 3.14159 * 12.; vec3 c = mix(glass, zen, smoothstep(.05, 1.05, y));
      float d = length(vP - vec2(-.42, .60)); c += glass * (1. - moon) * (exp(-d * 3.2) * 1.3);
      float m = (1. - smoothstep(.145, .155, d)), cr = .82 + .18 * smoothstep(.02, .06, length(vP - vec2(-.38, .63))); c = mix(c, vec3(2.3, 2.5, 2.7) * cr, m * moon); c += moon * vec3(.25, .36, .62) * exp(-d * 4.5);
      vec2 g = vP * 34.; vec2 q = floor(g); float s = step(.93, h(q)) * (1. - smoothstep(0., .22, length(fract(g) - .5))); c += stars * s * (.6 + .4 * sin(uTime * 1.7 + h(q.yx) * 40.)) * 1.4 * smoothstep(.2, .5, y) * (1. - m);
      for (int i = 0; i < 2; i++) { float f = float(i), n = 9. + f * 6., x = vP.x * n + f * 3.7, b = floor(x), H = (.07 + .20 * h(vec2(b, f + 3.)) - f * .035) * (1. - .35 * abs(vP.x)); float t = fract(x) - .5; H += step(abs(t), .22) * .035 + step(abs(t), .06) * .05 * step(.5, h(vec2(b, 9.))); vec3 bc = mix(glass, zen, .5) * mix(.52, .30, f); vec2 w = vec2(fract(x * 4.), fract(y * 46.)); float lit = step(.62, h(vec2(floor(x * 4.), floor(y * 46.) + f * 31.))) * step(.3, w.x) * step(.4, w.y) * moon; bc += lit * vec3(1.2, .72, .28); if (y < H) c = bc; }
      vec2 cell = vec2(floor(a), floor(r * 4.)); c *= .90 + .16 * h(cell) + .05 * sin(vP.x * 60. + vP.y * 23.); gl_FragColor = vec4(c, 1.); }` });

  /* лучи: косые полотна вдоль солнца, шум по ширине; у самой камеры тают, иначе весь кадр в молоке */
  const rays = (() => {
    const pos = [], uv = [], ix = []; const S = [[-1.3, 7.3, 3.2], [1.2, 7.7, 3.0], [-.4, 8.6, 5.0], [.6, 9.5, 3.4]];
    S.forEach(([x, y, w], i) => { const L = (y - .05) / -SUN.y, o = V(x, y, -9.75), e = o.clone().addScaledVector(SUN, L); for (const [p, v] of [[o, 0], [e, 1]]) for (const s of [-1, 1]) { pos.push(p.x + s * w / 2 * (1 + v * .1), p.y, p.z); uv.push(s * .5 + .5 + i * 2, v); } const b = i * 4; ix.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime, uRay, uPlay }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; varying vec3 vE; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vE = p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: `varying vec2 vUv; varying vec3 vE; uniform float uTime, uPlay; uniform vec3 uRay;
      float h(float x) { return fract(sin(x * 91.7) * 4375.5); } float n(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.), f * f * (3. - 2. * f)); }
      void main() { float s = floor(vUv.x / 2.), u = vUv.x - s * 2.; float e = smoothstep(0., .22, u) * (1. - smoothstep(.78, 1., u)); float b = .35 + .65 * smoothstep(.25, .8, n(u * 7. + s * 13. + uTime * .05)) * (.6 + .4 * n(u * 19. - uTime * .08 + s * 5.)); float v = smoothstep(0., .05, vUv.y) * pow(clamp(1. - vUv.y, 0., 1.), 1.15) * (.82 + .18 * n(vUv.y * 5. - uTime * .12 + u * 2.)); gl_FragColor = vec4(uRay * e * b * v * smoothstep(1.2, 6., length(vE)) * uPlay, 1.); }` })); m.renderOrder = 8; m.frustumCulled = false; root.add(m); return m;
  })();
  /* пылинки в лучах */
  const dust = (() => {
    const n = 130, p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([(Math.random() - .5) * 11, Math.random() * 8 + .4, Math.random() * 13 - 9], i * 3); s[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1)); const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime, uRay }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float s; uniform float uTime; varying float vA; void main() { vec3 p = position; float t = uTime * (.05 + s * .05); p.x += sin(t * 2.1 + s * 40.) * .8; p.y = mod(p.y + t * .7, 8.) + .3; p.z += cos(t * 1.7 + s * 23.) * .7; vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; float k = (8.6 - p.y) / ${(-SUN.y).toFixed(3)}, x = abs(p.x - k * ${SUN.x.toFixed(3)}), z = p.z + 9.75 - k * ${SUN.z.toFixed(3)}; vA = (.25 + .75 * (1. - smoothstep(1.2, 3., x)) * (1. - smoothstep(1.2, 3.2, abs(z)))) * (.5 + .5 * sin(uTime * (.7 + s) + s * 90.)) * smoothstep(1.2, 3.5, -q.z); gl_PointSize = clamp((14. + 22. * s) / -q.z * ${(renderer.getPixelRatio()).toFixed(1)}, 1.5, 9.); }`, fragmentShader: 'varying float vA; uniform vec3 uRay; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uRay * 3.4 * vA * (1. - smoothstep(.1, 1., d)), 1.); }' })); m.frustumCulled = false; m.renderOrder = 9; root.add(m); return m;
  })();

  /* солнце для героя, вещей и тени на полу; стены его не видят — у них свет запечён */
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.position.copy(SUN).multiplyScalar(-20); root.add(sun, sun.target);

  /* ---------- трамплин ---------- */
  const bendG = 'float bt = max( 0., ( transformed.z + 8. ) / 2.2 ); transformed.y -= uBend * .55 * bt * bt * ( 1.5 - .5 * bt );', boardG = group('board', { mat: baked({ color: 0xffffff }, { paint: true, vert: bendG, uni: { uBend } }) }); root.add(boardG);
  const board = { object: boardG, tip: V(0, 5.83, -5.85), k: 0, bend(k) { board.k = k; uBend.value = k; board.tip.y = 5.83 - .55 * k; } };

  /* ---------- трубы ---------- */
  const shakeV = 'transformed += uShake * ( .4 + .6 * sin( position.z * 3. + position.x * 5. ) );', pipeG = group('pipes', { mat: baked({ color: 0xffffff }, { paint: true, vert: shakeV, uni: { uShake }, soft: .8 }) }); root.add(pipeG);
  const mouths = meta.mouths.map(m => V(...m)), caps = new THREE.InstancedMesh(merge(parts.cap), paintMat, mouths.length); caps.frustumCulled = false; root.add(caps); const capK = mouths.map(() => 0), M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E3 = new THREE.Euler(); let shake = 0;
  const setCap = i => { const k = capK[i], a = clamp(k / .25), f = clamp((k - .25) / .75), T_ = f * 1.25, p = mouths[i], s = i % 2 ? 1 : -1, j = a * (1 - f) * .035; E3.set(f * 5.2 * s, f * 3, f * 3.7); M4.compose(V(p.x + s * f * 1.7 + (Math.random() - .5) * j, p.y - .02 - a * .03 - (T_ * T_ * 6.5), p.z + f * 1.1 + (Math.random() - .5) * j), Q4.setFromEuler(E3), V(1, 1, 1).multiplyScalar(k >= 1 ? 1e-4 : 1)); caps.setMatrixAt(i, M4); caps.instanceMatrix.needsUpdate = true; }; mouths.forEach((_, i) => setCap(i));
  const pipes = { points: mouths.map(m => m.clone().setY(m.y - .12)), shake(k) { shake = k; }, burst(i, k = 1) { capK[i] = clamp(k); setCap(i); }, reset() { capK.fill(0); mouths.forEach((_, i) => setCap(i)); } };

  /* ---------- дверь снаружи ---------- */
  const X = new THREE.Group(); X.name = 'exterior'; X.position.set(0, 0, 60); const [YC, RD] = meta.door, gk = { value: 0 }; const front = group('ext', { ext: true }); X.add(front); for (const s of [-1, 1]) { const w = new THREE.Group(); front.traverse(o => { if (o.isMesh) w.add(new THREE.Mesh(o.geometry, o.material)); }); w.position.x = s * 14; X.add(w); }   /* горизонтальному кадру одной стены мало */ const door = group('door', { ext: true }); door.position.set(-RD - .28, YC, .3); X.add(door);
  const wheel = group('wheel', { ext: true }), bolts = group('bolts', { ext: true }); wheel.position.set(RD + .28, 0, .26); bolts.position.set(RD + .28, 0, -.3); door.add(wheel, bolts);
  const inside = group('inside', { ext: true }), glowU = { gk, uTime }; inside.userData.glow.material = new THREE.ShaderMaterial({ uniforms: glowU, vertexShader: VS.replace('gl_Position = vec4(position.xy, 0., 1.)', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.)'), fragmentShader: 'varying vec2 vUv; uniform float gk, uTime; void main() { vec2 p = vUv - vec2(.5, .42); float d = length(p), a = atan(p.y, p.x), r = .85 + .15 * sin(a * 9. + uTime * .3) * sin(a * 5. - uTime * .2); gl_FragColor = vec4(mix(vec3(1., .82, .46) * 3.4, vec3(1., .46, .09) * .9, smoothstep(0., .55, d / r)) * gk, 1.); }' }); X.add(inside);
  { // гора монет за дверью
    const N = 260, m = new THREE.InstancedMesh(new THREE.CylinderGeometry(.17, .17, .045, 16), new THREE.MeshStandardMaterial({ color: C(1, .56, .13), metalness: .9, roughness: .3, envMap, envMapIntensity: 1.5, emissive: C(1, .42, .06), emissiveIntensity: .22 }), N), Q = new THREE.Quaternion(), E = new THREE.Euler(), M = new THREE.Matrix4(); let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, H = (x, z) => YC - 1.7 + .9 * Math.exp(-(((x - .5) / 1.2) ** 2) - ((z + 3.1) / 1.0) ** 2) + .55 * Math.exp(-(((x + 1.1) / .8) ** 2) - ((z + 2.4) / .8) ** 2);
    for (let i = 0; i < N; i++) { const x = (rnd() - .5) * 3.9, z = -.9 - rnd() * 2.7; m.setMatrixAt(i, M.compose(V(x, H(x, z) + .03 + rnd() * .06, z), Q.setFromEuler(E.set(.35 + (rnd() - .5) * 1.1, 0, (rnd() - .5) * 1.1)), V(1, 1, 1))); } m.name = 'inside.coins'; inside.add(m);
  }
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({ uniforms: glowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VS.replace('gl_Position = vec4(position.xy, 0., 1.)', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.)'), fragmentShader: 'varying vec2 vUv; uniform float gk, uTime; void main() { vec2 p = vUv - .5; float d = length(p) * 2., a = atan(p.y, p.x); float r = .55 + .45 * sin(a * 11. + uTime * .25) * sin(a * 7. - uTime * .17); gl_FragColor = vec4(vec3(1., .66, .24) * gk * .5 * pow(max(0., 1. - d), 1.6) * (.7 + .6 * r), 1.); }' })); gl.position.set(0, YC, .7); gl.renderOrder = 7; gl.visible = false; X.add(gl); let doorK = 0, lightK = 0;
  const slitU = { k: { value: 0 }, uTime }, slit = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({ uniforms: slitU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VS.replace('gl_Position = vec4(position.xy, 0., 1.)', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.)'), fragmentShader: `varying vec2 vUv; uniform float k, uTime; void main() { vec2 p = (vUv - .5) * 8.; float r = length(p), a = atan(p.y, p.x), o = r - ${(RD + .02).toFixed(3)}; float w = .72 + .28 * sin(a * 3. + uTime * .5) * sin(a * 7. - uTime * .31), s = .55 + .45 * sin(a * 23. + uTime * .2) * sin(a * 13. - uTime * .13); vec3 c = vec3(1., .74, .34) * 4.2 * (1. - smoothstep(.012, .055, abs(o))) + vec3(1., .58, .18) * (exp(-abs(o) * (o > 0. ? 5. : 11.)) * .85 + (o > 0. ? exp(-o * 1.9) * .34 * s : 0.)); gl_FragColor = vec4(c * k * w * (1. - smoothstep(3.2, 4., r)), 1.); }` })); slit.position.set(0, YC, .33); slit.renderOrder = 7; X.add(slit);
  const exterior = { root: X, door, wheel(a) { wheel.rotation.z = a; }, open(k) { doorK = clamp(k); const b = smooth(doorK / .16); bolts.scale.set(1 - .13 * b, 1 - .13 * b, 1); door.rotation.y = -1.92 * smooth((doorK - .12) / .88); exterior.light(lightK); }, light(k) { lightK = k; gk.value = k; UX.uC.value[1].setRGB(1.6 * k, 1.0 * k, .38 * k).multiplyScalar(smooth(doorK * 1.6) * rg.xgold * .16); gl.visible = k * doorK > .02; inside.visible = doorK > .01; slit.visible = k > .01 && doorK < .9; slitU.k.value = k * (1 - doorK); } }; UX.uC.value[0].multiplyScalar(rg.xkey); UX.uC.value[2].multiplyScalar(rg.xlamp); exterior.open(0); root.add(X);

  /* ---------- колбы ---------- */
  const pal = { as: { brass: 'silobrass', brassd: 'silodark' } }, siloG = { body: merge(parts.silo, pal), glass: merge(parts.glass), lid: merge(parts.lid, pal) }, Y0 = .72, Y1 = 2.30, RC = .745, FACES = [0, Math.PI / 2, -Math.PI / 2];
  const glassMat = t => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .06, metalness: 0, envMap, envMapIntensity: 1.3, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide }), uTint = { value: TYPE[t].glow }; m.userData.uSel = { value: 0 };
    m.onBeforeCompile = s => { s.uniforms.uTint = uTint; s.uniforms.uSel = m.userData.uSel; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = ( position.y - .72 ) / 1.6;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform vec3 uTint; uniform float uSel;').replace('#include <opaque_fragment>', 'float fr = pow( clamp( 1. - abs( dot( normal, normalize( vViewPosition ) ) ), 0., 1. ), 2.5 ), g = ( .10 + .46 * pow( clamp( 1. - vH, 0., 1. ), 1.6 ) + .22 * fr ) * ( 1. + uSel ); vec3 sp = min( totalSpecular, vec3( 2. ) ); gl_FragColor = vec4( sp * 1.1 + uTint * g, clamp( .10 * g + fr * .22 + dot( sp, vec3( .22 ) ), 0., .7 ) );').replace('#include <premultiplied_alpha_fragment>', ''); }; return m; };
  const enamelG = new THREE.CylinderGeometry(.865, .885, .25, 40, 1, true);
  const colG = new THREE.CylinderGeometry(RC, RC, Y1 - Y0, 40, 1, true); { const u = colG.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2, u.getY(i) * (Y1 - Y0) / 2.32); }
  const topG = new THREE.CircleGeometry(RC, 28); topG.rotateX(-Math.PI / 2); { const u = topG.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * .64, u.getY(i) * .64); }
  const shapeOf = (t, R) => { const s = new THREE.Shape(), N = t === 1 ? 72 : t === 3 ? 8 : t === 4 ? 6 : 36; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + (t === 3 ? Math.PI / 8 : t === 4 ? Math.PI / 2 : 0), r = R * (t === 1 ? .945 + .055 * Math.abs(Math.cos(a * 6)) ** .7 * 1 : 1); i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } if (t === 2) { const h = new THREE.Path(), q = R * .2; h.moveTo(-q, -q); h.lineTo(-q, q); h.lineTo(q, q); h.lineTo(q, -q); h.closePath(); s.holes.push(h); } return s; };
  const tokenGeo = (t, R, d, bev) => { const g = new THREE.ExtrudeGeometry(shapeOf(t, R - bev), { depth: d - bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 1 }), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (t % 3 + .5 + p.getX(i) / R * .485) / 3, (1 - Math.floor(t / 3) + .5 + p.getY(i) / R * .485) / 2); return g; };
  const nrmChunk = (k, flip) => `vec3 mt = texture2D( normalMap, vNormalMapUv ).xyz; vec3 mapN = vec3( ( mt.xy * 2. - 1. ) * ${k.toFixed(2)}, 0. ); mapN.z = sqrt( max( .05, 1. - dot( mapN.xy, mapN.xy ) ) ); normal = normalize( tbn * mapN );`;
  const metalMat = (t, map, body, k, extra = {}) => { const y = TYPE[t], m = new THREE.MeshStandardMaterial({ color: y.c, metalness: y.gem ? .3 : map === tTok ? .72 : .9, roughness: y.r, envMap, envMapIntensity: 1.2, normalMap: map, emissive: y.c, emissiveIntensity: y.gem ? .34 : .10, ...extra }), un = body ? { uLvl: { value: 0 } } : {}; m.userData = un; m.onBeforeCompile = s => { Object.assign(s.uniforms, un); if (body) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY; uniform float uLvl;').replace('#include <map_fragment>', 'if ( vY > uLvl ) discard;'); } s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', nrmChunk(k)).replace('#include <opaque_fragment>', `${body || map === tPile ? 'float oc = mt.z; outgoingLight *= mix( .10, 1.12, oc * oc );' : 'outgoingLight *= mix( .30, 1.15, smoothstep( .15, .85, mt.z ) );'}\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'mt' + !!body + k + (map === tPile); return m; };
  const TK = KEYS.map((_, t) => ({ token: null, coin: null })), haloT = (() => { const n = 64, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const r = Math.hypot(i % n - n / 2 + .5, (i / n | 0) - n / 2 + .5) / (n / 2), v = 255 * Math.max(0, 1 - r) ** 2; d.set([v, v, v, 255], i * 4); } const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
  const glowG = (() => {                                   // сияние: пятно на полу, у жетонов, в воронке и кромка воронки
    const pos = [], uv = [], ix = [], q = (c, u, v, r) => { const b = pos.length / 3; for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(c.x + (u.x * a + v.x * d) * r, c.y + (u.y * a + v.y * d) * r, c.z + (u.z * a + v.z * d) * r); uv.push(a * .5 + .5, d * .5 + .5); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    q(V(0, .03, 0), V(1, 0, 0), V(0, 0, -1), 2.3); q(V(0, 2.75, 0), V(1, 0, 0), V(0, 0, -1), .95); for (const a of FACES) { const e = V(0, 1, 0), n = V(0, Math.sin(.5), Math.cos(.5)).applyAxisAngle(e, a), u = V(1, 0, 0).applyAxisAngle(e, a), v = V(0, Math.cos(.5), -Math.sin(.5)).applyAxisAngle(e, a); q(V(0, .46, .97).applyAxisAngle(e, a).addScaledVector(n, .13), u, v, .95); }
    const N = 40, b = pos.length / 3; for (let i = 0; i <= N; i++) for (const [r, h, k] of [[.80, 3.05, .5], [.88, 3.05, 1], [.80, 3.05, 0]].slice(0, 2)) { const a = i / N * Math.PI * 2; pos.push(Math.cos(a) * r, h, Math.sin(a) * r); uv.push(.5, .5 + (r > .85 ? .36 : 0)); } for (let i = 0; i < N; i++) ix.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
  })();
  const shadG = new THREE.PlaneGeometry(3.4, 3.4); shadG.rotateX(-Math.PI / 2); const shadM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: VS.replace('gl_Position = vec4(position.xy, 0., 1.)', 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.)'), fragmentShader: 'varying vec2 vUv; void main() { float r = length(vUv - .5) * 3.4; gl_FragColor = vec4(0., 0., 0., .72 * (1. - smoothstep(.95, 1.65, r))); }', polygonOffset: true, polygonOffsetFactor: -2 });
  { const m = new THREE.Mesh(tokenGeo(0, .70, .10, .03), metalMat(0, tTok, false, 1.0, { envMapIntensity: 1.5, emissiveIntensity: .22 })); m.position.set(RD + .28, 0, .02); door.add(m); }   // медальон на двери — та же монета
  function makeSilo(typeId) {
    const t = typeof typeId === 'string' ? KEYS.indexOf(typeId) : typeId | 0, y = TYPE[t], K = TK[t], g = new THREE.Group(); g.name = 'silo.' + KEYS[t];
    K.token ||= tokenGeo(t, .385, .07, .022); K.coin ||= tokenGeo(t, .17, .045, .008); K.tokenM ||= metalMat(t, tTok, false, 1.0); K.coinM ||= metalMat(t, tTok, false, .7);
    const body = new THREE.Mesh(siloG.body, siloMat), glass = new THREE.Mesh(siloG.glass, glassMat(t)), en = new THREE.Mesh(enamelG, K.enM ||= new THREE.MeshStandardMaterial({ color: y.en, roughness: .3, metalness: .1, envMap, emissive: y.en, emissiveIntensity: .25 })), sh = new THREE.Mesh(shadG, shadM); sh.position.y = .012; sh.renderOrder = -1; body.castShadow = true; en.position.y = .475; glass.renderOrder = 5;
    const tok = new THREE.InstancedMesh(K.token, K.tokenM, 6), e = V(0, 1, 0), setTok = s => FACES.forEach((a, i) => { Q4.setFromEuler(E3.set(-.5, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(e, a)); tok.setMatrixAt(i, M4.compose(V(0, .46 + .022, .97 + .032).applyAxisAngle(e, a), Q4, V(s, s, s))); tok.setMatrixAt(i + 3, M4.compose(V(0, 3.0, .87).applyAxisAngle(e, a), Q4, V(.92 * s, .92 * s, .92 * s))); tok.instanceMatrix.needsUpdate = true; }); setTok(1);
    const colM = metalMat(t, tPile, true, 1), topM = metalMat(t, tPile, false, 1), col = new THREE.Mesh(colG, colM), top = new THREE.Group(), topD = new THREE.Mesh(topG, topM), N = 34, cap = new THREE.InstancedMesh(K.coin, K.coinM, N); col.position.y = (Y0 + Y1) / 2; top.add(topD, cap); let sd = t * 77 + 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) { const r = i < 15 ? RC - .15 : Math.sqrt(rnd()) * (RC - .2), a = i < 15 ? i / 15 * 6.283 + rnd() * .3 : rnd() * 6.283; cap.setMatrixAt(i, M4.compose(V(Math.cos(a) * r, .005 + (1 - r) * .07 + rnd() * .04, Math.sin(a) * r), Q4.setFromEuler(E3.set(-Math.PI / 2 + (rnd() - .5) * .75, (rnd() - .5) * .75, rnd() * 6.28)), V(1, 1, 1))); }
    const lid = new THREE.Mesh(siloG.lid, siloMat); lid.position.set(0, 3.04, -.8); lid.visible = false; lid.castShadow = true;
    const glowM = new THREE.MeshBasicMaterial({ map: haloT, color: y.c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), glow = new THREE.Mesh(glowG, glowM); glow.renderOrder = 6; glow.visible = false;
    g.add(body, en, sh, col, top, tok, glass, lid, glow); const bright = y.c.clone().lerp(C(1, 1, 1), .12).multiplyScalar(y.gem ? 2.2 : 1.1);
    let lvl = 0, to = 0, vel = 0, sel = 0, selT = 0, fl = 0, flK = 0, flC = bright, pop = 0; const mouth = V(0, 3, 0);
    const apply = () => { const L = lvl * (Y1 - Y0 - .1), on = lvl > .004; col.visible = top.visible = on; colM.userData.uLvl.value = L - (Y1 - Y0) / 2; top.position.y = Y0 + L; }; apply();
    return {
      root: g, type: t, radius: .85, get mouth() { g.updateWorldMatrix(true, false); return mouth.set(0, 3.0, 0).applyMatrix4(g.matrixWorld); }, get level() { return lvl; },
      setFill(n, capN) { to = capN ? clamp(n / capN) : 0; if (to === 0) { lvl = vel = 0; apply(); } }, select(b) { selT = b ? 1 : 0; }, flash(kind = 'ok') { fl = 1; flK = kind === 'full' ? 1 : 0; pop = kind === 'full' ? 1 : .35; },
      lid(k) { k = clamp(k); lid.visible = k > .001; const a = clamp(k / .8), b = k > .8 ? Math.sin((k - .8) / .2 * Math.PI) * .09 : 0; lid.rotation.x = -2.0 * (1 - a * a) - b; lid.scale.setScalar(.6 + .4 * smooth(k / .3)); },
      update(dt) {
        const d = Math.min(dt, .05); vel += ((to - lvl) * 60 - vel * 13) * d; lvl = clamp(lvl + vel * d); if (Math.abs(to - lvl) > 1e-4 || Math.abs(vel) > 1e-4) apply();
        sel += (selT - sel) * (1 - Math.exp(-d * 9)); fl = Math.max(0, fl - d * (flK ? 1.3 : 4)); pop = Math.max(0, pop - d * 3); const b = sel * (.30 + .05 * Math.sin(uTime.value * 3)) + fl * (flK ? 1.5 : .45); glow.visible = b > .01; glass.material.userData.uSel.value = sel * .7 + fl * 1.2; if (glow.visible) glowM.color.copy(flC).multiplyScalar(b); setTokIf(1 + pop * .16 * Math.sin(pop * 9));
      },
      dispose() { colM.dispose(); topM.dispose(); glowM.dispose(); glass.material.dispose(); cap.dispose(); tok.dispose(); },
    };
    function setTokIf(s) { if (Math.abs(s - (g.userData.ts || 1)) > .002 || (pop === 0 && g.userData.ts !== 1)) { g.userData.ts = s; setTok(s); } }
  }

  /* ---------- настроение ---------- */
  let from = null, mood = 'day', envK = 1, envFrom = '';
  function setMood(name, k = 1) {
    const m = MOODS[name] || MOODS.day; k = clamp(k); if (!from || name !== mood) { from = {}; for (const q in cur) from[q] = cur[q].isColor ? cur[q].clone() : cur[q]; mood = name; envK = 0; }
    for (const q in m) m[q].isColor ? cur[q].copy(from[q]).lerp(m[q], k) : cur[q] = from[q] + (m[q] - from[q]) * k;
    const c = U.uC.value; c[0].copy(cur.sun).multiplyScalar(rg.sun); c[1].copy(cur.sky).multiplyScalar(rg.sky); c[2].copy(cur.lamp).multiplyScalar(rg.lamp * .5); sun.color.copy(cur.key); sun.intensity = cur.keyI; winU.glass.value.copy(cur.glass); winU.zen.value.copy(cur.zenith); winU.moon.value = cur.moon; winU.stars.value = cur.stars; uBulb.value.copy(cur.bulb); uRay.value.copy(cur.rays);
    if (k >= 1 || Math.abs(k - envK) > .2) { if (envK !== k || k < 1) bakeEnv(cur); envK = k; } if (k >= 1) from = null;
  }
  setMood('day', 1);
  function setPlay(on) { pipeG.visible = caps.visible = boardG.visible = !on; uPlay.value = on ? .6 : 1; }   // в игре всё, что висит между камерой и полем, спрятано
  function update(dt, t) { uTime.value = t === undefined ? uTime.value + dt : t; const T_ = uTime.value, s = shake * .06; uShake.value.set(Math.sin(T_ * 61) * s, Math.sin(T_ * 73 + 1) * s * .8, Math.sin(T_ * 53 + 2) * s); if (shake > 0) for (let i = 0; i < mouths.length; i++) if (capK[i] <= 0) { M4.makeTranslation(mouths[i].x + uShake.value.x, mouths[i].y - .02 + uShake.value.y, mouths[i].z + uShake.value.z); caps.setMatrixAt(i, M4); caps.instanceMatrix.needsUpdate = true; } }
  return { root, envMap, update, setMood, setPlay, moods: Object.keys(MOODS), sun, board, pipes, exterior, makeSilo, rays, dust, get mood() { return mood; } };
}
