/* Сцена, камера, постобработка (HDR → свечение → плёнка → sRGB), качество под устройство. */
import * as THREE from 'three';

const QUAD = new THREE.PlaneGeometry(2, 2), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fs, uniforms, extra = {}) => new THREE.Mesh(QUAD, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra }));

export function createStage(canvas, app) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.info.autoReset = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d0a08');
  const cam = new THREE.PerspectiveCamera(60, .5, .15, 90);
  const S = { R, scene, cam, W: 393, H: 780, dpr: 1, q: 2, time: 0, grade: { exposure: 1.0, vignette: .26, bloom: .27, warm: .0, sat: 1.06, fade: 0, fadeCol: new THREE.Color('#ffdf9a'), dof: 0, focus: 11 } };

  /* ── цели отрисовки ── */
  const gl = R.getContext(), HF = S.half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const o = { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  let hdr = null; const mips = []; const LV = 5;
  const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsq = new THREE.Scene();
  const down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 u;
    vec3 s(vec2 o){ vec3 c = min(texture2D(t, u + o * px).rgb, vec3(24.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.05, 2.6, l); c /= 1. + l * .12; } return c; }
    void main(){ vec3 c = s(vec2(0.)) * .25 + (s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.))) * .125 + (s(vec2(-2.,0.)) + s(vec2(2.,0.)) + s(vec2(0.,-2.)) + s(vec2(0.,2.))) * .0625; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const upm = pass(`uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 u;
    void main(){ vec3 c = texture2D(t, u).rgb * .25 + (texture2D(t, u + px * vec2(1.,0.)).rgb + texture2D(t, u - px * vec2(1.,0.)).rgb + texture2D(t, u + px * vec2(0.,1.)).rgb + texture2D(t, u - px * vec2(0.,1.)).rgb) * .125
      + (texture2D(t, u + px).rgb + texture2D(t, u - px).rgb + texture2D(t, u + px * vec2(1.,-1.)).rgb + texture2D(t, u + px * vec2(-1.,1.)).rgb) * .0625; gl_FragColor = vec4(c * k, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const final = pass(`uniform sampler2D t, b; uniform float ex, vig, bl, warm, sat, fade, time; uniform vec3 fc; uniform vec2 px; varying vec2 u;
    vec3 film(vec3 x){ float p = max(x.r, max(x.g, x.b)); x = mix(x, vec3(p), smoothstep(1.1, 9., p) * .6); x *= .74; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
    void main(){
      vec3 c = texture2D(t, u).rgb, g = texture2D(b, u).rgb;
      c = c + g * bl; vec2 q = u - .5; float v = dot(q * vec2(1., .82), q * vec2(1., .82)); c *= 1. - vig * smoothstep(.06, .5, v) * 1.4;
      c *= ex; c *= mix(vec3(1.), vec3(1.07, 1., .88), warm);
      c = film(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(vec3(0.), mix(vec3(l), c, sat)); c = mix(c, c * c * (3. - 2. * c), .08);
      c = mix(c, fc, fade);
      gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c)) + (h(u * 731. + time) - .5) * .011, 1.);   // зерно — после гаммы, иначе в тенях оно вылезает шумом
    }`, { t: { value: null }, b: { value: null }, ex: { value: 1 }, vig: { value: .3 }, bl: { value: .6 }, warm: { value: 0 }, sat: { value: 1 }, fade: { value: 0 }, fc: { value: null }, time: { value: 0 }, px: { value: new THREE.Vector2() } });
  const blit = (m, rt) => { fsq.children.length = 0; fsq.children.push(m); R.setRenderTarget(rt); R.render(fsq, cam0); };

  function targets() {
    const w = Math.round(S.W * S.dpr), h = Math.round(S.H * S.dpr); hdr && hdr.dispose(); mips.forEach(m => m.dispose()); mips.length = 0;
    hdr = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: S.q >= 1 ? 4 : 0 });
    let mw = w >> 1, mh = h >> 1; for (let i = 0; i < LV && mw > 6; i++) { mips.push(new THREE.WebGLRenderTarget(mw, mh, o)); mw >>= 1; mh >>= 1; }
  }
  /* Кадр всегда горизонтальный. Телефон держат вертикально (или поворот экрана заперт) — поворачиваем всё на 90°, поэтому палец переводим через at() */
  const touch = () => (navigator.maxTouchPoints > 0 && matchMedia('(pointer:coarse)').matches) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent); let tx = 0, ty = 0; S.app = app; S.rot = false;
  S.at = e => S.rot ? [e.clientY - ty, tx - e.clientX] : [e.clientX - tx, e.clientY - ty];
  S.resize = force => {
    const iw = innerWidth, ih = innerHeight, rot = touch() && ih > iw, vw = rot ? ih : iw, vh = rot ? iw : ih, W = Math.min(vw, Math.round(vh * 2.4)), H = Math.min(vh, Math.round(W / 1.3)), cap = S.q >= 2 ? 2 : S.q === 1 ? 1.5 : 1.15, dpr = Math.min(devicePixelRatio || 1, cap);
    tx = rot ? iw - (iw - H) / 2 : (iw - W) / 2; ty = rot ? (ih - W) / 2 : (ih - H) / 2; S.rot = rot; app.classList.toggle('rot', rot); app.style.transform = `translate(${tx}px,${ty}px)` + (rot ? ' rotate(90deg)' : '');
    if (!force && W === S.W && H === S.H && dpr === S.dpr) return false; S.W = W; S.H = H; S.dpr = dpr;
    app.style.width = W + 'px'; app.style.height = H + 'px'; R.setPixelRatio(dpr); R.setSize(W, H, false); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; cam.aspect = W / H; cam.updateProjectionMatrix(); targets(); return true;
  };
  S.render = dt => {
    S.time += dt; R.info.reset(); R.setRenderTarget(hdr); R.render(scene, cam);
    const g = S.grade; let src = hdr;
    mips.forEach((m, i) => { down.material.uniforms.t.value = src.texture; down.material.uniforms.first.value = i ? 0 : 1; down.material.uniforms.px.value.set(1 / src.width, 1 / src.height); blit(down, m); src = m; });
    R.autoClear = false; for (let i = mips.length - 1; i > 0; i--) { upm.material.uniforms.t.value = mips[i].texture; upm.material.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); upm.material.uniforms.k.value = .85; blit(upm, mips[i - 1]); } R.autoClear = true;
    const U = final.material.uniforms; U.t.value = hdr.texture; U.b.value = mips[0].texture; U.ex.value = g.exposure; U.vig.value = g.vignette; U.bl.value = g.bloom; U.warm.value = g.warm; U.sat.value = g.sat; U.fade.value = g.fade; U.fc.value = g.fadeCol; U.time.value = S.time % 10; blit(final, null);
  };

  /* ── игровая камера: всегда на север, ведёт барона с упреждением ── */
  const C = S.rig = { on: true, x: 0, y: .6, z: 0, dist: 11, pitch: .74, hfov: 33, lx: 0, lz: 0, shake: 0, kick: 0, px: 0, pz: 0 };
  const tmp = new THREE.Vector3();
  S.follow = (t, dt, snap) => {
    const k = snap ? 1 : 1 - Math.exp(-dt * 6.5), kl = snap ? 1 : 1 - Math.exp(-dt * 2.6);
    C.lx += (t.vx * .34 + (t.px || 0) - C.lx) * kl; C.lz += (t.vz * .3 + (t.pz || 0) - C.lz) * kl;
    C.x += (t.x + C.lx - C.x) * k; C.z += (t.z + C.lz - C.z) * k; C.y += ((t.y || 0) + .55 - C.y) * (snap ? 1 : 1 - Math.exp(-dt * 4)); C.dist += ((t.dist || 10.6) - C.dist) * kl;
    C.shake *= Math.exp(-dt * 7); C.kick *= Math.exp(-dt * 6);
  };
  S.gamePose = (out = {}) => {   // положение игровой камеры без применения — заставка стыкуется с ним
    const lim = Math.max(0, 6 - Math.tan(C.hfov / 2 * Math.PI / 180) * C.dist + 1.7), x = Math.max(-lim, Math.min(lim, C.x)), d = C.dist * (1 - C.kick * .06);
    out.look = out.look || new THREE.Vector3(); out.pos = out.pos || new THREE.Vector3(); out.look.set(x, C.y, C.z - 1.1); out.pos.set(x, C.y + Math.sin(C.pitch) * d, C.z - 1.1 + Math.cos(C.pitch) * d); out.fov = 2 * Math.atan(Math.tan(C.hfov * Math.PI / 360) / Math.min(cam.aspect, .62)) * 180 / Math.PI; return out;
  };
  const GP = {};
  S.applyGame = () => { S.gamePose(GP); const t = S.time * 31, a = C.shake; cam.position.copy(GP.pos); if (a > .001) { cam.position.x += Math.sin(t * 1.3) * a * .16; cam.position.y += Math.sin(t * 1.7 + 1) * a * .16; } cam.up.set(0, 1, 0); cam.lookAt(tmp.copy(GP.look)); if (Math.abs(cam.fov - GP.fov) > .01) { cam.fov = GP.fov; cam.updateProjectionMatrix(); } };
  S.shake = a => { C.shake = Math.min(1.4, Math.max(C.shake, a)); }; S.kick = a => { C.kick = Math.max(C.kick, a); };
  S.setQuality = q => { S.q = q; S.resize(true); };
  S.resize(true); return S;
}

/* Временное окружение, пока нет зала: тёплая комната с ярким окном */
export function tempEnv(R) {
  const s = new THREE.Scene(), add = (g, c, x, y, z, k = 1) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); return m; };
  add(new THREE.SphereGeometry(20, 16, 12), '#3a2416', 0, 0, 0, .7); add(new THREE.BoxGeometry(9, 5, .2), '#ffe3b0', 0, 8, -11, 11); add(new THREE.BoxGeometry(.2, 3, 8), '#ffb765', -12, 5, 2, 2.4); add(new THREE.BoxGeometry(.2, 3, 8), '#8fb2ff', 12, 6, 2, 1.3); add(new THREE.BoxGeometry(10, .2, 4), '#fff1d0', 0, 13, 4, 4); add(new THREE.CylinderGeometry(18, 18, .1, 20), '#7a5a30', 0, -4, 0, .8);
  const p = new THREE.PMREMGenerator(R), t = p.fromScene(s, .015).texture; p.dispose(); return t;
}
