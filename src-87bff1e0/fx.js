/* Частицы и кольца: искры на монетах, воронка магнита, удар бомбочки, пыль. Один пул точек и пул колец. */
import * as THREE from 'three';
export function createFx(stage) {
  const N = 700, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), siz = new Float32Array(N), P = [], g = new THREE.BufferGeometry(); let head = 0;
  for (let i = 0; i < N; i++) P.push({ t: 1, d: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, s: 0, r: 1, G: 1, b: 1, a: 0, k: 0 });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(siz, 1));
  const cnv = document.createElement('canvas'); cnv.width = 128; cnv.height = 64; { const c = cnv.getContext('2d'), r = c.createRadialGradient(32, 32, 0, 32, 32, 30); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); c.translate(96, 32); for (let q = 0; q < 2; q++) { c.rotate(Math.PI / 2 * q); const l = c.createLinearGradient(-30, 0, 30, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(.5, '#fff'); l.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = l; c.beginPath(); c.moveTo(-30, 0); c.quadraticCurveTo(0, -2.6, 30, 0); c.quadraticCurveTo(0, 2.6, -30, 0); c.fill(); } }
  const map = new THREE.CanvasTexture(cnv), U = { map: { value: map }, h: { value: 780 } };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 col; attribute float size; varying vec4 c; varying float k; uniform float h; void main(){ c = col; k = step(0., -size); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = abs(size) * h * projectionMatrix[1][1] / gl_Position.w * .5; }',
    fragmentShader: 'uniform sampler2D map; varying vec4 c; varying float k; void main(){ vec2 u = gl_PointCoord; float a = texture2D(map, vec2((u.x + k) * .5, u.y)).a; gl_FragColor = vec4(c.rgb * c.a * a, 1.); }' }));
  pts.frustumCulled = false; pts.renderOrder = 8; stage.scene.add(pts);
  const F = {}; const rn = (a, b) => a + Math.random() * (b - a);
  const emit = F.emit = (x, y, z, vx, vy, vz, d, s, c, a = 1, G = 0, glint = false) => { const p = P[head]; head = (head + 1) % N; Object.assign(p, { t: 0, d, x, y, z, vx, vy, vz, g: G, s, r: c.r, G: c.g, b: c.b, a, k: glint ? 1 : 0 }); };
  F.glint = (x, y, z, c, s = .5) => emit(x, y, z, 0, .1, 0, rn(.25, .45), s, c, 2.2, 0, true);
  F.burst = (x, y, z, c, n, sp = 3, s = .14) => { for (let i = 0; i < n; i++) { const a = rn(0, 6.283), e = rn(.2, 1); emit(x, y, z, Math.cos(a) * sp * e, rn(.3, 1.2) * sp, Math.sin(a) * sp * e, rn(.35, .8), s * rn(.5, 1.3), c, 1.3, 7, Math.random() < .3); } };
  /* воронка: искры рождаются на краю поля магнита и закручиваются к барону */
  let acc = 0; F.magnet = (dt, b, R, c, H, on) => { if (!on) return; acc += dt * 26; while (acc > 1) { acc--; const a = rn(0, 6.283), r = R * rn(.75, 1.05), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, v = r / .55; emit(x, H(x, z) + .1, z, -Math.cos(a) * v - Math.sin(a) * 2.2, rn(.5, 1.3), -Math.sin(a) * v + Math.cos(a) * 2.2, .5, rn(.08, .16), c, .9); } };
  /* кольца: удар и смена сорта */
  const rm = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, c: { value: new THREE.Color() }, a: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float k, a; uniform vec3 c; void main(){ float r = length(u), w = mix(.2, .03, k), e = smoothstep(w, 0., abs(r - (1. - w))) * smoothstep(1., .96, r); gl_FragColor = vec4(c * e * a * (1. - k) * (1. - k), 1.); }' });
  const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rm()); m.visible = false; m.renderOrder = 7; stage.scene.add(m); return { m, t: 1, d: 1, r: 1 }; }); let rh = 0;
  F.ring = (x, y, z, r, c, d = .45, a = .42) => { const q = rings[rh]; rh = (rh + 1) % rings.length; q.t = 0; q.d = d; q.r = r; q.m.position.set(x, y, z); q.m.material.uniforms.c.value.copy(c); q.m.material.uniforms.a.value = a; q.m.visible = true; };
  F.update = dt => {
    U.h.value = stage.H * stage.dpr;
    for (let i = 0; i < N; i++) { const p = P[i], o = i * 3, q = i * 4; if (p.t >= p.d) { siz[i] = 0; col[q + 3] = 0; continue; } p.t += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = Math.min(1, p.t / p.d), f = p.k ? Math.sin(Math.PI * k) : Math.min(1, k * 8) * (1 - k); pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z; col[q] = p.r; col[q + 1] = p.G; col[q + 2] = p.b; col[q + 3] = p.a * f; siz[i] = (p.k ? -1 : 1) * p.s * (p.k ? f : 1); }
    g.attributes.position.needsUpdate = g.attributes.col.needsUpdate = g.attributes.size.needsUpdate = true;
    for (const q of rings) { if (!q.m.visible) continue; q.t += dt; const k = Math.min(1, q.t / q.d), e = 1 - Math.pow(1 - k, 3); q.m.scale.setScalar(q.r * (.45 + .55 * e)); q.m.material.uniforms.k.value = k; if (k >= 1) q.m.visible = false; }
  };
  return F;
}
